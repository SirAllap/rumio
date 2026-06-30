"""Moderation API — staff-gated endpoints to act on reports and take content down.

Design (anti-abuse): reports never auto-action (human-in-the-loop); takedowns are
soft + reversible + audited; irreversible actions (purge, user suspension) require
superuser. Every mutation writes one ModerationAction row.
"""

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.contenttypes.models import ContentType
from django.db.models import Count, IntegerField, OuterRef, Subquery
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.social.models import ContentReport
from core.permissions import IsModerator, IsSuperuser

from .models import ModerationAction
from .serializers import (
    HideInputSerializer,
    ModerationActionLogSerializer,
    ModerationReportSerializer,
    PhotoRemoveInputSerializer,
    PurgeInputSerializer,
    ResolveInputSerializer,
    RestoreInputSerializer,
)
from .services import HIDEABLE, PHOTO_TARGETS, log_action, resolve_target

User = get_user_model()


def _scoped():
    """Throttle moderation endpoints (off under TESTING, like the rest of the app)."""
    return [] if settings.TESTING else [ScopedRateThrottle]


class _ModBase(APIView):
    permission_classes = [IsModerator]
    throttle_scope = "moderation"

    def get_throttles(self):
        return [t() for t in _scoped()]


def _resolve_linked_reports(target, actor):
    """Mark pending reports for this target as ACTIONED when it's taken down."""
    ct = ContentType.objects.get_for_model(target.__class__)
    ContentReport.objects.filter(
        content_type=ct, object_id=target.pk
    ).exclude(status=ContentReport.Status.DISMISSED).update(
        status=ContentReport.Status.ACTIONED
    )


def _delete_blobs(obj):
    """Best-effort removal of stored file blobs for a purged object (Django does
    not delete FileField blobs on row delete)."""
    for field in ("thumbnail", "gpx_file", "photo", "avatar"):
        f = getattr(obj, field, None)
        if f:
            try:
                f.delete(save=False)
            except Exception:  # pragma: no cover - storage-specific
                pass
    for rel in ("photos", "waypoints"):
        manager = getattr(obj, rel, None)
        if manager is not None:
            for child in manager.all():
                cf = getattr(child, "photo", None)
                if cf:
                    try:
                        cf.delete(save=False)
                    except Exception:  # pragma: no cover
                        pass


class ReportListView(generics.ListAPIView):
    """Moderation queue: reports ranked by distinct-reporter count, then newest.
    Filter with ?status=&reason=&type=route|comment|user."""

    permission_classes = [IsModerator]
    serializer_class = ModerationReportSerializer
    throttle_scope = "moderation"

    def get_throttles(self):
        return [t() for t in _scoped()]

    def get_queryset(self):
        # Distinct reporters per target (ContentReport is unique per reporter+target).
        same_target = (
            ContentReport.objects.filter(
                content_type=OuterRef("content_type"), object_id=OuterRef("object_id")
            )
            .values("object_id")
            .annotate(c=Count("id"))
            .values("c")
        )
        qs = (
            ContentReport.objects.select_related("reporter", "content_type")
            .annotate(
                target_report_count=Subquery(same_target, output_field=IntegerField())
            )
            .order_by("-target_report_count", "-created_at")
        )
        params = self.request.query_params
        if status_ := params.get("status"):
            qs = qs.filter(status=status_)
        if reason := params.get("reason"):
            qs = qs.filter(reason=reason)
        if type_ := params.get("type"):
            qs = qs.filter(content_type__model=type_)
        return qs


class ActionLogView(generics.ListAPIView):
    """Recent moderation actions (audit trail)."""

    permission_classes = [IsModerator]
    serializer_class = ModerationActionLogSerializer
    throttle_scope = "moderation"
    queryset = ModerationAction.objects.select_related("actor")[:200]

    def get_throttles(self):
        return [t() for t in _scoped()]


