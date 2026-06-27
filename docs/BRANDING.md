# Branding & assets checklist

Rumio now ships with a **generated brand mark** — a white winding route/trail
line with start and end dots on the Rumio green field (`#15803d`), echoing the
green route polylines used for route thumbnails. All the placeholder Next.js and
Expo starter assets have been replaced.

All icons are produced by [`scripts/gen_brand_assets.py`](../scripts/gen_brand_assets.py)
(Pillow). Re-run it to regenerate every size after tweaking the mark:

```bash
python3 scripts/gen_brand_assets.py
```

> The generated mark is intentionally simple and deterministic (no external
> design tools). Swap in a professionally designed logo later by replacing the
> `draw_mark`/`glyph_only` functions in that script, or the files directly.

## What was generated

**Web** — `favicon.ico` (16/32/48), `src/app/icon.png` (512),
`src/app/apple-icon.png` (180), `public/icons/icon-192|512.png`,
`public/icons/maskable-512.png` (wired into `manifest.ts`), and
`src/app/opengraph-image.png` + `twitter-image.png` (1200×630, with wordmark and
tagline) for link sharing.

**Mobile** — `assets/images/icon.png` (1024, used for iOS + the legacy icon),
the three Android adaptive layers (foreground/background/monochrome),
`favicon.png`, and `splash-icon.png`. `app.json` was updated: iOS icon repointed
off the Expo default, adaptive background set to green, splash background set to
white. Unused Expo starter images (`react-logo*`, `expo-*`, `tutorial-web`,
`logo-glow`, `tabIcons/`, `expo.icon/`) were removed.

---

## Replacing with a professional logo (reference)

If you later commission a real logo, these are the target files and sizes.

## Web (`rumio-web/`)

| Asset | File | Current state | Needed |
|---|---|---|---|
| Favicon | `src/app/favicon.ico` | **Next.js default** (replace) | Rumio favicon, multi-size `.ico` (16/32/48) |
| App icon (PWA) | _add_ `src/app/icon.png` | missing | 512×512 PNG (Next auto-serves it) |
| Apple touch icon | _add_ `src/app/apple-icon.png` | missing | 180×180 PNG |
| Social preview | _add_ `src/app/opengraph-image.png` | missing (per-route `og:image` uses the track thumbnail, but the site root has none) | 1200×630 PNG |
| PWA manifest icons | `src/app/manifest.ts` | only references `/favicon.ico` | add 192×192 and 512×512 (incl. a `maskable` icon) |

**Manifest update** — once the PNG icons exist, extend `manifest.ts`:

```ts
icons: [
  { src: "/favicon.ico", sizes: "any", type: "image/x-icon" },
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
],
```

(Place the PNGs in `rumio-web/public/icons/`.)

## Mobile (`rumio-mobile/`)

All of these are **Expo starter assets** — replace before building for the
stores. Paths are referenced from `app.json`.

| Asset | File | Size |
|---|---|---|
| App icon | `assets/images/icon.png` | 1024×1024 PNG, no transparency |
| Android adaptive — foreground | `assets/images/android-icon-foreground.png` | 1024×1024 (safe zone ~66%) |
| Android adaptive — background | `assets/images/android-icon-background.png` | 1024×1024 (solid color ok) |
| Android adaptive — monochrome | `assets/images/android-icon-monochrome.png` | 1024×1024 (themed icons) |
| Splash icon | `assets/images/splash-icon.png` | ~1024×1024 (shown centered) |
| Web favicon | `assets/images/favicon.png` | 48×48 PNG |

**Unused template images to delete** (Expo starter leftovers — confirm nothing
imports them first):
`assets/images/react-logo.png`, `react-logo@2x.png`, `react-logo@3x.png`,
`expo-logo.png`, `expo-badge.png`, `expo-badge-white.png`, `tutorial-web.png`,
and the `assets/expo.icon/` folder if the iOS icon is switched to a PNG.

## App metadata (stores)

When building with EAS, also prepare:
- **App name & subtitle**, short + full description, keywords.
- **Screenshots** per device class (phone, and tablet if supported).
- **Privacy policy URL** and **support URL** (host the docs in `docs/legal/`).
- **Category** (e.g. Health & Fitness / Navigation) and content rating answers.

## Suggested order

1. Master logo → web `favicon.ico` + `icon.png` (quick win, fixes the default
   favicon and makes the PWA installable).
2. Mobile `icon.png` + adaptive icons + splash (needed for any real build).
3. `opengraph-image.png` for nicer link sharing.
4. Store listing assets when you're ready to submit.
