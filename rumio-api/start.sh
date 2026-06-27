#!/bin/sh
# Container entrypoint for the Rumio API (used by Render).
# Apply migrations, collect static files, then start gunicorn.
set -e

python manage.py migrate --noinput
python manage.py collectstatic --noinput

# Seed demo content on boot so a fresh (Shell-less, free-tier) deploy isn't
# empty. seed_demo is idempotent, so this is a cheap no-op once seeded. Set
# SEED_DEMO=false to disable; never let it block startup.
if [ "${SEED_DEMO:-true}" = "true" ]; then
  python manage.py seed_demo || echo "seed_demo skipped"
fi

exec gunicorn rumio.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" \
  --timeout 60
