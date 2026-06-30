# Launch checklist

Things that **can't be code** — accounts, secrets, and legal/business values you
need to fill in before launching Rumio to the public and the app stores. Code
changes land in their own PRs; this file tracks the setup that only you can do.

## 1. Legal values (fill the placeholders)

Edit `rumio-web/src/lib/legal.ts` — it's the single source of truth for the
`/privacy` and `/terms` pages and the footer. Replace every value marked
`TODO(launch)`:

- [ ] `legalEntityName` — the registered entity that operates Rumio.
- [ ] `registeredAddress` — its registered business address.
- [ ] `privacyEmail` — monitored mailbox for privacy / data requests.
- [ ] `supportEmail` — general support contact.
- [ ] `abuseEmail` — **monitored** abuse/report contact (app stores require a
      working one for user-generated content).
- [ ] `liabilityCap` — limitation-of-liability cap wording.
- [ ] `governingLaw` / `courts` — jurisdiction for the terms.
- [ ] `effectiveDate` — update when you change the policy/terms text.

Infra-derived values (hosting, storage, map tiles, retention, min age) are
already filled in for the current deployment — review them if your infra
changes. Have a lawyer review the final text. `docs/legal/*.md` are the
reference templates the live pages are based on.

## 2. Email provider

Verification, password reset and (later) HTML emails silently break if the
console backend is live in production.

- [ ] Pick a provider (Resend / SES / SendGrid).
- [ ] Set `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`,
      `DEFAULT_FROM_EMAIL` on Render.

## 3. Error monitoring

- [ ] Create a Sentry project → set `SENTRY_DSN` on Render (no-op if unset).

## 4. Maps

- [ ] Fix the still-open blank-maps issue: valid Google Maps key with the
      correct Android SHA-1 / iOS bundle restrictions, verified in a **release**
      build (debug ≠ release signing). iOS may need its own key.

## 5. Google OAuth (optional but recommended)

- [ ] Create iOS / Android / web OAuth client IDs → set `EXPO_PUBLIC_GOOGLE_*`
      (the Google sign-in button stays hidden until these are set).

## 6. Store accounts & credentials

- [ ] Apple Developer Program ($99/yr) + App Store Connect API key.
- [ ] Google Play Console ($25 one-time) + a service-account JSON.
- [ ] Fill the **Apple Privacy Nutrition** label and **Google Data Safety** form
      (data collected: precise location, email, photos).

## 7. Deployment config

- [ ] Set `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` on Render (they're
      `sync: false` in `render.yaml`; unset → 403s).
- [ ] Confirm `NEXT_PUBLIC_SITE_URL` and the mobile `EXPO_PUBLIC_*` envs point at
      the production hosts.