class ReportResolveView(_ModBase):
    def post(self, request, pk):
        report = get_object_or_404(ContentReport, pk=pk)
        data = ResolveInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        new_status = data.validated_data["status"]
        report.status = new_status
        report.save(update_fields=["status"])
        action = (
            ModerationAction.Action.DISMISS_REPORT
            if new_status == ContentReport.Status.DISMISSED
            else ModerationAction.Action.RESOLVE_REPORT
        )
        log_action(
            request.user,
            action,
            target=report.target,
            reason=data.validated_data.get("note", ""),
            report=report,
        )
        return Response({"status": report.status})


class HideView(_ModBase):
    def post(self, request):
        data = HideInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        target = resolve_target(
            data.validated_data["target_type"],
            data.validated_data["target_id"],
            HIDEABLE,
        )
        reason = data.validated_data.get("reason", "")
        target.hide(by=request.user, reason=reason)
        _resolve_linked_reports(target, request.user)
        log_action(request.user, ModerationAction.Action.HIDE, target=target, reason=reason)
        return Response({"hidden": True})


class RestoreView(_ModBase):
    def post(self, request):
        data = RestoreInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        target = resolve_target(
            data.validated_data["target_type"],
            data.validated_data["target_id"],
            HIDEABLE,
        )
        target.unhide()
        log_action(request.user, ModerationAction.Action.UNHIDE, target=target)
        return Response({"hidden": False})


class PhotoRemoveView(_ModBase):
    """Remove a malicious image: hide the row (audit) AND delete the blob so the
    public media URL 404s. Not reversible (the payload is the point)."""

    def post(self, request):
        data = PhotoRemoveInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        photo = resolve_target(
            data.validated_data["photo_type"],
            data.validated_data["photo_id"],
            PHOTO_TARGETS,
        )
        reason = data.validated_data.get("reason", "")
        if photo.photo:
            try:
                photo.photo.delete(save=False)
            except Exception:  # pragma: no cover
                pass
        photo.hide(by=request.user, reason=reason)
        log_action(
            request.user, ModerationAction.Action.REMOVE_PHOTO, target=photo, reason=reason
        )
        return Response({"removed": True})


class UserSuspendView(APIView):
    """Disable an account (superuser only)."""

    permission_classes = [IsSuperuser]
    throttle_scope = "moderation"

    def get_throttles(self):
        return [t() for t in _scoped()]

    def post(self, request, username):
        from apps.users.services import blacklist_user_tokens

        user = get_object_or_404(User, username=username)
        user.is_active = False
        user.save(update_fields=["is_active"])
        # is_active=False blocks fresh logins, but a still-valid refresh token
        # would otherwise keep minting access tokens — cut those off too.
        blacklist_user_tokens(user)
        log_action(
            request.user,
            ModerationAction.Action.SUSPEND_USER,
            target=user,
            reason=request.data.get("reason", ""),
        )
        return Response({"is_active": False})


class UserReinstateView(APIView):
    permission_classes = [IsSuperuser]
    throttle_scope = "moderation"

    def get_throttles(self):
        return [t() for t in _scoped()]

    def post(self, request, username):
        user = get_object_or_404(User, username=username)
        user.is_active = True
        user.save(update_fields=["is_active"])
        log_action(request.user, ModerationAction.Action.REINSTATE_USER, target=user)
        return Response({"is_active": True})


class PurgeView(APIView):
    """Hard-delete content + its image blobs (superuser only) — for illegal material."""

    permission_classes = [IsSuperuser]
    throttle_scope = "moderation"

    def get_throttles(self):
        return [t() for t in _scoped()]

    def post(self, request):
        data = PurgeInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        target = resolve_target(
            data.validated_data["target_type"],
            data.validated_data["target_id"],
            HIDEABLE,
        )
        # Log BEFORE deletion so target_repr is captured.
        log_action(
            request.user,
            ModerationAction.Action.PURGE,
            target=target,
            reason=data.validated_data.get("reason", ""),
        )
        _delete_blobs(target)
        target.delete()
        return Response({"purged": True}, status=status.HTTP_200_OK)
