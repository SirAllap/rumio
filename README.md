# Rumio

A platform to share and discover outdoor GPS routes (hiking, cycling, trail
running). Django + GeoDjango backend on PostGIS, a Next.js web app (SSR for SEO)
and an Expo mobile app, all built on the same API.

```
rumio/
├── rumio-api/          # Django backend (DRF + GeoDjango, PostGIS)
├── rumio-web/          # Next.js 14 web app (App Router, TypeScript, Tailwind)
├── rumio-mobile/       # Expo mobile app (React Native, TypeScript)
├── docker-compose.yml  # PostGIS + API for local development
├── render.yaml         # Backend deployment blueprint (Render)
└── DEPLOY.md           # Free deployment guide (Render + Vercel)
```

## Features

- **Routes**: upload a GPX **or** draw the route on the map; distance, elevation
  gain and duration plus difficulty are computed automatically; an auto-generated
  track thumbnail; elevation profile; real-time weather (Open-Meteo).
- **Plan-ahead weather**: pick a future date and start time and get the forecast
  across the whole trip duration — an averaged outlook, an hour-by-hour
  breakdown when conditions vary, a suggested best start time, and
  season/heat/rain/wind/daylight recommendations. Forecasts are cached locally
  so a planned trip stays available offline.
- **Discovery**: explore with a map + filters (activity, difficulty,
  distance/elevation ranges), full-text search over title and description,
  spatial search (bounding box / nearby), a heatmap of popular areas, pagination.
- **Social**: likes, comments, following users, a feed of people you follow,
  saved routes (bookmarks), photos and waypoints, community challenges with
  progress tracking.
- **Accounts**: registration/login (JWT with refresh-token rotation and
  blacklist-on-logout), email verification, password reset by email, profile
  editing, password change.
- **Mobile**: record a GPS track and upload it, plus explore, view, like,
  comment, save, and challenges.

## Apps

| Folder | What it is | How to start |
|---|---|---|
| `rumio-api/` | Django/GeoDjango API | `docker compose up` (see below) |
| `rumio-web/` | Next.js web (SSR/SEO) | `cd rumio-web && npm install && npm run dev` |
| `rumio-mobile/` | Expo app | `cd rumio-mobile && npm install && npx expo start` |

CI (GitHub Actions) runs the backend tests and the typecheck/tests/build for web
and mobile on every PR. Free deployment is documented in
[`DEPLOY.md`](./DEPLOY.md).

## Stack

- **Django 5 + Django REST Framework + GeoDjango**
- **PostgreSQL + PostGIS** for geometries and spatial queries
- **SimpleJWT** for authentication (rotation + blacklist)
- **drf-spectacular** for the OpenAPI schema / Swagger UI
- **gpxpy** for parsing GPX files, **Pillow** for thumbnails
- **Redis** for caching when `REDIS_URL` is set (in-memory cache otherwise)
- **django-storages + boto3** (Cloudflare R2-ready; without R2, uploads are
  stored in the PostgreSQL database via `DatabaseStorage` by default)

## Getting started (Docker)

```bash
cp .env.example .env          # adjust values if you like
docker compose up --build
```

- API: <http://localhost:8000>
- Swagger UI: <http://localhost:8000/api/docs/>
- Admin: <http://localhost:8000/admin/>
- Health check: <http://localhost:8000/api/health/>

The PostGIS extension is enabled automatically when migrations are applied (the
dev database user has superuser permissions).

Create a superuser:

```bash
docker compose exec api python manage.py createsuperuser
```

Seed demo content (a demo user with six public routes, social activity and
challenges) so the app isn't empty:

```bash
docker compose exec api python manage.py seed_demo
```

### Real routes from OpenStreetMap (for launch)

`seed_demo` is synthetic. To launch with **real** routes, import them from
OpenStreetMap, whose route relations are free to reuse under the ODbL (with
attribution) — unlike AllTrails/Wikiloc/Komoot/Strava, whose terms forbid
scraping. The importer fetches relations for a region, stitches their geometry,
works out the climb from public terrain data (Terrain Tiles on AWS), and runs each track through the same
metrics/difficulty/thumbnail pipeline as a user upload. Imported routes are
owned by a dedicated **OpenStreetMap** account so the required credit shows on
every route card.

```bash
# By a named region preset (andalucia, catalonia, madrid, spain)
docker compose exec api python manage.py import_osm_routes --region andalucia --limit 40

# By an explicit bounding box (west,south,east,north)
docker compose exec api python manage.py import_osm_routes --bbox -5.9,37.3,-5.8,37.4

# Preview without writing
docker compose exec api python manage.py import_osm_routes --region madrid --dry-run
```

