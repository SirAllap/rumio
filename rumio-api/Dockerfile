# Pinned to the image digest for reproducible, tamper-proof builds: a mutable
# tag can be repointed upstream, but a digest can't. The tag is kept for
# readability; the digest after @ is what's actually enforced. To bump, run
# `docker buildx imagetools inspect python:3.12.11-slim` (or let Dependabot
# update it) and replace the digest below.
FROM python:3.12.11-slim@sha256:47ae396f09c1303b8653019811a8498470603d7ffefc29cb07c88f1f8cb3d19f

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

# Native dependencies for GeoDjango (GDAL/GEOS/PROJ) and Pillow.
RUN apt-get update && apt-get install -y --no-install-recommends \
        gdal-bin \
        libgdal-dev \
        libgeos-dev \
        libproj-dev \
        binutils \
        && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Run as an unprivileged user instead of root.
RUN useradd --create-home --uid 10001 appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

# Worker count is env-driven so constrained hosts can dial it down to avoid OOM
# (GeoDjango + GDAL is memory-hungry per worker); --timeout guards against stuck
# workers. Run via a shell so ${WEB_CONCURRENCY} expands and --workers is honored
# (a bare `gunicorn` CMD with no --workers would silently default to 1 worker).
# Default 2 matches start.sh and render.yaml (the production/Render path).
# Production default. docker-compose overrides this with runserver for dev.
CMD ["sh", "-c", "gunicorn rumio.wsgi:application --bind 0.0.0.0:8000 --workers ${WEB_CONCURRENCY:-2} --timeout 60"]
