# Deep links — password reset & email verification open the app

The mobile app can open the **Reset password** and **Verify email** screens
directly from the links in Rumio's auth emails, using the industry-standard,
domain-verified mechanism: **Universal Links** on iOS and **App Links** on
Android. No backend change is needed — the emails already point at the web URLs
(`{FRONTEND_URL}/reset-password?uid=…&token=…` and `/verify-email?…`, built in
`rumio-api/apps/users/emails.py`). Once the association below is verified, those
same links open the app when it's installed, and fall back to the web page
otherwise.

## How it's wired

| Piece | Where |
| --- | --- |
| iOS association file | `rumio-web/public/.well-known/apple-app-site-association` (served as JSON via `rumio-web/next.config.mjs`) |
| Android association file | `rumio-web/public/.well-known/assetlinks.json` |
| iOS app declaration | `ios.associatedDomains` in `rumio-mobile/app.json` |
| Android app declaration | `android.intentFilters` (`autoVerify`) in `rumio-mobile/app.json` |
| Screens that handle the link | `rumio-mobile/src/app/reset-password.tsx`, `verify-email.tsx` (read `uid`/`token`; Expo Router maps the URL path to the route) |

The web host is `rumio-blush.vercel.app`. If you deploy the web app on a
different domain, update **all four** of: the two `app.json` references and make
sure the `.well-known` files are served from that domain's root over HTTPS.

## Activation — two values you must fill in

The association files ship with placeholders. Until they're replaced (and the app
rebuilt + web redeployed), the email links simply open the web page — a safe,
graceful fallback, nothing breaks.

1. **Apple Team ID** → in `apple-app-site-association`, replace `APPLE_TEAM_ID` in
   `"APPLE_TEAM_ID.com.rumio.mobile"`.
   Find it: [Apple Developer](https://developer.apple.com/account) → Membership →
   *Team ID* (10 characters).

2. **Android app-signing SHA-256** → in `assetlinks.json`, replace
   `ANDROID_APP_SIGNING_SHA256` with your release signing certificate's SHA-256
   fingerprint (colon-separated hex).
   Find it:
   - EAS-managed credentials: `eas credentials` → Android → *Keystore* → SHA-256, or
   - Google Play App Signing: Play Console → your app → *Setup → App integrity →
     App signing* → SHA-256 certificate fingerprint.
   You can list more than one fingerprint (e.g. an upload key plus the Play
   app-signing key) — add each as an entry in `sha256_cert_fingerprints`.

After editing:

- **Redeploy the web app** so the updated `.well-known` files are live.
- **Rebuild the mobile app** with EAS (`eas build`) — `associatedDomains` /
  `intentFilters` are native config and only take effect in a fresh build, not in
  Expo Go.

## Verify it works

```bash
# Both files must be reachable over HTTPS at the domain root:
curl -i https://rumio-blush.vercel.app/.well-known/apple-app-site-association   # 200, Content-Type: application/json
curl -i https://rumio-blush.vercel.app/.well-known/assetlinks.json              # 200
```

- iOS: Apple's [AASA validator](https://app-site-association.cdn-apple.com/a/v1/rumio-blush.vercel.app),
  then on a device tap an email link → the app opens the right screen.
- Android: `adb shell pm get-app-links com.rumio.mobile` should show the domain
  as `verified`. Tapping an email link opens the app.

If the app isn't installed (or association isn't yet verified), the link opens
the existing web reset/verify page — which performs the same action.
