# Privacy Policy

> **Template — review before publishing.** This is a starting point, not legal
> advice. Replace every `{{PLACEHOLDER}}` and have a lawyer review it. If you
> have users in the EU/EEA or UK (GDPR), California (CCPA/CPRA), or other
> regulated regions, you have specific obligations this template only outlines.
> Items in _italics_ are notes to you and should be deleted.

**Effective date:** {{EFFECTIVE_DATE}}
**Controller:** {{LEGAL_ENTITY_NAME}}, {{REGISTERED_ADDRESS}}
**Contact / data requests:** {{PRIVACY_EMAIL}}

This policy explains what personal data Rumio collects, why, and your rights.

## 1. Data we collect

**You provide:**
- **Account data:** username, email address, password (stored only as a hash),
  and optional display name and avatar.
- **User Content:** routes, GPS tracks, photos, comments, and which routes you
  like, save or follow.

**Location data (sensitive):**
- GPS tracks you record or upload contain **precise location data**. Tracks you
  mark as public are visible to other users. This is core to the service and is
  processed on the basis of your action of recording/uploading and choosing
  visibility.

**Collected automatically:**
- **Technical data:** IP address and basic request logs, used for security,
  rate limiting and debugging. _Describe any analytics here, or state you use
  none — see §6._
- **Authentication tokens:** stored on your device (in the browser and, on
  mobile, in the OS secure store) to keep you signed in.

## 2. How we use your data

- To provide and operate the service (accounts, routes, social features).
- To compute route metrics (distance, elevation, difficulty) and generate
  thumbnails.
- To show current weather at a route's start point (coordinates are sent to
  Open-Meteo; see §4).
- To secure the service, prevent abuse and enforce rate limits.
- To communicate with you about your account or service changes.

## 3. Legal bases (GDPR)

_If you serve EU/EEA/UK users:_ we rely on **contract** (to provide the service
you sign up for), **legitimate interests** (security, abuse prevention) and, where
required, **consent** (e.g. optional analytics). You can withdraw consent at any
time.

## 4. Sharing and third parties

We do not sell your personal data. We share data with service providers that
help us run Rumio, only as needed:

- **Hosting / database:** {{HOSTING_PROVIDERS}}
- **File/object storage:** {{STORAGE_PROVIDER}} (route photos, GPX, thumbnails)
- **Map tiles:** {{MAP_TILE_PROVIDER}} (your map view requests reach this provider)
- **Weather:** Open-Meteo (route start coordinates are sent to fetch current
  weather)
- _Add analytics/error-monitoring providers here if you use any._

Public content (public routes, your username, comments) is visible to other
users and may be indexed by search engines.

## 5. International transfers

_If applicable:_ your data may be processed in countries outside your own. Where
required, we use appropriate safeguards such as Standard Contractual Clauses.

## 6. Analytics and cookies

Rumio uses a token stored locally to keep you signed in and a preference for
light/dark theme. {{ANALYTICS_STATEMENT — e.g. "We do not use third-party
advertising or analytics cookies." or describe your privacy-friendly analytics}}.

## 7. Data retention

- Account and User Content are kept until you delete them or close your account.
- Backups containing deleted data are retained for up to {{BACKUP_RETENTION}}.
- Security/request logs are retained for up to {{LOG_RETENTION}}.

## 8. Your rights

Depending on where you live, you may have the right to access, correct, delete,
export (portability), restrict or object to processing of your personal data,
and to withdraw consent. To exercise these rights contact {{PRIVACY_EMAIL}}. You
also have the right to lodge a complaint with your local data protection
authority.

You can delete your account at any time {{ACCOUNT_DELETION_METHOD}}, which removes
your account data and User Content (subject to backup retention above).

## 9. Children

Rumio is not directed to children under {{MINIMUM_AGE}}. We do not knowingly
collect data from them. If you believe a child has provided us data, contact
{{PRIVACY_EMAIL}} and we will delete it.

## 10. Security

We protect data with measures including password hashing, encrypted transport
(HTTPS), JWT tokens with rotation and logout revocation, secure token storage on
mobile, and API rate limiting. No system is perfectly secure, but we work to
protect your data.

## 11. Changes to this policy

We may update this policy. We will post the new version with an updated effective
date and, for material changes, provide additional notice.

## 12. Contact

Privacy questions or data requests: {{PRIVACY_EMAIL}}.
