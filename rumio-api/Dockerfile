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

EXPOSE 8000

# Production default. docker-compose overrides this with runserver for dev.
CMD ["gunicorn", "rumio.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3"]
