# Authentication Method Research

_Last updated: 2026-06-29_

This document audits Rumio's current authentication implementation across the
backend, web, and mobile clients, evaluates the realistic method options, and
recommends a phased roadmap. It is meant to be a decision aid — every
recommendation lists the trade-off and the rough cost.

---

## 1. Current state (as built)

Rumio uses **stateless JWT authentication** via
[`djangorestframework-simplejwt`](https://github.com/jazzband/djangorestframework-simplejwt),
with the access token sent as a `Bearer` header on every authenticated request.

### Backend (`rumio-api`)

| Concern | Implementation | Location |
|---|---|---|
| Auth scheme | `JWTAuthentication` (SimpleJWT) | `rumio/settings.py` → `REST_FRAMEWORK.DEFAULT_AUTHENTICATION_CLASSES` |
| Default permission | `IsAuthenticatedOrReadOnly` | `rumio/settings.py` |
| User model | Custom `users.User` (extends `AbstractUser`, unique email) | `apps/users/models.py` |
| Login / refresh | `TokenObtainPairView` / `TokenRefreshView` | `apps/users/auth_urls.py` |
| Register | `RegisterView` (`AllowAny`) | `apps/users/views.py` |
| Logout | Blacklists the refresh token | `apps/users/views.py` → `LogoutView` |
| Change password | `ChangePasswordView` (verifies old password) | `apps/users/views.py` |
| Access token lifetime | **60 minutes** | `rumio/settings.py` → `SIMPLE_JWT` |
| Refresh token lifetime | **7 days** | `rumio/settings.py` → `SIMPLE_JWT` |
| Refresh rotation | `ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True` | `rumio/settings.py` |
| Brute-force protection | Per-IP login throttle, default `10/min` | `apps/users/throttles.py`, `auth_urls.py` |
| Password rules | Django's 4 default validators (min length 8, common-password, numeric, similarity) | `rumio/settings.py` → `AUTH_PASSWORD_VALIDATORS` |

**Auth endpoints** (`/api/auth/`): `register/`, `login/`, `refresh/`,
`logout/`, `me/`, `password/`.

### Web (`rumio-web`, Next.js)

- Tokens persisted in **`localStorage`** (`rumio_access`, `rumio_refresh`) —
  `src/lib/api.ts` → `tokenStore`.
- `apiFetch` attaches the `Bearer` access token, and on a `401` performs a
  **single shared in-flight refresh** (so concurrent 401s don't each rotate the
  refresh token and log the user out). Good detail — this is a real correctness
  win given rotation is on.
- Auth state lives in a React context (`src/lib/auth.tsx`).

### Mobile (`rumio-mobile`, Expo / React Native)

- Tokens stored in **`expo-secure-store`** (device Keychain/Keystore, encrypted)
  — `src/lib/api.ts`. An in-memory cache keeps request building synchronous.
- Same context-based auth shape as web (`src/lib/auth.tsx`).

### What is **not** present today

- ❌ No social / OAuth login (Google, Apple).
- ❌ No "forgot password" / password-reset flow.
- ❌ No email verification on registration.
- ❌ No two-factor authentication (2FA / MFA).
- ❌ No account-level lockout (throttle is per-IP only).
- ❌ No configured email backend (`EMAIL_BACKEND`, `send_mail`).

---

## 2. Assessment of the current approach

### Strengths

- **Right primitive for a multi-client app.** A stateless bearer token serves
  the SSR web app, the Expo app, and any future third-party/API use from one
  mechanism. No server-side session store to operate.
- **Refresh rotation + blacklist-on-logout** is the correct hardening for JWT
  and is wired up properly, including the `token_blacklist` app and the
  rotation/blacklist settings.
- **Mobile token storage is already best-practice** (encrypted SecureStore, not
  AsyncStorage).
- **Brute-force throttle on login** exists and is environment-tunable.
- The shared in-flight refresh on the web client avoids a subtle rotation race.

### Risks / gaps (ranked)

1. **Web stores the refresh token in `localStorage` (XSS exfiltration).**
   This is the single most material risk. Any XSS on the web app can read both
   tokens from `localStorage` and exfiltrate them; the 7-day refresh token then
   grants persistent account takeover. `httpOnly` cookies are immune to JS
   reads. (Mobile is fine — SecureStore is not JS-readable.)

2. **No password-reset flow.** A user who forgets their password is locked out
   permanently. This is a launch blocker for a consumer product, not a
   nice-to-have.

3. **No email verification.** Registration trusts the supplied email. That
   enables typo'd/throwaway accounts and means the eventual password-reset flow
   would deliver to an unverified address. Verify-on-signup should land
   *with or before* password reset.

4. **No social login.** For a consumer mobile app this measurably depresses
   signup conversion, and **Apple's App Store Guideline 4.8 requires "Sign in
   with Apple" if you offer any other third-party social login** — so the
   sequencing matters (see §3.2).

5. **Account-lockout gap.** The login throttle is keyed on IP only. A
   distributed/low-and-slow attack against one account, or many attackers behind
   one NAT'd IP, are both mishandled (false negatives and false positives). A
   per-account attempt counter complements the per-IP throttle.

6. **Access-token lifetime is long (60 min).** Because the tokens are stateless,
   a leaked *access* token is valid until expiry and cannot be revoked (only the
   refresh token is blacklistable). 60 minutes is a large exposure window;
   15 minutes is the common balance.

7. **No 2FA.** Acceptable to defer for a v1 consumer app, but worth noting for
   the roadmap.

---

## 3. Options considered

### 3.1 Token transport & storage (web)

| Option | XSS safety | CSRF exposure | Complexity | Notes |
|---|---|---|---|---|
| **A. Status quo** — both tokens in `localStorage` | ❌ readable by JS | none | lowest | Current. Simplest, least safe. |
| **B. Refresh in `httpOnly` cookie, access in memory** | ✅ refresh safe; access dies on reload (re-fetched via cookie refresh) | needs CSRF defense on `/refresh` | medium | Best balance. Access token never persisted; refresh not JS-readable. |
| **C. Both tokens in `httpOnly` cookies; server reads cookie** | ✅ | needs CSRF on all unsafe methods | medium-high | Strongest, but diverges from the bearer-header model the mobile app uses; cookie auth + CORS across origins is fiddly. |
| **D. BFF — Next.js route handlers proxy the API, hold tokens server-side** | ✅ strongest | handled at BFF | high | Cleanest security story; largest rewrite; changes the web app's data-fetch architecture. |

**Recommendation: Option B for web.** Keep the bearer-header model the API and
mobile already use, but move the *refresh* token into an `httpOnly`,
`Secure`, `SameSite=Lax` cookie set by the login/refresh endpoints, and hold the
*access* token in memory (React state/module variable) only. This removes the
persistent-takeover XSS vector while leaving mobile (SecureStore) and the API's
bearer model untouched. SimpleJWT ships
[`TokenObtainPairView`/`TokenRefreshView` cookie variants via `dj-rest-auth`](https://dj-rest-auth.readthedocs.io/)
or this can be done with a thin subclass that reads/writes the cookie.

> Mobile needs no change here — SecureStore is already the right answer.

### 3.2 Social / OAuth login

The standard Django path is
[`django-allauth`](https://docs.allauth.org/) (optionally with its
`headless`/`dj-rest-auth` integration for a token-returning API). The clients
obtain a provider token via native SDKs (Google Sign-In, Apple's
`expo-apple-authentication`, `@react-native-google-signin/google-signin`) and
POST it to the backend, which verifies it and returns Rumio JWTs — so the rest
of the app is unchanged.

**Sequencing constraint (important):** if Rumio ships **Google** sign-in on iOS,
the App Store requires **Sign in with Apple** alongside it (Guideline 4.8).
Plan to ship Google + Apple together, or Apple-first, on the mobile app.

Recommended provider order: **Google** (largest reach) → **Apple** (required by
the above on iOS) → others later if demand appears.

### 3.3 Password reset & email verification

Both need a transactional email channel. Options:

- **Django built-ins** (`PasswordResetView` token generator) exposed through a
  small DRF endpoint, or `dj-rest-auth`'s ready-made
  `password/reset/` + `password/reset/confirm/` endpoints.
- **Email delivery:** an SMTP/API provider (Resend, Postmark, SES, Mailgun).
  Set `EMAIL_BACKEND` + provider creds via env, mirroring how R2/Redis are
  already configured. Use the console backend in dev.

Tokenized, single-use, time-limited links; deliver only to verified addresses.

### 3.4 Other hardening (low effort, high value)

- Drop **access-token lifetime to 15 min** (refresh rotation already gives a
  smooth UX; the web in-flight-refresh logic and mobile refresh both handle it).
- Add a **per-account login attempt counter** (e.g.
  `django-axes`, or a small cache-based counter keyed on username) to complement
  the per-IP throttle.
- Consider **`django-axes`** to cover both IP- and account-based lockout in one
  dependency.

### 3.5 Explicitly deferred

- **2FA/MFA** (TOTP via `django-otp`/allauth MFA) — revisit after social login.
- **Session/opaque-token auth** instead of JWT — not worth the migration; the
  stateless model fits the three-client topology. The right JWT hardening
  (short access TTL + rotating refresh + blacklist, already mostly in place)
  closes most of the gap with sessions.

---

## 4. Recommended roadmap

Ordered by value-to-effort. Each phase is independently shippable.

### Phase 1 — Launch-blocking account recovery _(highest priority)_ — ✅ backend implemented
- Configure an email backend (env-driven, console in dev). ✅
- **Password reset** (request + confirm endpoints, tokenized email). ✅
- **Email verification** on registration. ✅
- _Why first:_ without reset, every forgotten password is a lost user; both need
  the same email channel, so build them together.

> **Status:** Phase 1 is fully implemented end-to-end. Backend endpoints are
> listed under "Phase 1 — implemented" below. Web UI: forgot-password,
> reset-password, and verify-email pages, plus a "verify your email" banner on
> Settings. Mobile UI: a forgot-password screen, a "Forgot your password?" link
> on login, and a verify-email resend banner on Settings (the emailed
> reset/verify links open in the web app via `FRONTEND_URL`).

#### Phase 1 — implemented (backend)
New `/api/auth/` endpoints:

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `password/reset/` | POST | none | Email a reset link. Always 204 (no account enumeration); throttled per-IP. |
| `password/reset/confirm/` | POST | none | Set a new password from `uid` + `token` (+ runs Django password validators). |
| `verify-email/` | POST | none | Confirm an address from `uid` + `token`. |
| `verify-email/resend/` | POST | required | Re-send the verification email to the logged-in user. |

Other changes: `User.email_verified` field (migration `users.0002`), a
verification email sent on registration, `email_verified` exposed (read-only) on
the user serializer, and email/`FRONTEND_URL` settings driven by env (console
backend in dev, SMTP when `EMAIL_HOST` is set). Reset tokens use Django's
`default_token_generator`; verification uses a dedicated generator that folds in
`email`/`email_verified` so a link dies once the address is confirmed.

### Phase 2 — Web token-storage hardening — ✅ implemented
- Move the **refresh token to an `httpOnly` cookie**; keep the access token in
  memory only. ✅
- Drop **access-token lifetime to 15 min** (env-driven). ✅
- _Why:_ closes the most material XSS → account-takeover vector.

> **Design note — why a BFF, not a cookie set by the API.** Production is
> *cross-site*: the web app is on `*.vercel.app` and the API on
> `*.onrender.com` (different registrable domains). A `SameSite=Lax` cookie set
> by the API would never be sent from the web origin, and `SameSite=None` would
> require full CSRF-token machinery. So instead of Option B-as-written, Phase 2
> uses a **BFF-lite**: Next.js route handlers under `/api/auth/session/*`,
> served from the web app's *own* origin, hold the refresh token in a
> first-party `httpOnly` cookie and proxy `login`/`refresh`/`logout` to the API
> server-side. This sidesteps `SameSite` entirely (the cookie is first-party),
> needs **zero backend changes**, and leaves the mobile app (bearer tokens in
> SecureStore) completely untouched.

#### Phase 2 — implemented
- **Web BFF** (`rumio-web/src/app/api/auth/session/`): `login` exchanges
  credentials and sets the `httpOnly`, `Secure` (prod), `SameSite=Lax`,
  path-scoped (`/api/auth/session`) refresh cookie, returning only the access
  token; `refresh` mints a new access token from the cookie (rotating the
  cookie); `logout` blacklists the chain server-side and clears the cookie.
  CSRF defense: `SameSite=Lax` + an explicit same-origin check in each handler.
- **Web client** (`lib/api.ts`): the access token is held in memory only; the
  refresh token is no longer in `localStorage`. A non-sensitive `rumio_session`
  flag records that a session cookie likely exists so a silent refresh is only
  attempted for logged-in users; legacy `localStorage` tokens are cleared on
  logout. The single-in-flight-refresh guard is preserved.
- **Backend**: `ACCESS_TOKEN_LIFETIME` is now env-driven
  (`ACCESS_TOKEN_LIFETIME_MINUTES`, default **15**).
- _One-time effect:_ on deploy, existing web sessions (tokens in `localStorage`)
  are logged out and must log in once; mobile sessions are unaffected.

### Phase 3 — Social login — ◐ backend + web wiring implemented
- Verify provider ID token server-side → issue Rumio JWTs. ✅
- Web "Continue with Google" button (feature-flagged). ✅
- Native SDKs on mobile; client `socialLogin` helper in place, native buttons
  pending. ◐
- Ship Google + Apple **together** on iOS to satisfy Guideline 4.8. ⏳
- _Why:_ conversion lift; unlocks frictionless mobile onboarding.

> **Implementation note.** Rather than pulling in `django-allauth`, this follows
> the codebase's hand-rolled-JWT style: a single endpoint verifies the token and
> issues Rumio JWTs. ID tokens are verified against each provider's JWKS with
> PyJWT (signature + issuer + audience + expiry + `email_verified`), so there's
> no `client_secret` to hold and the same endpoint serves web and mobile.

#### Phase 3 — implemented
- **Backend** `POST /api/auth/social/` (`{provider, id_token}` →
  `{access, refresh}`): `core/social.py` verifies the token; a `SocialAccount`
  model links a provider `sub` to a user. Resolution order: existing link →
  existing account with the same provider-verified email (which also marks it
  verified) → new account (unusable password, `email_verified=True`). Disabled
  per-provider until `GOOGLE_CLIENT_IDS` / `APPLE_CLIENT_IDS` is set. Tested
  with verification mocked.
- **Web**: a `GoogleSignInButton` (Google Identity Services) on the login page,
  rendered only when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set; the CSP opens to
  Google only in that case. Sign-in goes through a BFF route
  (`/api/auth/session/social`) so the refresh token lands in the httpOnly cookie
  like password login.
- **Mobile**: `api.socialLogin(provider, idToken)` + an `AuthProvider`
  `socialLogin` method are in place; the **native** Google/Apple buttons are the
  remaining work (they need a dev build + native SDK config, not Expo Go).

#### To turn it on
1. Create OAuth credentials: a **Google** web client ID (+ iOS/Android client IDs
   for mobile) and an **Apple** Service ID. On iOS, ship Apple alongside Google
   (App Store Guideline 4.8).
2. Backend: set `GOOGLE_CLIENT_IDS` (and `APPLE_CLIENT_IDS`) to those client IDs
   (comma-separated; they're the token audiences).
3. Web: set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` to the web client ID and redeploy.
4. Mobile: add `expo-apple-authentication` / a Google sign-in SDK, obtain the ID
   token, and call `socialLogin`. Verify each flow end-to-end (can't be tested
   without real credentials).

### Phase 4 — Lockout & monitoring — ✅ implemented
- **Per-account login throttle** (`UsernameRateThrottle`, scope `login_user`,
  default `20/min`) keyed on the submitted username, alongside the existing
  per-IP throttle — caps how fast one account can be attacked from many IPs,
  while staying generous enough not to be a lock-out-the-victim DoS. ✅
- **Auth-event logging** to the `rumio.auth` logger: a warning on each failed
  login (username + client IP + reason) and on failed social logins, an info
  line on success — the signal a monitor/alert would key on. ✅
- _Chose a throttle + logging over `django-axes`_ to match the codebase's
  hand-rolled style and avoid a new dependency + auth-backend wiring; `axes` is
  a sensible upgrade later if hard lockout (vs. rate-limit) is wanted.

### Phase 5 — Optional: 2FA
- TOTP-based MFA for users who opt in.

---

## 5. Status & next step

Phases 1, 2 and 4 are fully implemented; Phase 3's backend + web wiring are in
(see the per-phase notes). What remains:

- **Phase 3 finish** — provider credentials + native mobile buttons. The backend
  and web are ready; turning it on is mostly configuration (see "To turn it on").
- **Phase 5 — optional 2FA** (TOTP). Deferred by design for a v1 consumer app.

The shipped work covers launch-blocking account recovery, the most material
token-storage risk, a credential-agnostic social-login core, and brute-force
lockout + monitoring — so the auth foundation is now production-sane and
growth-ready. The only non-optional remaining item (Phase 3 finish) is gated on
provider credentials, not code.

> This document is research/decision input only — it makes **no code changes**.
> Each phase above should be its own implementation PR.
