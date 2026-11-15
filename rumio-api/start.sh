#!/bin/sh
# Container entrypoint for the Rumio API (used by Render).
# Apply migrations, collect static files, then start gunicorn.
set -e

python manage.py migrate --noinput
python manage.py collectstatic --noinput

# Promote an account to admin without a shell (Render free tier has none): set
# BOOTSTRAP_ADMIN_USERNAME (or _EMAIL) on your existing account and redeploy to
# make it staff + superuser + moderator. Idempotent; best-effort. _PASSWORD is
# only needed to create the account if it doesn't exist yet.
if [ -n "${BOOTSTRAP_ADMIN_USERNAME:-}${BOOTSTRAP_ADMIN_EMAIL:-}" ]; then
  python manage.py bootstrap_admin \
    ${BOOTSTRAP_ADMIN_USERNAME:+--username "$BOOTSTRAP_ADMIN_USERNAME"} \
    ${BOOTSTRAP_ADMIN_EMAIL:+--email "$BOOTSTRAP_ADMIN_EMAIL"} \
    ${BOOTSTRAP_ADMIN_PASSWORD:+--password "$BOOTSTRAP_ADMIN_PASSWORD"} \
    $( [ "${BOOTSTRAP_ADMIN_RESET_PASSWORD:-false}" = "true" ] && echo --reset-password ) \
    || echo "bootstrap_admin skipped"
fi

# Grant the 6-month launch promo to EXISTING users who signed up before it (the
# auto-grant only covers new signups). Opt in with BACKFILL_PROMO=true; idempotent
# (skips users who already have an end date), so safe to leave on.
if [ "${BACKFILL_PROMO:-false}" = "true" ]; then
  python manage.py backfill_promo || echo "backfill_promo skipped"
fi

# Optionally seed demo content on boot so a fresh (Shell-less, free-tier) demo
# deploy isn't empty. Off by default so real deployments never couple their
# startup path to demo seeding (a future non-idempotent seed_demo could
# otherwise mutate production data on every cold start). Opt in with
# SEED_DEMO=true (set in render.yaml for the demo instance); never blocks boot.
if [ "${SEED_DEMO:-false}" = "true" ]; then
  python manage.py seed_demo || echo "seed_demo skipped"
fi

# One-time pre-launch cleanup: delete test routes, keeping only OpenStreetMap
# imports. Opt in with PRUNE_TEST_ROUTES=true for a SINGLE deploy, then UNSET it
# — left on it would delete real users' routes on every boot once the app is
# live. Best-effort; never blocks boot.
if [ "${PRUNE_TEST_ROUTES:-false}" = "true" ]; then
  python manage.py prune_test_routes --yes || echo "prune_test_routes skipped"
fi

# Import real public routes from OpenStreetMap (ODbL) so the app launches with
# genuine content — not just synthetic demo data. Runs in the BACKGROUND so a
# slow Overpass/elevation fetch never delays gunicorn or the health check, and
# best-effort so it can't fail the deploy. --skip-if-populated makes it a cheap
# no-op (no network) on later cold starts once seeded. ON BY DEFAULT so it
# doesn't depend on a Render Blueprint env-var sync to take effect; set
# IMPORT_OSM=false to disable. Tune region/limit via env vars.
if [ "${IMPORT_OSM:-true}" = "true" ]; then
  ( python manage.py import_osm_routes \
      --region "${IMPORT_OSM_REGION:-andalucia}" \
      --limit "${IMPORT_OSM_LIMIT:-60}" \
      --skip-if-populated "${IMPORT_OSM_LIMIT:-60}" \
      || echo "import_osm_routes skipped"
    # Fill in elevation for any routes imported flat (elevation API was rate-
    # limited). Bounded per boot; runs after the import so they don't compete,
    # and becomes a quick no-op once every route has a profile.
    python manage.py backfill_osm_elevation --limit "${BACKFILL_ELEVATION_LIMIT:-25}" \
      || echo "backfill_osm_elevation skipped" ) &
fi

exec gunicorn rumio.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" \
  --timeout 60
