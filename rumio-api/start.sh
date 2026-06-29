#!/bin/sh
# Container entrypoint for the Rumio API (used by Render).
# Apply migrations, collect static files, then start gunicorn.
set -e

python manage.py migrate --noinput
python manage.py collectstatic --noinput

# Optionally seed demo content on boot so a fresh (Shell-less, free-tier) demo
# deploy isn't empty. Off by default so real deployments never couple their
# startup path to demo seeding (a future non-idempotent seed_demo could
# otherwise mutate production data on every cold start). Opt in with
# SEED_DEMO=true (set in render.yaml for the demo instance); never blocks boot.
if [ "${SEED_DEMO:-false}" = "true" ]; then
  python manage.py seed_demo || echo "seed_demo skipped"
fi

exec gunicorn rumio.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" \
  --timeout 60
