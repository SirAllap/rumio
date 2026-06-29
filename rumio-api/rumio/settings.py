"""Django settings for the Rumio backend."""
import sys
from datetime import timedelta
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

# True while running the test suite — used to disable throttling in tests.
TESTING = "test" in sys.argv

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    USE_R2=(bool, False),
)
# Load a .env file if present (useful outside Docker / for local runs).
environ.Env.read_env(BASE_DIR.parent / ".env")

INSECURE_SECRET_KEY = "dev-insecure-secret-key-change-me"
SECRET_KEY = env("DJANGO_SECRET_KEY", default=INSECURE_SECRET_KEY)
DEBUG = env("DJANGO_DEBUG")
ALLOWED_HOSTS = env.list(
    "DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1", "0.0.0.0"]
)

# Never run production on the development secret key.
if not DEBUG and SECRET_KEY == INSECURE_SECRET_KEY:
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured(
        "DJANGO_SECRET_KEY must be set to a unique value when DEBUG is off."
    )

# --- Applications ---
DJANGO_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.gis",
]

THIRD_PARTY_APPS = [
    "rest_framework",
    "rest_framework_gis",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "drf_spectacular",
]

LOCAL_APPS = [
    "apps.storage",
    "apps.users",
    "apps.routes",
    "apps.social",
    "apps.challenges",
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    # WhiteNoise serves static files (admin, Swagger) in production.
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "rumio.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "rumio.wsgi.application"
ASGI_APPLICATION = "rumio.asgi.application"

# --- Database (PostGIS) ---
# Managed hosts (Render, Neon, Supabase, ...) provide a single DATABASE_URL.
# Fall back to discrete POSTGRES_* vars for local/Docker development.
if env("DATABASE_URL", default=None):
    DATABASES = {"default": env.db("DATABASE_URL")}
    DATABASES["default"]["ENGINE"] = "django.contrib.gis.db.backends.postgis"
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.contrib.gis.db.backends.postgis",
            "NAME": env("POSTGRES_DB", default="rumio"),
            "USER": env("POSTGRES_USER", default="rumio"),
            "PASSWORD": env("POSTGRES_PASSWORD", default="rumio"),
            "HOST": env("POSTGRES_HOST", default="localhost"),
            "PORT": env("POSTGRES_PORT", default="5432"),
        }
    }

AUTH_USER_MODEL = "users.User"

# --- Cache ---
# Throttling stores counters in the cache. In production set REDIS_URL so limits
# are shared and accurate across gunicorn workers; otherwise fall back to
# per-process local memory (fine for a single worker / development).
REDIS_URL = env("REDIS_URL", default="")
if REDIS_URL:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": REDIS_URL,
        }
    }
else:
    CACHES = {
        "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}
    }

# Hard caps on uploaded file sizes (bytes) to avoid memory-exhaustion DoS.
MAX_GPX_UPLOAD_BYTES = env.int("MAX_GPX_UPLOAD_BYTES", default=10 * 1024 * 1024)
MAX_PHOTO_UPLOAD_BYTES = env.int("MAX_PHOTO_UPLOAD_BYTES", default=8 * 1024 * 1024)

# Route thumbnails: render real map tiles behind the track for geographic
# context. Disabled by default (no network in tests/sandbox → deterministic
# plain rendering); enabled in production via env. Any tile-fetch failure
# falls back to the plain renderer, so this can never break uploads.
THUMBNAIL_TILES = env.bool("THUMBNAIL_TILES", default=False)
MAP_TILE_URL = env(
    "MAP_TILE_URL", default="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
)

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Email (transactional: verification + password reset) ---
# Console backend by default so development/sandbox runs print emails to stdout
# instead of needing an SMTP server. Set EMAIL_HOST (or override EMAIL_BACKEND)
# in production to deliver for real. The test runner forces the locmem backend.
EMAIL_BACKEND = env(
    "EMAIL_BACKEND",
    default="django.core.mail.backends.console.EmailBackend",
)
EMAIL_HOST = env("EMAIL_HOST", default="")
if EMAIL_HOST:
    # Real SMTP provider configured — switch off the console backend.
    EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
    EMAIL_PORT = env.int("EMAIL_PORT", default=587)
    EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
    EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
    EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=True)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="Rumio <no-reply@rumio.app>")

# Base URL of the web frontend, used to build the links inside verification and
# password-reset emails (e.g. {FRONTEND_URL}/reset-password?uid=..&token=..).
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:3000").rstrip("/")

