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
    "DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"]
)

# Known placeholder / insecure secret keys that must never be used in
# production. Includes the in-code dev default and the value shipped in
# .env.example, so copying the example and flipping DEBUG can't run prod on a
# publicly known key.
INSECURE_SECRET_KEYS = {
    INSECURE_SECRET_KEY,
    "change-me-in-production",
}

if not DEBUG:
    from django.core.exceptions import ImproperlyConfigured

    # Never run production on a known/placeholder secret key (or a too-short
    # one with insufficient entropy).
    if SECRET_KEY in INSECURE_SECRET_KEYS or len(SECRET_KEY) < 32:
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY must be set to a unique, high-entropy value "
            "(at least 32 characters) when DEBUG is off."
        )

    # Require an explicit, non-empty ALLOWED_HOSTS in production rather than
    # relying on the permissive development default.
    if not env.list("DJANGO_ALLOWED_HOSTS", default=[]):
        raise ImproperlyConfigured(
            "DJANGO_ALLOWED_HOSTS must be set explicitly when DEBUG is off."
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
    # Required since Django 6.0 to use ArrayField / GinIndex (postgres.E005);
    # routes.Route.tags relies on both.
    "django.contrib.postgres",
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
    "apps.tracking",
    "apps.moderation",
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

# Reuse database connections for up to CONN_MAX_AGE seconds instead of opening a
# fresh one per request. Important on managed Postgres (Neon/Render) where a new
# connection is comparatively expensive; health checks drop conns the server has
# already closed so a pooled-but-dead connection can't surface as a 500.
DATABASES["default"]["CONN_MAX_AGE"] = env.int("CONN_MAX_AGE", default=60)
DATABASES["default"]["CONN_HEALTH_CHECKS"] = True

AUTH_USER_MODEL = "users.User"

# Path prefix for the Django admin. Moving it off the well-known /admin/ in
# production cuts automated login-bruteforce noise. Keep the trailing slash.
ADMIN_URL = env("DJANGO_ADMIN_URL", default="admin/")

# Let users sign in with either their username or their email. The custom
# backend handles both; the default ModelBackend stays as a fallback (e.g. for
# the Django admin, which authenticates by username).
AUTHENTICATION_BACKENDS = [
    "apps.users.backends.EmailOrUsernameModelBackend",
    "django.contrib.auth.backends.ModelBackend",
]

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

# Minimum length (metres) a recorded/drawn route must cover to be saved. Keeps
# accidental near-zero "blips" (a few seconds standing still) out of the feed,
# search, stats, and challenge progress. Distance-based, like Wikiloc's
# "trail too short" guard.
MIN_ROUTE_DISTANCE_M = env.int("MIN_ROUTE_DISTANCE_M", default=100)

# Fill in altitude (via an elevation API) for uploaded GPX files that have none.
# Best-effort and time-bounded; turn off if the elevation API causes trouble.
# (Never during tests: they must not depend on a network service.)
ELEVATION_LOOKUP_ON_UPLOAD = env.bool("ELEVATION_LOOKUP_ON_UPLOAD", default=True) and not TESTING

# Launch promo: new users get premium free for PREMIUM_PROMO_MONTHS months.
# Flip PREMIUM_PROMO_ENABLED off once real billing is live (existing promo users
# keep their premium_until until it lapses).
PREMIUM_PROMO_ENABLED = env.bool("PREMIUM_PROMO_ENABLED", default=True)

# While on, every signed-in user can use the premium-gated features (live
# tracking, offline downloads...). Off = enforce the paywall again. Kept as a
# single switch so "free for everyone for now" can be reverted without code.
PREMIUM_FREE_FOR_ALL = env.bool("PREMIUM_FREE_FOR_ALL", default=True)
PREMIUM_PROMO_MONTHS = env.int("PREMIUM_PROMO_MONTHS", default=6)

# Expo push notifications ("send this route to my phone"). The access token is
# optional — only needed if the Expo project enforces push security. Leave blank
# in dev; set EXPO_ACCESS_TOKEN in production if enhanced security is enabled.
EXPO_ACCESS_TOKEN = env("EXPO_ACCESS_TOKEN", default="")

# Public web base used to build live-tracking share links (Profile → web app).
TRACKING_SHARE_BASE_URL = env(
    "TRACKING_SHARE_BASE_URL", default="https://rumio-blush.vercel.app"
)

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
        # Tighter scoped limits on the other unauthenticated auth endpoints to
        # curb account-creation flooding / enumeration and refresh hammering.
        "register": env("THROTTLE_REGISTER", default="5/min"),
        "refresh": env("THROTTLE_REFRESH", default="20/min"),
        # Moderation write endpoints — capped well below the global user rate so
        # report/block can't be used to flood the review queue or harass.
        "report": env("THROTTLE_REPORT", default="20/min"),
        "block": env("THROTTLE_BLOCK", default="30/min"),
        # Bounds a compromised moderator token; generous for real review work.
        "moderation": env("THROTTLE_MODERATION", default="120/min"),
        # Write/UGC endpoints — defence-in-depth caps (per user, or per IP for
        # anon) well above normal interactive use, so one account/IP can't flood
        # content, follows, push or verification mail. See core/throttles.py.
        "comment": env("THROTTLE_COMMENT", default="20/min"),
        "review": env("THROTTLE_REVIEW", default="20/min"),
        "condition": env("THROTTLE_CONDITION", default="20/min"),
        "completion": env("THROTTLE_COMPLETION", default="30/min"),
        "dog_report": env("THROTTLE_DOG_REPORT", default="10/min"),
        "dog_info": env("THROTTLE_DOG_INFO", default="30/min"),
        "photo": env("THROTTLE_PHOTO", default="15/min"),
        "follow": env("THROTTLE_FOLLOW", default="30/min"),
        "push_send": env("THROTTLE_PUSH_SEND", default="10/min"),
        "push_token": env("THROTTLE_PUSH_TOKEN", default="15/min"),
        "verify_resend": env("THROTTLE_VERIFY_RESEND", default="5/min"),
        "social_login": env("THROTTLE_SOCIAL_LOGIN", default="10/min"),
    }

