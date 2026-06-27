# Deploying Rumio for free

Two services, both with free tiers, both deployable from a phone browser:

- **Backend (Django + PostGIS) → [Render](https://render.com)** — free web service + free PostGIS database (this repo ships a `render.yaml` blueprint).
- **Frontend (Next.js) → [Vercel](https://vercel.com)** — free hosting for the `rumio-web` app.

> Free tiers sleep when idle, so the first request after a pause is slow (cold start). That's normal.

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

## Optional — persist uploads (Cloudflare R2)

Render's free disk is ephemeral, so uploaded GPX/photos vanish on redeploy.
To keep them, create a free **Cloudflare R2** bucket and set on Render:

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

(The browsing experience works fine without R2; only file persistence needs it.)

## Optional — tuning memory (gunicorn workers)

The container starts gunicorn with a worker count from `WEB_CONCURRENCY`
(default `3`) and a `--timeout 60`. On a memory-constrained free tier (e.g.
Render's 512 MB), GeoDjango + GDAL per worker can OOM — set `WEB_CONCURRENCY=2`
(or `1`) on the service to stay within the limit.

## Alternatives

- **Database:** Neon or Supabase (PostGIS-ready). Set their `DATABASE_URL` on the
  Render service instead of using the bundled database.
- **All-in-one:** Railway or Fly.io can run both the DB and the Django container.