# --- Social login (OIDC ID-token verification) ---
# Allowed audiences (OAuth client IDs) for each provider. A provider is disabled
# until at least one client ID is set, so social login is opt-in per environment.
GOOGLE_CLIENT_IDS = env.list("GOOGLE_CLIENT_IDS", default=[])
APPLE_CLIENT_IDS = env.list("APPLE_CLIENT_IDS", default=[])

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- Storage (local by default, Cloudflare R2-ready) ---
USE_R2 = env("USE_R2")
if USE_R2:
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "access_key": env("R2_ACCESS_KEY_ID"),
                "secret_key": env("R2_SECRET_ACCESS_KEY"),
                "bucket_name": env("R2_BUCKET_NAME"),
                "endpoint_url": env("R2_ENDPOINT_URL"),
                "custom_domain": env("R2_CUSTOM_DOMAIN", default=None),
                "default_acl": None,
                "querystring_auth": False,
                "signature_version": "s3v4",
            },
        },
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
        },
    }
else:
    # No object storage configured. Free hosts give the web service an
    # ephemeral disk that is wiped on redeploy/cold start, so FileSystemStorage
    # would lose every avatar/thumbnail/photo on the next reload. Persist them
    # in the (durable) database instead so uploads survive. See
    # apps.storage.backends.DatabaseStorage.
    STORAGES = {
        "default": {"BACKEND": "apps.storage.backends.DatabaseStorage"},
        "staticfiles": {
            "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
        },
    }

# --- Django REST Framework ---
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticatedOrReadOnly",
    ),
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
}

# Rate limiting (disabled while running tests to keep them deterministic).
if not TESTING:
    REST_FRAMEWORK["DEFAULT_THROTTLE_CLASSES"] = (
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    )
    REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"] = {
        "anon": env("THROTTLE_ANON", default="60/min"),
        "user": env("THROTTLE_USER", default="1000/min"),
        "login": env("THROTTLE_LOGIN", default="10/min"),
        "login_user": env("THROTTLE_LOGIN_USER", default="20/min"),
        "password_reset": env("THROTTLE_PASSWORD_RESET", default="5/min"),
    }

SIMPLE_JWT = {
    # Short-lived access tokens: they're bearer tokens that can't be revoked
    # before expiry (only refresh tokens are blacklistable), so a small window
    # limits the damage of a leaked access token. Clients refresh silently on a
    # 401, so the short lifetime is invisible in normal use.
    "ACCESS_TOKEN_LIFETIME": timedelta(
        minutes=env.int("ACCESS_TOKEN_LIFETIME_MINUTES", default=15)
    ),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    # Rotate refresh tokens and blacklist the old one so logout is enforceable.
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Rumio API",
    "DESCRIPTION": "Backend API for Rumio — share and discover outdoor GPS routes.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# --- CORS / CSRF (web frontend) ---
def _origins(name, default):
    """Read an origin list, tolerating trailing slashes and whitespace.

    django-cors-headers rejects origins that include a path (e.g. a trailing
    slash), which is an easy mistake when copying a site URL — normalize it.
    """
    return [o.strip().rstrip("/") for o in env.list(name, default=default) if o.strip()]


CORS_ALLOWED_ORIGINS = _origins("CORS_ALLOWED_ORIGINS", ["http://localhost:3000"])

# Trusted origins for CSRF (admin login when served behind a proxy/HTTPS).
CSRF_TRUSTED_ORIGINS = _origins("CSRF_TRUSTED_ORIGINS", [])

# --- Logging ---
# Send everything to stdout/stderr so the platform (Render, Docker, etc.)
# captures it. Level is env-driven; default to INFO in prod, DEBUG locally.
LOG_LEVEL = env("DJANGO_LOG_LEVEL", default="DEBUG" if DEBUG else "INFO")
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {
            "format": "{levelname} {asctime} {name} {message}",
            "style": "{",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "verbose",
        },
    },
    "root": {"handlers": ["console"], "level": LOG_LEVEL},
    "loggers": {
        "django": {
            "handlers": ["console"],
            "level": LOG_LEVEL,
            "propagate": False,
        },
        # Keep SQL noise out unless explicitly requested.
        "django.db.backends": {
            "handlers": ["console"],
            "level": "WARNING",
            "propagate": False,
        },
        # Pillow is very chatty at DEBUG (plugin imports on every image op).
        "PIL": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
    },
}

# --- Production hardening (only when DEBUG is off) ---
if not DEBUG:
    # Compress + hash static assets, served by WhiteNoise.
    STORAGES["staticfiles"] = {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"
    }
    # Managed hosts (Render, etc.) terminate TLS at a proxy.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
