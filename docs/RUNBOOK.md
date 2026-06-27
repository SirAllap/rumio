# Deploy runbook (copy-paste)

A tight, ordered checklist to take Rumio from repo → live. For the "why" behind
each choice, see [`../DEPLOY.md`](../DEPLOY.md). Everything here was dry-run
verified locally (full register → upload → view flow and web SSR).

**Order matters:** backend first (you need its URL for the web app), then web,
then connect them with CORS.

---

## 0. Prerequisites (one-time)

- [ ] `main` is the repo's **default branch** (Settings → General → Default branch).
- [ ] GitHub accounts connected to **Render** and **Vercel**.
- [ ] Repo is pushed and green in CI.

---

## 1. Backend → Render (Blueprint)

1. [ ] Render → **New → Blueprint** → pick this repo / `main`. It reads
       `render.yaml` and proposes a free **PostGIS DB** + a Dockerized
       **`rumio-api`** web service.
2. [ ] Click **Apply**. First deploy runs `migrate` + `collectstatic`, then
       gunicorn (2 workers, set for the 512 MB free tier).
3. [ ] Wait for **Live**. These env vars are set automatically by the blueprint:
       `DATABASE_URL`, `DJANGO_SECRET_KEY` (generated), `DJANGO_DEBUG=False`,
       `DJANGO_ALLOWED_HOSTS=.onrender.com`, `WEB_CONCURRENCY=2`.
4. [ ] **Smoke test** (replace with your URL):
   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" https://rumio-api.onrender.com/api/health/   # 200
   open https://rumio-api.onrender.com/api/docs/                                          # Swagger
   ```
5. [ ] Copy the API URL → you need it in step 2.

> First request after idle is slow (free-tier cold start) — that's expected.

6. [ ] **(Optional) Seed demo content** so the live app isn't empty. In Render →
       `rumio-api` → **Shell**:
   ```bash
   python manage.py seed_demo
   ```
   This adds a demo user with six public routes (real metrics + thumbnails),
   some likes/comments/follows, and two challenges. It's idempotent; use
   `--fresh` to reset the demo data.

---

## 2. Web → Vercel

1. [ ] Vercel → **Add New → Project** → import this repo.
2. [ ] **Root Directory = `rumio-web`** (critical).
3. [ ] Environment variables:
   - [ ] `NEXT_PUBLIC_API_URL` = your Render API URL (e.g. `https://rumio-api.onrender.com`)
   - [ ] `NEXT_PUBLIC_SITE_URL` = your Vercel URL (for absolute OG image URLs)
4. [ ] **Deploy.** Note the URL, e.g. `https://rumio-web-xxxx.vercel.app`.

> `NEXT_PUBLIC_*` are baked in at **build time** — after changing them, redeploy.
> The CSP `connect-src` is derived from `NEXT_PUBLIC_API_URL`, so it must be set
> correctly or the browser will block API calls.

---

## 3. Connect them (CORS) — Render

1. [ ] Render → `rumio-api` → **Environment**, add (then save = redeploy):
   - [ ] `CORS_ALLOWED_ORIGINS` = `https://<your-vercel-domain>.vercel.app`
   - [ ] `CSRF_TRUSTED_ORIGINS` = `https://<your-vercel-domain>.vercel.app`

---

## 4. Post-deploy smoke test (the real thing)

On the live Vercel URL:

- [ ] Home + Explore load.
- [ ] **Register** an account, then log in.
- [ ] **Upload** a `.gpx` → route page shows map, elevation profile, weather,
      and an auto-generated thumbnail.
- [ ] **Like** and **comment** on the route.
- [ ] Open the route URL in a private window → SSR renders title + `og:image`.

---

## 5. Optional hardening (when ready)

- [ ] **Persist uploads:** create a Cloudflare R2 bucket, set `USE_R2=True` +
      `R2_*` on Render. **Bucket must be publicly readable** (storage uses
      unsigned URLs) — see DEPLOY.md.
- [ ] **Shared rate limits:** add a `REDIS_URL` on Render (otherwise each worker
      throttles independently).
- [ ] **Custom domains** on Vercel and Render (update `DJANGO_ALLOWED_HOSTS`,
      `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`, `NEXT_PUBLIC_SITE_URL`).
- [ ] **Branding:** replace placeholder assets — see [`BRANDING.md`](./BRANDING.md).
- [ ] **Legal:** publish [`legal/`](./legal/) and link from the footer/app.

---

## Rollback

- **Render:** Deploys tab → pick a previous successful deploy → **Redeploy**.
- **Vercel:** Deployments → previous → **Promote to Production**.

## Common gotchas

| Symptom | Likely cause |
|---|---|
| Browser network calls blocked by CSP | `NEXT_PUBLIC_API_URL` wrong at build time → redeploy web |
| CORS errors in console | `CORS_ALLOWED_ORIGINS` missing/mismatched on Render |
| 400 Bad Request on API | host not in `DJANGO_ALLOWED_HOSTS` (custom domain not added) |
| Uploaded images vanish after redeploy | no R2 — free disk is ephemeral |
| Backend OOM / restarts | lower `WEB_CONCURRENCY` (already 2; try 1) |
