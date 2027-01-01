from datetime import timedelta

from django.contrib.gis.db.models import GeometryField
from django.contrib.gis.db.models.functions import Distance
from django.contrib.gis.geos import Point, Polygon
from django.contrib.gis.measure import D
from django.core.cache import cache
from django.db.models import Avg, Count, F, FloatField, Func, Q
from django.db.models.functions import Cast
from django.http import FileResponse, Http404, HttpResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response

from apps.social.models import (
    Completion,
    ConditionReport,
    DogReport,
    Download,
    Follow,
    Like,
    Review,
    Saved,
    blocked_user_ids,
)
from apps.social.serializers import (
    CommentSerializer,
    CompletionSerializer,
    ConditionReportSerializer,
    DogReportSerializer,
    ReviewSerializer,
)
from core.dogs import flags as dog_flags
from core.dogs import official_ban
from core.gpx import build_gpx_track
from core.kml import build_kml
from core.poi_photos import distance_m
from core.provinces import match_province
from core.push import send_push
from core.regions import match_region
from core.throttles import (
    CommentRateThrottle,
    CompletionRateThrottle,
    ConditionRateThrottle,
    DogInfoRateThrottle,
    DogReportRateThrottle,
    PhotoRateThrottle,
    PushSendRateThrottle,
    ReviewRateThrottle,
    when_enabled,
)

from .models import Route
from .permissions import IsOwnerOrReadOnly
from .serializers import (
    DogInfoSerializer,
    RouteCreateSerializer,
    RouteDetailSerializer,
    RouteListSerializer,
    RoutePhotoSerializer,
    WaypointSerializer,
)

# A person's report on a route stays "live" this long: tapping another status
# within it corrects that report rather than adding a new one.
CONDITION_UPDATE_WINDOW = timedelta(hours=12)


# What lists and searches show: variants live inside their main route (the
# toggle), and a copy of another route stays out while that one can be seen.
LISTED = Q(variant_of__isnull=True) & (
    Q(duplicate_of__isnull=True) | Q(duplicate_of__is_public=False) | Q(duplicate_of__is_hidden=True)
)


class _SnappedCoord(Func):
    """Grid-snap a point coordinate in SQL: ROUND(ST_X|ST_Y(point)::numeric, n).

    GeoDjango ships no X/Y query functions, so wrap the PostGIS ``ST_X``/``ST_Y``
    accessors directly. The coordinate is double precision, so cast through
    ``numeric`` for ``ROUND`` (Postgres has no ``round(double precision, int)``)
    and back to ``float8`` so the ORM reads it as a float.
    """

    template = "ROUND(%(function)s(%(expressions)s)::numeric, %(precision)s)::float8"
    output_field = FloatField()

    def __init__(self, expression, function, precision=3, **extra):
        super().__init__(expression, function=function, precision=precision, **extra)


_HEATMAP_CACHE_KEY = "route_heatmap_v1"


#: A walker's photo belongs to a point of interest when taken this close to it.
POI_PHOTO_RADIUS_M = 60


def poi_community_photos(route, waypoints, request) -> dict[int, list[dict]]:
    """Visible geotagged photos of the route, grouped by the point they were taken at."""
    photos = list(
        route.photos.select_related("user")
        .filter(is_hidden=False, point__isnull=False)
        .order_by("-created_at")[:200]
    )
    out: dict[int, list[dict]] = {}
    for w in waypoints:
        if not w.point:
            continue
        for ph in photos:
            d = distance_m(w.point.y, w.point.x, ph.point.y, ph.point.x)
            if d <= POI_PHOTO_RADIUS_M:
                url = request.build_absolute_uri(ph.photo.url) if ph.photo else ""
                out.setdefault(w.id, []).append(
                    {
                        "source": "rumio",
                        "url": url,
                        "thumb": url,
                        "author": ph.user.username,
                        "license": "",
                        "page": "",
                        "dist_m": int(round(d)),
                    }
                )
    return out


class RouteViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticatedOrReadOnly, IsOwnerOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        # Avg is unaffected by the like-join row multiplication (each rating is
        # duplicated uniformly), and the counts use distinct — so all three
        # annotations are safe together.
        base = Route.objects.select_related("user", "variant_of", "duplicate_of").annotate(
            likes_total=Count("likes", distinct=True),
            rating_avg=Avg("reviews__rating"),
            rating_count=Count("reviews", distinct=True),
        )
        # Detail view also surfaces comment/completion counts — annotate them
        # here (instead of per-field COUNT() queries in the serializer) only
        # for retrieve so list endpoints don't pay for the extra joins.
        if self.action == "list":
            base = base.filter(LISTED)
        if self.action == "retrieve":
            base = base.annotate(
                comments_total=Count("comments", distinct=True),
                completions_total=Count("completions", distinct=True),
            )
        if user.is_authenticated:
            qs = base.filter(Q(is_public=True) | Q(user=user))
        else:
            qs = base.filter(is_public=True)
        # Hide routes from users in a mutual-block relationship with the viewer.
        qs = qs.exclude(user_id__in=blocked_user_ids(user))
        # Exclude moderator-hidden routes from every public listing and detail.
        qs = qs.filter(is_hidden=False)
        return self._apply_filters(qs)

    def _apply_filters(self, qs):
        params = self.request.query_params

        # featured=1 → the curated emblematic routes, in their curated order
        # (optionally per region, e.g. featured=1&region=andalucia).
        if params.get("featured") in ("1", "true"):
            qs = qs.filter(featured_rank__isnull=False)
            region_param = params.get("region")
            if region_param:
                qs = qs.filter(region=region_param)
            return qs.order_by("featured_rank", "id")

        # One activity, or several comma-separated ("hiking,walking").
        activity_type = params.get("activity_type")
        if activity_type:
            kinds = [a.strip() for a in activity_type.split(",") if a.strip()]
            qs = qs.filter(activity_type__in=kinds) if len(kinds) > 1 else qs.filter(activity_type=activity_type.strip())

        difficulty = params.get("difficulty")
        if difficulty:
            qs = qs.filter(difficulty=difficulty)

        # province=sevilla → routes starting in that province.
        province_param = params.get("province")
        if province_param:
            qs = qs.filter(province=province_param)

        route_type = params.get("route_type")
        if route_type:
            qs = qs.filter(route_type=route_type)

        # tags=slug or tags=a,b → routes that have all of the given tags.
        tags = params.get("tags")
        if tags:
            wanted = [t for t in tags.split(",") if t]
            if wanted:
                qs = qs.filter(tags__contains=wanted)

        search = params.get("search")
        if search:
            text_match = Q(title__icontains=search) | Q(description__icontains=search)
            # Typing a region name ("Andalucía", "madrid") also matches the
            # routes that start inside that region, not just the title text.
            region = match_region(search)
            if region:
                text_match |= Q(region=region)
            # Same for a province ("Sevilla", "Malaga", "Cádiz").
            province = match_province(search)
            if province:
                text_match |= Q(province=province)
            qs = qs.filter(text_match)

        # Numeric range filters (ignored when not parseable).
        for param, lookup in (
            ("min_distance", "distance_km__gte"),
            ("max_distance", "distance_km__lte"),
            ("min_elevation", "elevation_gain_m__gte"),
            ("max_elevation", "elevation_gain_m__lte"),
        ):
            raw = params.get(param)
            if raw:
                try:
                    qs = qs.filter(**{lookup: float(raw)})
                except (ValueError, TypeError):
                    pass

        # Spatial: bounding box "minLng,minLat,maxLng,maxLat".
        bbox = params.get("bbox")
        if bbox:
            try:
                min_lng, min_lat, max_lng, max_lat = (float(v) for v in bbox.split(","))
            except (ValueError, TypeError):
                pass
            else:
                box = Polygon.from_bbox((min_lng, min_lat, max_lng, max_lat))
                box.srid = 4326
                # Match routes whose track passes through the box, not only
                # those whose start point falls inside it.
                qs = qs.filter(path__intersects=box)

        # Spatial: near "lng,lat" within radius_km.
        near = params.get("near")
        self._near_point = None
        if near:
            try:
                lng, lat = (float(v) for v in near.split(","))
                radius_km = float(params.get("radius_km", 10))
            except (ValueError, TypeError):
                pass
            else:
                point = Point(lng, lat, srid=4326)
                # Routes whose track comes within the radius of the point.
                # `path` is a plain geometry(4326) column, so a distance lookup
                # with D(km=...) would be measured in degrees, not metres. Cast
                # to geography so PostGIS measures true ground distance and the
                # radius is interpreted in kilometres as intended.
                qs = qs.annotate(
                    path_geog=Cast("path", output_field=GeometryField(geography=True))
                ).filter(path_geog__dwithin=(point, D(km=radius_km)))
                self._near_point = point

        # "Con perros": dog facts worked out from OpenStreetMap (see core/dogs.py).
        def on(name):
            return (params.get(name) or "").lower() in ("1", "true")

        if on("dogs_water"):
            qs = qs.filter(dog_water=True)
        if on("dogs_shade"):
            qs = qs.filter(dog_shade=True)
        if on("dogs_no_blockers"):
            qs = qs.filter(dog_blockers=0)
        if on("dogs_allowed"):
            qs = qs.exclude(dog_banned=True)
        if on("dogs_no_pine"):
            # Processionary season: no pine woods (mapped, or named "Pinar de…").
            qs = qs.exclude(dog_info__contains={"pine": True}).exclude(title__iregex=r"\mpin(ar|o|os|sapo|sapar)\M")
        if on("dogs_no_alerts"):
            # No live walkers' warnings that rule out going today.
            now = timezone.now()
            live = Q()
            for kind in ("poison", "processionary", "banned_sign", "hunting"):
                live |= Q(kind=kind, created_at__gte=now - timedelta(days=DogReport.TTL_DAYS[kind]))
            qs = qs.exclude(id__in=DogReport.objects.filter(live).values("route_id"))

        # Minimum average rating (e.g. 4+ stars).
        min_rating = params.get("min_rating")
        if min_rating:
            try:
                qs = qs.filter(rating_avg__gte=float(min_rating))
            except (ValueError, TypeError):
                pass

        # Premium filter: only routes authored by users the viewer follows.
        # Anonymous viewers follow nobody, so this yields an empty set for them
        # (matching the gated UI — the filter is offered only to signed-in
        # premium users). Truthy values: "1"/"true".
        following = params.get("following")
        if following and following.lower() in ("1", "true"):
            user = self.request.user
            if user.is_authenticated:
                followed_ids = Follow.objects.filter(follower=user).values_list(
                    "following_id", flat=True
                )
                qs = qs.filter(user_id__in=followed_ids)
            else:
                qs = qs.none()

        # Premium filter: "time of year" — routes created in any of the given
        # calendar months. month=6 or month=6,7,8 (1-12); bad values ignored.
        month = params.get("month")
        if month:
            months = []
            for raw in month.split(","):
                try:
                    m = int(raw)
                except (ValueError, TypeError):
                    continue
                if 1 <= m <= 12:
                    months.append(m)
            if months:
                qs = qs.filter(created_at__month__in=months)

        return self._apply_ordering(qs)

    # Whitelisted sort keys → ORM ordering. Nulls handled so unrated/zero
    # routes sort last on descending popularity/rating.
    _ORDERING = {
        "recent": ("-created_at",),
        "oldest": ("created_at",),
        "popular": ("-likes_total", "-created_at"),
        "rating": ("-rating_avg", "-rating_count", "-created_at"),
        "distance": ("distance_km",),
        "-distance": ("-distance_km",),
        "elevation": ("-elevation_gain_m",),
    }

    def _apply_ordering(self, qs):
        key = self.request.query_params.get("ordering", "recent")
        point = getattr(self, "_near_point", None)
        if key == "near" and point is not None:
            # Closest trailhead first (ground distance to where it starts).
            return qs.annotate(
                start_dist=Distance(
                    Cast("start_point", output_field=GeometryField(geography=True)), point
                )
            ).order_by("start_dist", "id")
        fields = self._ORDERING.get(key, self._ORDERING["recent"])
        if key in ("rating", "popular"):
            # Push NULL aggregates to the end regardless of direction.
            first = fields[0].lstrip("-")
            qs = qs.order_by(F(first).desc(nulls_last=True), *fields[1:])
            return qs
        return qs.order_by(*fields)

    def get_serializer_class(self):
        if self.action == "create":
            return RouteCreateSerializer
        if self.action == "list":
            return RouteListSerializer
        return RouteDetailSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        route = serializer.save()
        output = RouteDetailSerializer(route, context=self.get_serializer_context())
        return Response(output.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get"], permission_classes=[])
    def gpx(self, request, pk=None):
        route = self.get_object()
        Download.objects.create(
            route=route,
            user=request.user if request.user.is_authenticated else None,
        )
        filename = f"rumio-route-{route.pk}.gpx"

        # Serve the originally uploaded file when it's available. On ephemeral
        # storage (free tier) the file can vanish on redeploy, and drawn routes
        # never had one — fall back to regenerating GPX from the stored
        # geometry, which lives in the database.
        if route.gpx_file:
            try:
                return FileResponse(
                    route.gpx_file.open("rb"),
                    as_attachment=True,
                    filename=filename,
                )
            except (FileNotFoundError, OSError):
                pass

        if not route.path:
            raise Http404("This route has no track to export.")
        elevations = [p[1] for p in (route.elevation_profile or [])]
        gpx_text = build_gpx_track(route.title, route.path.coords, elevations)
        response = HttpResponse(gpx_text, content_type="application/gpx+xml")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response

    @action(detail=True, methods=["get"], permission_classes=[])
    def kml(self, request, pk=None):
        """Export the route as KML (Google Earth, Gaia, OsmAnd, ...)."""
        route = self.get_object()
        if not route.path:
            raise Http404("This route has no track to export.")
        Download.objects.create(
            route=route,
            user=request.user if request.user.is_authenticated else None,
        )
        elevations = [p[1] for p in (route.elevation_profile or [])]
        kml_text = build_kml(
            route.title, route.path.coords, elevations, route.description
        )
        response = HttpResponse(
            kml_text, content_type="application/vnd.google-earth.kml+xml"
        )
        filename = f"rumio-route-{route.pk}.kml"
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        return response

    @action(detail=True, methods=["post", "delete"], permission_classes=[IsAuthenticated])
    def like(self, request, pk=None):
        route = self.get_object()
        if request.method == "POST":
            Like.objects.get_or_create(user=request.user, route=route)
            return Response(status=status.HTTP_201_CREATED)
        Like.objects.filter(user=request.user, route=route).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsAuthenticated],
        throttle_classes=when_enabled(PushSendRateThrottle),
    )
    def send_to_phone(self, request, pk=None):
        """Push this route to the caller's phone(s) so they can open it in the app.

        Free convenience feature (not premium-gated). Returns 409 when no device
        is linked yet, 502 if the push service couldn't deliver to any device.
        """
        route = self.get_object()
        tokens = list(request.user.device_tokens.values_list("token", flat=True))
        if not tokens:
            return Response(
                {
                    "detail": "No phone linked yet. Open the Rumio app on your "
                    "phone (signed in to this account) to link it."
                },
                status=status.HTTP_409_CONFLICT,
            )
        result = send_push(
            tokens,
            title=route.title,
            body="Open in Rumio to view and navigate this route.",
            data={"type": "route", "route_id": route.id},
        )
        # Drop tokens the push service reports as dead so they don't pile up.
        if result["invalid"]:
            request.user.device_tokens.filter(token__in=result["invalid"]).delete()
        if result["accepted"] == 0:
            return Response(
                {
                    "detail": "Couldn't reach your phone. Make sure the Rumio "
                    "app is installed and notifications are enabled."
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )
        return Response({"sent": result["accepted"]}, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post", "delete"], permission_classes=[IsAuthenticated])
    def save(self, request, pk=None):
        route = self.get_object()
        if request.method == "POST":
            Saved.objects.get_or_create(user=request.user, route=route)
            return Response(status=status.HTTP_201_CREATED)
        Saved.objects.filter(user=request.user, route=route).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=True,
        methods=["get", "post", "delete"],
        permission_classes=[IsAuthenticatedOrReadOnly],
        throttle_classes=when_enabled(CompletionRateThrottle),
    )
    def complete(self, request, pk=None):
        """Log a completion of this route, list them, or clear your own.

        GET: this route's completion log (all users). POST: record that you
        did the route (optional ``completed_on`` date + ``note``). DELETE:
        remove all of the caller's completions for this route (un-mark).
        """
        route = self.get_object()
        ctx = self.get_serializer_context()

        if request.method == "POST":
            serializer = CompletionSerializer(data=request.data, context=ctx)
            serializer.is_valid(raise_exception=True)
            serializer.save(user=request.user, route=route)
            return Response(serializer.data, status=status.HTTP_201_CREATED)

        if request.method == "DELETE":
            Completion.objects.filter(user=request.user, route=route).delete()
            return Response(status=status.HTTP_204_NO_CONTENT)

        from django.db.models import Prefetch

        from apps.social.models import CompletionPhoto

        qs = route.completions.select_related("user").prefetch_related(
            Prefetch("photos", queryset=CompletionPhoto.objects.filter(is_hidden=False))
        )[:50]
        serializer = CompletionSerializer(qs, many=True, context=ctx)
        return Response(serializer.data)

    @action(detail=False, methods=["get"], permission_classes=[IsAuthenticated])
    def saved(self, request):
        """Routes the current user has bookmarked, newest first.

        Excludes routes that have since been made private by someone else.
        """
        qs = (
            Route.objects.filter(saves__user=request.user)
            .filter(Q(is_public=True) | Q(user=request.user))
            .filter(is_hidden=False)
            .select_related("user")
            .annotate(likes_total=Count("likes", distinct=True))
            .order_by("-saves__created_at")
        )
        page = self.paginate_queryset(qs)
        serializer = RouteListSerializer(
            page if page is not None else qs,
            many=True,
            context=self.get_serializer_context(),
        )
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    @action(
        detail=True,
        methods=["get", "post"],
        permission_classes=[IsAuthenticatedOrReadOnly],
        throttle_classes=when_enabled(CommentRateThrottle),
    )
    def comments(self, request, pk=None):
        route = self.get_object()
        ctx = self.get_serializer_context()
        if request.method == "POST":
            serializer = CommentSerializer(data=request.data, context=ctx)
            serializer.is_valid(raise_exception=True)
            serializer.save(user=request.user, route=route)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        # select_related avoids the N+1 on comment authors; cap the result so a
        # very busy route can't return an unbounded list. Kept as a bare array
        # (not paginated) to preserve the response shape web/mobile clients rely on.
        qs = (
            route.comments.select_related("user")
            .filter(is_hidden=False)
            .exclude(user_id__in=blocked_user_ids(request.user))[:500]
        )
        serializer = CommentSerializer(qs, many=True, context=ctx)
        return Response(serializer.data)

    @action(
        detail=True,
        methods=["get", "post", "delete"],
        permission_classes=[IsAuthenticatedOrReadOnly],
        throttle_classes=when_enabled(ReviewRateThrottle),
    )
    def reviews(self, request, pk=None):
        """List reviews, or upsert/remove the current user's own review.

        GET: all reviews for the route. POST: create or update the caller's
        star rating (1–5) + optional text. DELETE: remove the caller's review.
        """
        route = self.get_object()
        ctx = self.get_serializer_context()

        if request.method == "POST":
            existing = Review.objects.filter(user=request.user, route=route).first()
            serializer = ReviewSerializer(
                instance=existing, data=request.data, context=ctx
            )
            serializer.is_valid(raise_exception=True)
            serializer.save(user=request.user, route=route)
            code = status.HTTP_200_OK if existing else status.HTTP_201_CREATED
            return Response(serializer.data, status=code)

        if request.method == "DELETE":
            Review.objects.filter(user=request.user, route=route).delete()
            return Response(status=status.HTTP_204_NO_CONTENT)

        qs = route.reviews.select_related("user").all()
        serializer = ReviewSerializer(qs, many=True, context=ctx)
        return Response(serializer.data)

    @action(
        detail=True,
        methods=["get", "post"],
        permission_classes=[IsAuthenticatedOrReadOnly],
        throttle_classes=when_enabled(ConditionRateThrottle),
    )
    def conditions(self, request, pk=None):
        """List recent trail-condition reports, or post a new one."""
        route = self.get_object()
        ctx = self.get_serializer_context()
        if request.method == "POST":
            serializer = ConditionReportSerializer(data=request.data, context=ctx)
            serializer.is_valid(raise_exception=True)
            # One live report per person: a new tap within CONDITION_UPDATE_WINDOW
            # (or a repeated tap from a slow connection) updates the previous
            # report instead of stacking duplicates.
            recent = (
                route.conditions.filter(
                    user=request.user,
                    created_at__gte=timezone.now() - CONDITION_UPDATE_WINDOW,
                )
                .order_by("-created_at")
                .first()
            )
            if recent is not None:
                recent.status = serializer.validated_data["status"]
                recent.note = serializer.validated_data.get("note", "")
                recent.save(update_fields=["status", "note"])
                return Response(
                    ConditionReportSerializer(recent, context=ctx).data,
                    status=status.HTTP_200_OK,
                )
            serializer.save(user=request.user, route=route)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        qs = route.conditions.select_related("user")[:30]
        serializer = ConditionReportSerializer(qs, many=True, context=ctx)
        return Response(serializer.data)

    @action(
        detail=True,
        methods=["delete"],
        url_path=r"conditions/(?P<condition_id>\d+)",
        permission_classes=[IsAuthenticated],
    )
    def delete_condition(self, request, pk=None, condition_id=None):
        """Remove a condition report: your own, or any if you moderate."""
        route = self.get_object()
        report = ConditionReport.objects.filter(route=route, pk=condition_id).first()
        if report is None:
            raise Http404
        if report.user_id != request.user.id and not request.user.can_moderate:
            return Response(status=status.HTTP_403_FORBIDDEN)
        report.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=True,
        methods=["get", "post"],
        url_path="dog-reports",
        permission_classes=[IsAuthenticatedOrReadOnly],
        throttle_classes=when_enabled(DogReportRateThrottle),
    )
    def dog_reports(self, request, pk=None):
        """Walkers' warnings for dog owners (processionary, cattle, dry fountain…).

        Each kind fades on its own clock: a hunt lasts a day or two, a gate
        that was taken out stays a year.
        """
        route = self.get_object()
        ctx = self.get_serializer_context()
        if request.method == "POST":
            serializer = DogReportSerializer(data=request.data, context=ctx)
            serializer.is_valid(raise_exception=True)
            kind = serializer.validated_data["kind"]
            # The same person repeating the same warning the same day updates it.
            recent = route.dog_reports.filter(
                user=request.user,
                kind=kind,
                created_at__gte=timezone.now() - timedelta(hours=12),
            ).first()
            if recent is not None:
                recent.note = serializer.validated_data.get("note", "")
                recent.km = serializer.validated_data.get("km")
                recent.save(update_fields=["note", "km"])
                return Response(DogReportSerializer(recent, context=ctx).data)
            serializer.save(user=request.user, route=route)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        now = timezone.now()
        live = Q()
        for kind, days in DogReport.TTL_DAYS.items():
            live |= Q(kind=kind, created_at__gte=now - timedelta(days=days))
        qs = route.dog_reports.filter(live).select_related("user")
        if request.user.is_authenticated:
            qs = qs.exclude(user_id__in=blocked_user_ids(request.user))
        serializer = DogReportSerializer(qs[:40], many=True, context=ctx)
        return Response(serializer.data)

    @action(
        detail=True,
        methods=["delete"],
        url_path=r"dog-reports/(?P<report_id>\d+)",
        permission_classes=[IsAuthenticated],
    )
    def delete_dog_report(self, request, pk=None, report_id=None):
        """Remove a dog report: your own, or any if you moderate."""
        route = self.get_object()
        report = DogReport.objects.filter(route=route, pk=report_id).first()
        if report is None:
            raise Http404
        if report.user_id != request.user.id and not request.user.can_moderate:
            return Response(status=status.HTTP_403_FORBIDDEN)
        report.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=True,
        methods=["post"],
        url_path="dog-info",
        permission_classes=[IsAuthenticated],
        throttle_classes=when_enabled(DogInfoRateThrottle),
    )
    def dog_info(self, request, pk=None):
        """Store what a phone found on the map for dogs on this route.

        The app already asks OpenStreetMap when someone opens a route; sharing
        the condensed result lets Explore filter routes nobody has batch-checked
        yet. A fresh batch result (under a week) isn't overwritten.
        """
        route = self.get_object()
        serializer = DogInfoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if route.dog_checked_at and route.dog_checked_at > timezone.now() - timedelta(days=7):
            return Response({"stored": False}, status=status.HTTP_200_OK)
        data = serializer.validated_data
        # Only the server decides this one: a phone can't lift an official ban.
        data["official_ban"] = official_ban(list(route.path.coords)) if route.path else None
        route.dog_info = {**data, "source": "app"}
        for key, value in dog_flags(data).items():
            setattr(route, key, value)
        route.dog_checked_at = timezone.now()
        route.save(update_fields=["dog_info", "dog_checked_at", "dog_water", "dog_shade", "dog_blockers", "dog_banned"])
        return Response({"stored": True}, status=status.HTTP_200_OK)

    @action(
        detail=True,
        methods=["get", "post"],
        permission_classes=[IsAuthenticatedOrReadOnly],
        throttle_classes=when_enabled(PhotoRateThrottle),
    )
    def photos(self, request, pk=None):
        """List route photos, or add one (route owner or a completer)."""
        route = self.get_object()
        ctx = self.get_serializer_context()
        if request.method == "POST":
            # Restrict uploads to the route owner or people who've logged a
            # completion — ties photo contributions to those who've actually done
            # the trail, cutting drive-by malicious-image abuse. Moderators can
            # still remove any photo (apps.moderation), and the route owner is
            # always allowed.
            is_owner = route.user_id == request.user.id
            has_completed = Completion.objects.filter(
                route=route, user=request.user
            ).exists()
            if not (is_owner or has_completed):
                return Response(
                    {
                        "detail": "Only the route owner or someone who has completed "
                        "this route can add photos."
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            serializer = RoutePhotoSerializer(data=request.data, context=ctx)
            serializer.is_valid(raise_exception=True)
            serializer.save(user=request.user, route=route)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        # select_related fixes the N+1 on photo uploaders; cap to bound the
        # response. Bare array (not paginated) to keep the client contract.
        qs = route.photos.select_related("user").filter(is_hidden=False)[:200]
        serializer = RoutePhotoSerializer(qs, many=True, context=ctx)
        return Response(serializer.data)

    @action(
        detail=True,
        methods=["get", "post"],
        permission_classes=[IsAuthenticatedOrReadOnly],
    )
    def waypoints(self, request, pk=None):
        """List waypoints, or add one (route owner only)."""
        route = self.get_object()
        ctx = self.get_serializer_context()
        if request.method == "POST":
            if route.user_id != request.user.id:
                return Response(
                    {"detail": "Only the route owner can add waypoints."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            serializer = WaypointSerializer(data=request.data, context=ctx)
            serializer.is_valid(raise_exception=True)
            serializer.save(route=route)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        # Waypoints belong to a single route (naturally bounded); cap as a
        # safety net and return a bare array to preserve the client contract.
        qs = list(route.waypoints.all()[:500])
        ctx["nearby_photos"] = poi_community_photos(route, qs, request)
        serializer = WaypointSerializer(qs, many=True, context=ctx)
        return Response(serializer.data)

    @action(detail=False, methods=["get"], permission_classes=[])
    def heatmap(self, request):
        """Weighted, grid-snapped points ([lat, lng, weight]) of public routes.

        Start points are rounded to a ~110 m grid (privacy — no exact trailhead
        coords) and aggregated per cell (weight = sum of 1 + like count). The
        result is cached since it changes slowly.
        """
        cached = cache.get(_HEATMAP_CACHE_KEY)
        if cached is not None:
            return Response(cached)

        # Snap each start point to a ~110 m grid (3 decimal degrees) and
        # aggregate per cell entirely in the database (GROUP BY), so we don't
        # materialise every route + its like join in Python and there is no
        # arbitrary row cap. Weight = sum over the cell of (1 + like count) =
        # route count + total likes.
        rows = (
            Route.objects.filter(LISTED, is_public=True, is_hidden=False, start_point__isnull=False)
            .annotate(
                cell_lat=_SnappedCoord(F("start_point"), "ST_Y", 3),
                cell_lng=_SnappedCoord(F("start_point"), "ST_X", 3),
            )
            .values("cell_lat", "cell_lng")
            .annotate(
                route_count=Count("id", distinct=True),
                like_count=Count("likes"),
            )
        )
        points = [
            [r["cell_lat"], r["cell_lng"], r["route_count"] + r["like_count"]]
            for r in rows
        ]
        cache.set(_HEATMAP_CACHE_KEY, points, 300)  # 5 minutes
        return Response(points)

    @action(detail=True, methods=["get"], permission_classes=[])
    def nearby(self, request, pk=None):
        """Other public routes that start near this one — for discovery."""
        route = self.get_object()
        if not route.start_point:
            return Response([])
        # Cast start_point to geography so distance and the radius are measured
        # in metres, not the geometry column's native degrees (SRID 4326).
        qs = (
            Route.objects.filter(LISTED, is_public=True, is_hidden=False)
            .exclude(pk__in=[route.pk, route.variant_of_id or 0, route.duplicate_of_id or 0])
            .annotate(
                start_geog=Cast(
                    "start_point", output_field=GeometryField(geography=True)
                )
            )
            .filter(start_geog__dwithin=(route.start_point, D(km=30)))
            .annotate(dist=Distance("start_geog", route.start_point))
            .annotate(likes_total=Count("likes", distinct=True))
            .select_related("user")
            .order_by("dist")[:6]
        )
        serializer = RouteListSerializer(
            qs, many=True, context=self.get_serializer_context()
        )
        return Response(serializer.data)

    @action(detail=False, methods=["get"], permission_classes=[])
    def popular(self, request):
        """The most popular public routes — recent likes weighted, then all-time."""
        since = timezone.now() - timedelta(days=30)
        qs = (
            Route.objects.filter(LISTED, is_public=True, is_hidden=False)
            .select_related("user")
            .annotate(
                likes_total=Count("likes", distinct=True),
                rating_avg=Avg("reviews__rating"),
                rating_count=Count("reviews", distinct=True),
                recent_likes=Count(
                    "likes",
                    filter=Q(likes__created_at__gte=since),
                    distinct=True,
                ),
            )
            .order_by("-recent_likes", "-likes_total", "-id")[:8]
        )
        serializer = RouteListSerializer(
            qs, many=True, context=self.get_serializer_context()
        )
        return Response(serializer.data)

    @action(detail=False, methods=["get"], permission_classes=[IsAuthenticated])
    def feed(self, request):
        """Public routes from people the current user follows, newest first."""
        following_ids = Follow.objects.filter(follower=request.user).values_list(
            "following_id", flat=True
        )
        qs = (
            Route.objects.filter(LISTED, is_public=True, is_hidden=False, user_id__in=following_ids)
            .exclude(user_id__in=blocked_user_ids(request.user))
            .select_related("user")
            .annotate(likes_total=Count("likes", distinct=True))
        )
        page = self.paginate_queryset(qs)
        serializer = RouteListSerializer(
            page if page is not None else qs, many=True, context=self.get_serializer_context()
        )
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)
