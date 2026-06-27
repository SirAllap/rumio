# Branding & assets checklist

Rumio currently ships with **placeholder / template assets** (the Next.js default
favicon and the Expo starter images). This document lists exactly what to replace
before a public launch or app-store submission, with file paths and required
sizes. Theme color is already set to Rumio green `#15803d`.

> You only need the source logo in a few master sizes; the rest can be exported
> from it. A simple, high-contrast mark works best at small icon sizes.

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
