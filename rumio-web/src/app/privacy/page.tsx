import type { Metadata } from "next";

import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${LEGAL.appName} collects, uses and protects your personal data.`,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <article className="container max-w-3xl space-y-6 py-10 text-foreground/90">
      <header className="space-y-1">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
          Privacy Policy
        </h1>
        <p className="text-sm text-muted-foreground">
          Effective date: {LEGAL.effectiveDate}
        </p>
        <p className="text-sm text-muted-foreground">
          Controller: {LEGAL.legalEntityName}, {LEGAL.registeredAddress}
        </p>
        <p className="text-sm text-muted-foreground">
          Contact / data requests: {LEGAL.privacyEmail}
        </p>
      </header>

      <p>
        This policy explains what personal data {LEGAL.appName} collects, why,
        and your rights.
      </p>

      <Section title="1. Data we collect">
        <p className="font-semibold">You provide:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Account data:</strong> username, email address, password
            (stored only as a hash), and optional display name and avatar.
          </li>
          <li>
            <strong>User Content:</strong> routes, GPS tracks, photos, comments,
            and which routes you like, save or follow.
          </li>
        </ul>
        <p className="mt-3 font-semibold">Location data (sensitive):</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            GPS tracks you record or upload contain{" "}
            <strong>precise location data</strong>. Tracks you mark as public are
            visible to other users. This is core to the service and is processed
            on the basis of your action of recording/uploading and choosing
            visibility.
          </li>
        </ul>
        <p className="mt-3 font-semibold">Collected automatically:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Technical data:</strong> IP address and basic request logs,
            used for security, rate limiting and debugging.
          </li>
          <li>
            <strong>Authentication tokens:</strong> stored on your device (in the
            browser and, on mobile, in the OS secure store) to keep you signed
            in.
          </li>
        </ul>
      </Section>

      <Section title="2. How we use your data">
        <ul className="list-disc space-y-1 pl-5">
          <li>To provide and operate the service (accounts, routes, social features).</li>
          <li>To compute route metrics (distance, elevation, difficulty) and generate thumbnails.</li>
          <li>
            To show current weather at a route&apos;s start point (coordinates
            are sent to Open-Meteo; see section 4).
          </li>
          <li>To secure the service, prevent abuse and enforce rate limits.</li>
          <li>To communicate with you about your account or service changes.</li>
        </ul>
      </Section>

      <Section title="3. Legal bases (GDPR)">
        <p>
          Where we serve EU/EEA/UK users, we rely on <strong>contract</strong>{" "}
          (to provide the service you sign up for),{" "}
          <strong>legitimate interests</strong> (security, abuse prevention) and,
          where required, <strong>consent</strong>. You can withdraw consent at
          any time.
        </p>
      </Section>

      <Section title="4. Sharing and third parties">
        <p>
          We do not sell your personal data. We share data with service providers
          that help us run {LEGAL.appName}, only as needed:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Hosting / database:</strong> {LEGAL.hostingProviders}
          </li>
          <li>
            <strong>File/object storage:</strong> {LEGAL.storageProvider} (route
            photos, GPX, thumbnails)
          </li>
          <li>
            <strong>Map tiles:</strong> {LEGAL.mapTileProvider} (your map view
            requests reach this provider)
          </li>
          <li>
            <strong>Weather:</strong> Open-Meteo (route start coordinates are
            sent to fetch current weather)
          </li>
        </ul>
        <p>
          Public content (public routes, your username, comments) is visible to
          other users and may be indexed by search engines.
        </p>
      </Section>

      <Section title="5. International transfers">
        <p>
          Your data may be processed in countries outside your own. Where
          required, we use appropriate safeguards such as Standard Contractual
          Clauses.
        </p>
      </Section>

      <Section title="6. Analytics and cookies">
        <p>
          {LEGAL.appName} uses a token stored locally to keep you signed in and a
          preference for light/dark theme. {LEGAL.analyticsStatement}
        </p>
      </Section>

      <Section title="7. Data retention">
        <ul className="list-disc space-y-1 pl-5">
          <li>Account and User Content are kept until you delete them or close your account.</li>
          <li>
            Backups containing deleted data are retained for up to{" "}
            {LEGAL.backupRetention}.
          </li>
          <li>Security/request logs are retained for up to {LEGAL.logRetention}.</li>
        </ul>
      </Section>

      <Section title="8. Your rights">
        <p>
          Depending on where you live, you may have the right to access, correct,
          delete, export (portability), restrict or object to processing of your
          personal data, and to withdraw consent. To exercise these rights
          contact {LEGAL.privacyEmail}. You also have the right to lodge a
          complaint with your local data protection authority.
        </p>
        <p>
          You can delete your account at any time {LEGAL.accountDeletionMethod},
          which removes your account data and User Content (subject to backup
          retention above).
        </p>
      </Section>

      <Section title="9. Children">
        <p>
          {LEGAL.appName} is not directed to children under {LEGAL.minimumAge}.
          We do not knowingly collect data from them. If you believe a child has
          provided us data, contact {LEGAL.privacyEmail} and we will delete it.
        </p>
      </Section>

      <Section title="10. Security">
        <p>
          We protect data with measures including password hashing, encrypted
          transport (HTTPS), JWT tokens with rotation and logout revocation,
          secure token storage on mobile, and API rate limiting. No system is
          perfectly secure, but we work to protect your data.
        </p>
      </Section>

      <Section title="11. Changes to this policy">
        <p>
          We may update this policy. We will post the new version with an updated
          effective date and, for material changes, provide additional notice.
        </p>
      </Section>

      <Section title="12. Contact">
        <p>Privacy questions or data requests: {LEGAL.privacyEmail}.</p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold text-foreground">{title}</h2>
      {children}
    </section>
  );
}