# Configure DRF's view of the proxy chain so client-IP-based throttles see the
# real client IP rather than a spoofable X-Forwarded-For. Adjust to the number
# of trusted proxies in front of the app (Render terminates at one).
NUM_PROXIES = env.int("NUM_PROXIES", default=1)
REST_FRAMEWORK["NUM_PROXIES"] = NUM_PROXIES

SIMPLE_JWT = {
    # Short-lived access tokens: they're bearer tokens that can't be revoked
    # before expiry (only refresh tokens are blacklistable), so a small window
    # limits the damage of a leaked access token. Clients refresh silently on a
    # 401, so the short lifetime is invisible in normal use.
    "ACCESS_TOKEN_LIFETIME": timedelta(
        minutes=env.int("ACCESS_TOKEN_LIFETIME_MINUTES", default=15)
    ),
    # Long-lived refresh tokens: people stay signed in for a year on their
    # phone. Each refresh rotates the token, so the year restarts with use, and
    # logout / blacklisting still revoke it at once.
    "REFRESH_TOKEN_LIFETIME": timedelta(days=env.int("REFRESH_TOKEN_LIFETIME_DAYS", default=365)),
    # Rotate refresh tokens and blacklist the old one so logout is enforceable.
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    # Sign tokens with a dedicated key (falls back to SECRET_KEY) so a leak of
    # one secret does not automatically compromise the other. Set
    # DJANGO_JWT_SIGNING_KEY to a distinct high-entropy value in production.
    "SIGNING_KEY": env("DJANGO_JWT_SIGNING_KEY", default=SECRET_KEY),
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Rumio API",
    "DESCRIPTION": "Backend API for Rumio — share and discover outdoor GPS routes.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# Expose the OpenAPI schema + Swagger UI only when explicitly enabled. Defaults
# to on in development and off in production, so the API surface isn't advertised
# to the world by default. Flip API_DOCS_ENABLED=true to publish docs in prod.
API_DOCS_ENABLED = env.bool("API_DOCS_ENABLED", default=DEBUG)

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

# --- Error monitoring (Sentry) ---
# Opt-in: a no-op unless SENTRY_DSN is set, so dev/test/sandbox runs are
# unaffected. PII is not sent by default; traces sampling is env-tunable.
SENTRY_DSN = env("SENTRY_DSN", default="")
if SENTRY_DSN:
    import sentry_sdk
    from sentry_sdk.integrations.django import DjangoIntegration

    sentry_sdk.init(
        dsn=SENTRY_DSN,
        integrations=[DjangoIntegration()],
        traces_sample_rate=env.float("SENTRY_TRACES_SAMPLE_RATE", default=0.0),
        send_default_pii=False,
        environment=env("SENTRY_ENVIRONMENT", default="production"),
    )

# --- Production hardening (only when DEBUG is off) ---
if not DEBUG:
    from django.core.exceptions import ImproperlyConfigured

    # Verification + password-reset emails need a real backend in production.
    # While email isn't set up yet, don't crash the whole app: fall back to the
    # dummy backend (silently discards mail) and warn. Those emails won't be
    # delivered until EMAIL_HOST/EMAIL_BACKEND is configured. Set
    # REQUIRE_EMAIL_BACKEND=true to restore the hard fail before going live.
    if "console" in EMAIL_BACKEND:
        if env.bool("REQUIRE_EMAIL_BACKEND", default=False):
            raise ImproperlyConfigured(
                "A real email backend must be configured in production "
                "(set EMAIL_HOST or EMAIL_BACKEND); the console backend would "
                "drop verification and password-reset emails."
            )
        import sys

        print(
            "WARNING: no real email backend configured — using the dummy "
            "backend; verification and password-reset emails will NOT be sent.",
            file=sys.stderr,
        )
        EMAIL_BACKEND = "django.core.mail.backends.dummy.EmailBackend"

    # CORS/CSRF origins are sync:false in render.yaml. If they're left unset the
    # localhost defaults would 403 the real frontend — require them explicitly.
    if not env.list("CORS_ALLOWED_ORIGINS", default=[]):
        raise ImproperlyConfigured(
            "CORS_ALLOWED_ORIGINS must be set explicitly in production "
            "(the web frontend's origin)."
        )
    if not env.list("CSRF_TRUSTED_ORIGINS", default=[]):
        raise ImproperlyConfigured(
            "CSRF_TRUSTED_ORIGINS must be set explicitly in production "
            "(needed for admin login over HTTPS behind a proxy)."
        )

    # Compress + hash static assets, served by WhiteNoise.
    STORAGES["staticfiles"] = {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"
    }
    # Managed hosts (Render, etc.) terminate TLS at a proxy.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    CSRF_COOKIE_HTTPONLY = True
    # Force HTTPS for the session-based surfaces (admin, Swagger UI).
    SECURE_SSL_REDIRECT = env.bool("DJANGO_SECURE_SSL_REDIRECT", default=True)
    # HSTS: tell browsers to only ever talk HTTPS. Default 1 year; include
    # subdomains and allow preload. Override the duration via env if needed.
    SECURE_HSTS_SECONDS = env.int("DJANGO_SECURE_HSTS_SECONDS", default=31536000)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