Routes come with real OSM descriptions where available, enriched tags
(paved/mountain/wheelchair/dog-friendly), computed difficulty and elevation
profile, and a balanced spread across activity types so every discovery filter
has content. Idempotent (re-running tops up new routes without duplicating).
Attribution note: keep the "© OpenStreetMap contributors (ODbL)" credit that
each imported route carries — it satisfies the licence.

**On Render (no shell needed):** `render.yaml` sets `IMPORT_OSM=true`, so
`start.sh` runs the import automatically on deploy — in the background (it never
blocks the health check) and only until `IMPORT_OSM_LIMIT` routes exist, after
which cold starts skip it without any network call. Tune it from the Render
dashboard env vars: `IMPORT_OSM_REGION` (`andalucia`, `catalonia`, `madrid`,
`spain`) and `IMPORT_OSM_LIMIT`.

## Main endpoints

```
POST   /api/auth/register/
POST   /api/auth/login/            → JWT (access + refresh)
POST   /api/auth/refresh/
POST   /api/auth/logout/           → blacklist the refresh token
GET    /api/auth/me/               → current user
POST   /api/auth/password/         → change password

GET    /api/routes/                → list + filters + spatial search
POST   /api/routes/                → create a route (GPX upload or drawn path)
GET    /api/routes/{id}/           → detail (GeoJSON geometry)
PATCH  /api/routes/{id}/           → edit (owner only)
DELETE /api/routes/{id}/           → delete (owner only)
GET    /api/routes/{id}/gpx/       → download the original GPX
POST   /api/routes/{id}/like/      DELETE to unlike
POST   /api/routes/{id}/save/      DELETE to unsave
GET    /api/routes/saved/          → your bookmarked routes
GET    /api/routes/{id}/comments/  POST to comment
GET    /api/routes/{id}/photos/    POST to add a photo
GET    /api/routes/{id}/waypoints/ POST to add a waypoint (owner only)
GET    /api/routes/feed/           → routes from people you follow
GET    /api/routes/heatmap/        → aggregated popular-area points

DELETE /api/comments/{id}/         → delete your own comment

GET    /api/users/{username}/
GET    /api/users/{username}/routes/
POST   /api/users/{username}/follow/    DELETE to unfollow
GET    /api/users/{username}/followers/
GET    /api/users/{username}/following/

GET    /api/challenges/
POST   /api/challenges/{id}/join/
```

### Spatial search

```bash
# Routes whose start point falls inside a bounding box (Seville)
GET /api/routes/?bbox=-5.9,37.3,-5.8,37.4

# Routes near a point (lng,lat) within a radius in km
GET /api/routes/?near=-5.89,37.31&radius_km=20

# Combinable filters
GET /api/routes/?activity_type=hiking&difficulty=moderate&search=sierra
```

### Upload a route

```bash
curl -X POST http://localhost:8000/api/routes/ \
  -H "Authorization: Bearer <token>" \
  -F "gpx_file=@test.gpx" \
  -F "title=My first route" \
  -F "activity_type=hiking"
# → returns the computed distance_km, elevation_gain_m, duration_min and
#   difficulty, with the geometry stored in PostGIS.
```

## Tests

```bash
docker compose run --rm api python manage.py test
```

## Deploy (free)

See [`DEPLOY.md`](./DEPLOY.md) — backend on Render (free PostGIS via the
`render.yaml` blueprint) and the web app on Vercel. For a step-by-step,
copy-paste checklist use [`docs/RUNBOOK.md`](./docs/RUNBOOK.md).

## Documentation

- [`DEPLOY.md`](./DEPLOY.md) — free deployment guide (Render + Vercel).
- [`docs/RUNBOOK.md`](./docs/RUNBOOK.md) — ordered, copy-paste deploy checklist.
- [`docs/BRANDING.md`](./docs/BRANDING.md) — placeholder assets to replace before launch.
- [`docs/legal/`](./docs/legal/) — Terms of Service and Privacy Policy templates.

## Storage (Cloudflare R2)

Without R2 (`USE_R2=False`, the default), uploads are persisted in the
PostgreSQL database via `DatabaseStorage` — not on the local filesystem — so
they survive redeploys on ephemeral free-tier disks (see
[`DEPLOY.md`](./DEPLOY.md)). To use R2 in production, set the following in `.env`
(no code changes needed — it's configuration only):

```
USE_R2=True
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=...
R2_ENDPOINT_URL=https://<account>.r2.cloudflarestorage.com
```

The bucket must be publicly readable for images to load — see the R2 note in
[`DEPLOY.md`](./DEPLOY.md).
