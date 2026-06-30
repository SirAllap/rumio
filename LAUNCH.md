# Launch runbook (go-live)

How to take Rumio from "test data + nobody is an admin" to "real launch" **using
only the Render dashboard** — the free tier has no shell, so every one-time op is
driven by an environment variable read at boot (`rumio-api/start.sh`). For first
deploy/setup see [DEPLOY.md](./DEPLOY.md); this file is just the launch switches.

> Render dashboard env-vars **override** `render.yaml`. Set them on the service,
> then **Manual Deploy → Deploy latest commit** for each change to take effect.

## The switches

| Env var | What it does | Idempotent? | Notes |
|---|---|---|---|
| `BOOTSTRAP_ADMIN_USERNAME` | Promotes that existing account to **staff + superuser + moderator** on boot. | ✅ | Safe to leave set. Use `BOOTSTRAP_ADMIN_EMAIL` to match by email; `BOOTSTRAP_ADMIN_PASSWORD` only if the account doesn't exist yet. |
| `BACKFILL_PROMO=true` | Grants the **6-month Premium** promo to existing users (new signups already get it at registration). | ✅ | Skips anyone who already has it. Safe to leave set. |
| `PRUNE_TEST_ROUTES=true` | Deletes every route **not** owned by the `openstreetmap` account (test/demo data). | ⚠️ destructive | **Set back to `false` after one deploy** — otherwise it deletes real users' routes on every boot. |
| `SEED_DEMO=false` | Stops synthetic demo content being (re)seeded each deploy. | — | Should be `false` for a real launch. |
| `IMPORT_OSM_REGION=spain` / `IMPORT_OSM_LIMIT=250` | Imports real OpenStreetMap routes across Spain on boot (background, ODbL-attributed). | ✅ | No-op once `IMPORT_OSM_LIMIT` routes exist. Per-community presets (`galicia`, `valencia`, …) also exist — see `core/osm.py`. |

## Recommended sequence

**Deploy A — clean + seed + admin + promo** (set all of these, then deploy):

```
BOOTSTRAP_ADMIN_USERNAME = <your username>
BACKFILL_PROMO           = true
PRUNE_TEST_ROUTES        = true     # ⚠ one-time only
SEED_DEMO                = false
IMPORT_OSM               = true
IMPORT_OSM_REGION        = spain
IMPORT_OSM_LIMIT         = 250
```

After this deploy finishes:
- You are a superuser+moderator → the **Moderation** link appears in the web app.
- Existing accounts have the 6-month promo; test routes are gone; Spain routes import in the background.

**Deploy B — disarm the destructive switch:**

```
PRUNE_TEST_ROUTES = false
```

Then Manual Deploy again. (Leaving `BOOTSTRAP_ADMIN_USERNAME` and `BACKFILL_PROMO` set is fine — they're idempotent.)

## Verify

- Web: log in as your account → a **Moderation** entry shows in the nav; `/moderation` lists reports.
- App/web: your profile shows Premium active (no purchase).
- Explore shows OSM routes across Spain and none of the old test routes.

## Moderation (day-to-day)

- Grant others moderator rights (once you have a shell, or via the bootstrap var): `python manage.py set_moderator <username>`.
- Moderators can hide/restore reported routes & comments and dismiss reports at `/moderation`. **Purge** (permanent delete) and **user suspension** are superuser-only. Every action is recorded in the `ModerationAction` audit log. Takedowns are soft/reversible by design; see the moderation app under `rumio-api/apps/moderation/`.
