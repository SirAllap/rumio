from django.db.models import Prefetch
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response

from .models import Challenge, ChallengeUser
from .serializers import ChallengeSerializer, ChallengeUserSerializer
from .services import recompute_progress


class ChallengeViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    queryset = Challenge.objects.all()
    serializer_class = ChallengeSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        qs = Challenge.objects.all()
        user = self.request.user
        if user.is_authenticated:
            # Attach the requesting user's own participation so the serializer
            # can expose joined/progress/completed without an N+1 per challenge.
            qs = qs.prefetch_related(
                Prefetch(
                    "participants",
                    queryset=ChallengeUser.objects.filter(user=user),
                    to_attr="my_participation",
                )
            )
        return qs

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def join(self, request, pk=None):
        challenge = self.get_object()
        participation, _created = ChallengeUser.objects.get_or_create(
            challenge=challenge, user=request.user
        )
        # Count routes the user has already logged in the window so joining late
        # doesn't strand them at zero progress.
        recompute_progress(participation)
        serializer = ChallengeUserSerializer(participation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
