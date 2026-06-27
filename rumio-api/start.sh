#!/bin/sh
# Container entrypoint for the Rumio API (used by Render).
# Apply migrations, collect static files, then start gunicorn.
set -e

python manage.py migrate --noinput
python manage.py collectstatic --noinput

exec gunicorn rumio.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" \
  --timeout 60
