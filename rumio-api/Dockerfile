FROM python:3.12-slim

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

# Worker count is env-driven (gunicorn reads WEB_CONCURRENCY) so constrained
# hosts can dial it down to avoid OOM; --timeout guards against stuck workers.
ENV WEB_CONCURRENCY=3
# Production default. docker-compose overrides this with runserver for dev.
CMD ["gunicorn", "rumio.wsgi:application", "--bind", "0.0.0.0:8000", "--timeout", "60"]
