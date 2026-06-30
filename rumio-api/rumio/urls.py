from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
)

from apps.storage.views import serve_stored_file

from .health import health

urlpatterns = [
    path(settings.ADMIN_URL, admin.site.urls),
    path("api/health/", health, name="health"),
    # API
    path("api/auth/", include("apps.users.auth_urls")),
    path("api/users/", include("apps.users.urls")),
    path("api/routes/", include("apps.routes.urls")),
    path("api/", include("apps.social.urls")),
    path("api/challenges/", include("apps.challenges.urls")),
    path("api/tracking/", include("apps.tracking.urls")),
    path("api/moderation/", include("apps.moderation.urls")),
]

# OpenAPI schema + Swagger UI — only mounted when explicitly enabled (off in
# production by default) so the API surface isn't advertised to the world.
if settings.API_DOCS_ENABLED:
    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path(
            "api/docs/",
            SpectacularSwaggerView.as_view(url_name="schema"),
            name="swagger-ui",
        ),
    ]

# Serve user-uploaded media. With cloud storage (R2) the bucket serves files
# directly. Otherwise files live in the database (DatabaseStorage) and we serve
# them ourselves — WhiteNoise only serves collected *static* files, and Django
# doesn't serve media in production by default, so without this every
# thumbnail/photo/avatar URL 404s.
if not settings.USE_R2:
    media_path = settings.MEDIA_URL.lstrip("/")
    urlpatterns += [
        re_path(
            rf"^{media_path}(?P<path>.*)$",
            serve_stored_file,
            name="stored-file",
        ),
    ]
