import type { Metadata } from "next";
import Link from "next/link";

import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: `The terms that govern your use of ${LEGAL.appName}.`,
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <article className="container max-w-3xl space-y-6 py-10 text-foreground/90">
      <header className="space-y-1">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
          Terms of Service
        </h1>
        <p className="text-sm text-muted-foreground">
          Effective date: {LEGAL.effectiveDate}
        </p>
        <p className="text-sm text-muted-foreground">
          Service: {LEGAL.appName} ({LEGAL.websiteUrl} and the {LEGAL.appName}{" "}
          mobile app)
        </p>
        <p className="text-sm text-muted-foreground">
          Provider: {LEGAL.legalEntityName}, {LEGAL.registeredAddress}
        </p>
        <p className="text-sm text-muted-foreground">Contact: {LEGAL.supportEmail}</p>
      </header>

      <Section title="1. Acceptance of these terms">
        <p>
          By creating an account or using {LEGAL.appName} you agree to these
          Terms of Service and to our{" "}
          <Link href="/privacy" className="text-primary hover:underline">
            Privacy Policy
          </Link>
          . If you do not agree, do not use the service.
        </p>
      </Section>

      <Section title="2. Who may use Rumio">
        <p>
          You must be at least {LEGAL.minimumAge} years old (or the age of
          digital consent in your country, if higher) to create an account. By
          using {LEGAL.appName} you confirm that the information you provide is
          accurate and that you are legally able to enter into these terms.
        </p>
      </Section>

      <Section title="3. Your account">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            You are responsible for keeping your password secure and for all
            activity under your account.
          </li>
          <li>
            Notify us at {LEGAL.supportEmail} if you suspect unauthorized use.
          </li>
          <li>You may delete your account at any time {LEGAL.accountDeletionMethod}.</li>
        </ul>
      </Section>

      <Section title="4. Your content">
        <p>
          {LEGAL.appName} lets you upload GPS tracks, routes, photos, comments and
          profile information (&quot;User Content&quot;).
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>You keep ownership</strong> of your User Content.
          </li>
          <li>
            You grant {LEGAL.appName} a worldwide, non-exclusive, royalty-free
            license to host, store, reproduce and display your User Content{" "}
            <strong>solely to operate and provide the service</strong> (for
            example, showing your public routes to other users and generating
            route thumbnails). This license ends when you delete the content or
            your account, except for copies retained in backups for a limited
            period.
          </li>
          <li>
            You are responsible for your User Content and confirm you have the
            rights to share it.
          </li>
        </ul>
      </Section>

      <Section title="5. Acceptable use">
        <p>You agree not to:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            upload content that is unlawful, infringing, harmful, or violates
            others&apos; privacy;
          </li>
          <li>
            publish GPS tracks that expose another person&apos;s private location
            without consent;
          </li>
          <li>
            attempt to disrupt, overload, scrape at scale, reverse-engineer, or
            gain unauthorized access to the service;
          </li>
          <li>misuse the API beyond the published rate limits.</li>
        </ul>
        <p>We may remove content or suspend accounts that violate these terms.</p>
      </Section>

      <Section title="6. Safety disclaimer (important for an outdoor app)">
        <p>
          {LEGAL.appName} provides route and map information{" "}
          <strong>for general informational purposes only</strong>. Outdoor
          activities carry inherent risks.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Routes, distances, elevation, difficulty ratings and weather are{" "}
            <strong>estimates</strong> and may be inaccurate or out of date.
          </li>
          <li>
            <strong>You are solely responsible</strong> for assessing conditions,
            your fitness and your equipment, and for your own safety. Do not rely
            on {LEGAL.appName} as your only means of navigation or for
            emergencies.
          </li>
          <li>
            To the maximum extent permitted by law, {LEGAL.appName} is not liable
            for injury, loss or damage arising from use of routes or information
            on the service.
          </li>
        </ul>
      </Section>

      <Section title="7. Third-party services">
        <p>
          {LEGAL.appName} uses third-party providers, which may include map tiles
          ({LEGAL.mapTileProvider}), weather data (Open-Meteo), hosting and file
          storage ({LEGAL.hostingProviders}; {LEGAL.storageProvider}). Their
          terms and privacy practices apply to the data they process.
        </p>
      </Section>

      <Section title="8. Service availability and changes">
        <p>
          We may modify, suspend or discontinue any part of {LEGAL.appName} at any
          time. We aim to give reasonable notice of material changes but do not
          guarantee uninterrupted availability.
        </p>
      </Section>

      <Section title="9. Termination">
        <p>
          We may suspend or terminate your access if you breach these terms. You
          may stop using the service and delete your account at any time. Sections
          that by their nature should survive termination (content license for
          backups, disclaimers, limitation of liability) will survive.
        </p>
      </Section>

      <Section title="10. Disclaimers and limitation of liability">
        <p>
          The service is provided &quot;as is&quot; and &quot;as available&quot;
          without warranties of any kind. To the maximum extent permitted by law,{" "}
          {LEGAL.appName}&apos;s total liability for any claim relating to the
          service is limited to {LEGAL.liabilityCap}. Nothing in these terms
          excludes liability that cannot be excluded by law.
        </p>
      </Section>

      <Section title="11. Governing law">
        <p>
          These terms are governed by the laws of {LEGAL.governingLaw}, and
          disputes are subject to the courts of {LEGAL.courts}.
        </p>
      </Section>

      <Section title="12. Changes to these terms">
        <p>
          We may update these terms. We will post the updated version with a new
          effective date and, for material changes, provide additional notice.
          Continued use after changes take effect means you accept them.
        </p>
      </Section>

      <Section title="13. Contact">
        <p>Questions about these terms: {LEGAL.supportEmail}.</p>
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
