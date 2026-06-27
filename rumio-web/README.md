# Rumio web

The Rumio web app — Next.js 14 (App Router) + TypeScript + Tailwind, consuming
the [Rumio API](../rumio-api). Route detail pages are server-rendered for SEO and
social sharing; maps and charts render on the client.

## Stack

- Next.js 14 (App Router) + TypeScript + Tailwind CSS
- `react-leaflet` for maps (route view, explore, drawing) — loaded client-side
- `recharts` for the elevation profile
- JWT auth against the Rumio API with silent access-token refresh
- PWA: web manifest + service worker; security headers / CSP via `next.config`
- Vitest for unit tests

## Run it

1. Point the app at an API — copy `.env.example` to `.env.local` and set
   `NEXT_PUBLIC_API_URL` (defaults to `http://localhost:8000`). Optionally set
   `NEXT_PUBLIC_SITE_URL` so Open Graph / Twitter image URLs resolve to absolute
   URLs in production.
2. Install and start the dev server:
   ```bash
   npm install
   npm run dev
   ```
3. Open <http://localhost:3000>.

## Scripts

```bash
npm run dev      # dev server
npm run build    # production build
npm start        # serve the production build
npx tsc --noEmit # typecheck
npm test         # Vitest unit tests
```

## Pages

- **Home** — featured/recent routes.
- **Explore** (`/explore`) — map + filters and spatial (bbox) search.
- **Route detail** (`/routes/[id]`) — SSR; map, elevation profile, weather,
  likes/save, comments, photos.
- **New route** (`/routes/new`) — upload a GPX or draw the route on the map.
- **Edit route** (`/routes/[id]/edit`) — owner-only.
- **Heatmap** (`/heatmap`) — popular-area density layer.
- **Profile** (`/profile/[username]`) — a user's routes, followers/following.
- **Saved** (`/saved`), **Challenges** (`/challenges`), **Settings**
  (`/settings`), **Login** / **Register**.

## Deploy

Deployed on Vercel with **Root Directory** set to `rumio-web` and
`NEXT_PUBLIC_API_URL` pointing at the hosted API. See [`../DEPLOY.md`](../DEPLOY.md).
