# Deploying Rumio for free

Two services, both with free tiers, both deployable from a phone browser:

- **Backend (Django + PostGIS) → [Render](https://render.com)** — free web service + free PostGIS database (this repo ships a `render.yaml` blueprint).
- **Frontend (Next.js) → [Vercel](https://vercel.com)** — free hosting for the `rumio-web` app.

> Free tiers sleep when idle, so the first request after a pause is slow (cold start). That's normal.

> **Going live?** Once deployed, see [LAUNCH.md](./LAUNCH.md) for the go-live switches (make yourself admin, grant the launch promo, clear test data, import routes) — all via Render env vars, no shell needed.

---

## Step 1 — Backend on Render

1. Push this branch to GitHub (already done) and sign in to Render with GitHub.
2. **New → Blueprint**, pick this repo and the branch. Render reads `render.yaml`
   and proposes a **PostGIS database** + a **Dockerized web service** (`rumio-api`).
3. Click **Apply**. Wait for the first deploy (it runs migrations, which enable
   the PostGIS extension automatically).
4. Copy your API URL, e.g. `https://rumio-api.onrender.com`. Check
   `https://rumio-api.onrender.com/api/docs/` loads (Swagger UI).

You'll set `CORS_ALLOWED_ORIGINS` / `CSRF_TRUSTED_ORIGINS` in Step 3, once you
have the Vercel URL.

## Step 2 — Frontend on Vercel

1. Sign in to Vercel with GitHub, **Add New → Project**, import this repo.
2. **Important:** set **Root Directory** to `rumio-web`.
3. Add an Environment Variable:
   - `NEXT_PUBLIC_API_URL` = your Render API URL (e.g. `https://rumio-api.onrender.com`)
4. **Deploy.** You'll get a URL like `https://rumio-web-xxxx.vercel.app`.

## Step 3 — Connect them (CORS)

Back in Render → `rumio-api` → **Environment**, set and save (triggers a redeploy):

- `CORS_ALLOWED_ORIGINS` = `https://<your-vercel-domain>.vercel.app`
- `CSRF_TRUSTED_ORIGINS` = `https://<your-vercel-domain>.vercel.app`

Now open the Vercel URL on your phone. Register an account, upload a `.gpx`,
and you'll see the route page, map, elevation profile and weather.

---

## Uploads persist by default (database storage)

Render's free disk is **ephemeral** — anything written to it (avatars, route
map thumbnails, photos, GPX) is wiped on every redeploy or cold start, so the
image shows right after upload then 404s on the next reload. To avoid this with
no extra setup, uploads are stored in the **PostgreSQL database** (which *is*
persistent) by default. This needs no external account and works out of the box
on the free tier.

This is ideal for a small/hobby deploy. If your uploads grow large, move them to
object storage (R2) so they don't bloat the database — see below.

## Optional — move uploads to Cloudflare R2 (scale)

To store uploads in object storage instead of the database, create a free
**Cloudflare R2** bucket and set on Render:

```
USE_R2=True
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=rumio
R2_ENDPOINT_URL=https://<account-id>.r2.cloudflarestorage.com
# Optional: serve files from a public custom domain (see note below)
R2_CUSTOM_DOMAIN=files.example.com
```

The storage backend is configured with `querystring_auth=False`, so it returns
plain (unsigned) object URLs. For images to load in the browser the bucket must
be **publicly readable** — either enable R2's public bucket / `r2.dev` URL or
attach a custom domain and set `R2_CUSTOM_DOMAIN` to it. Without public access,
upload still works but the URLs will 403.

(Uploads already persist via the database without R2; switch to R2 only when you
want to keep large media out of the database.)

## Optional — tuning memory (gunicorn workers)

The container starts gunicorn with a worker count from `WEB_CONCURRENCY`
(default `2`, matching `render.yaml` and `start.sh`) and a `--timeout 60`. On a
memory-constrained free tier (e.g. Render's 512 MB), GeoDjango + GDAL per worker
can OOM — keep `WEB_CONCURRENCY=2` (or drop to `1`) to stay within the limit, or
raise it on larger instances.

## Database — use Neon (free & persistent)

Render's free PostgreSQL is **deleted after ~30 days**. Use [Neon](https://neon.tech)'s
free tier instead — it's persistent and PostGIS-ready. The blueprint no longer
provisions a Render database; it expects an external `DATABASE_URL`.

1. Create a free Neon project. In the SQL editor (or it happens automatically on
   first `migrate`) PostGIS is available — the initial migration runs
   `CreateExtension("postgis")`, so no manual SQL is needed.
2. Copy Neon's **direct** connection string (the one *without* `-pooler` in the
   host) and append `?sslmode=require`:
   `postgresql://USER:PASS@ep-xxxx.<region>.aws.neon.tech/neondb?sslmode=require`
3. In the Render dashboard → `rumio-api` → **Environment**, set `DATABASE_URL`
   to that string, then **Manual Deploy**. `start.sh` runs `migrate`
   (creates the postgis extension + all tables) and `seed_demo` automatically.
4. Verify `GET /api/health/` returns OK and the app loads routes.

**Carrying over existing data (optional).** Fresh deploys start empty (then
seed demo content). To keep current data, dump from the old DB and restore into
Neon before switching:

```sh
pg_dump "$OLD_DATABASE_URL" -Fc -f rumio.dump
pg_restore --no-owner --no-privileges -d "$NEON_DATABASE_URL" rumio.dump
```

## Alternatives

- **Database:** Supabase is another PostGIS-ready option (same `DATABASE_URL` swap).
- **All-in-one:** Railway or Fly.io can run both the DB and the Django container.
