from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response

from .models import Challenge, ChallengeUser
from .serializers import ChallengeSerializer, ChallengeUserSerializer


class ChallengeViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    queryset = Challenge.objects.all()
    serializer_class = ChallengeSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    @action(detail=True, methods=["post"], permission_classes=[IsAuthenticated])
    def join(self, request, pk=None):
        challenge = self.get_object()
        participation, _created = ChallengeUser.objects.get_or_create(
            challenge=challenge, user=request.user
        )
        serializer = ChallengeUserSerializer(participation)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
