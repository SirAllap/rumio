from rest_framework.routers import DefaultRouter

from .views import TrackingSessionViewSet

router = DefaultRouter()
router.register(r"sessions", TrackingSessionViewSet, basename="tracking-session")

urlpatterns = router.urls
