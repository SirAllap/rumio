# Mobile release & OTA updates

How to ship the Rumio mobile app to the stores and push over-the-air (OTA)
fixes. The `mobile-apk.yml` workflow only builds a sideloadable debug-signed
APK for previewing — store builds use EAS.

## One-time setup (needs your accounts)

1. **Apple Developer Program** ($99/yr) + an **App Store Connect API key**.
2. **Google Play Console** ($25 one-time) + a **service-account JSON** with the
   "Release manager" role, saved as `rumio-mobile/play-service-account.json`
   (git-ignored — never commit it).
3. Run `eas login` then `eas init` to attach an EAS project id (this writes
   `extra.eas.projectId` into `app.json`).

## EAS Update (OTA hotfixes)

`app.json` declares `runtimeVersion: { policy: "appVersion" }` and `eas.json`
gives the `preview` and `production` build profiles a matching `channel`.

1. `eas update:configure` — wires `expo-updates` and the `updates.url`.
2. Publish a build per channel (`eas build --profile production`).
3. Ship a JS-only fix without a store review:
   `eas update --channel production --message "Fix X"`.

Native changes (new permissions, SDK bumps) still require a full store build —
OTA only carries JS/asset changes compatible with the installed runtime
version.

## Store submission

Fill the placeholders in `eas.json` → `submit.production.ios`:

- `appleId` — your Apple ID email.
- `ascAppId` — the App Store Connect app's numeric id.
- `appleTeamId` — your Apple Developer team id.

Then:

```bash
eas build --profile production --platform all
eas submit --profile production --platform ios
eas submit --profile production --platform android
```

Android starts on the `internal` track (see `eas.json`); promote to
production in the Play Console once tested.

## Store listing checklist

- App name, subtitle, `description` (already set in `app.json`), keywords.
- Screenshots per required device size.
- Privacy Policy URL: `https://rumio-blush.vercel.app/privacy` (also in
  `app.json` → `extra.privacyUrl`).
- **Apple Privacy Nutrition** + **Google Data Safety** forms — declare: precise
  location, email, photos. See `docs/LAUNCH_CHECKLIST.md`.
