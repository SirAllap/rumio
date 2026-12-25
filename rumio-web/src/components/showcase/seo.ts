import { APP } from "@/lib/showcase/editorial";

import { SITE } from "./chrome";

/** JSON for a <script type="application/ld+json">, safe to inline. */
export function ld(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export const ORG = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Rumio",
  url: SITE,
  logo: `${SITE}/icon.png`,
  sameAs: [APP.repoUrl],
};

export function breadcrumbs(items: [string, string][]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: SITE + path })),
  };
}

export function faqPage(faq: [string, string][]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}

export function homeJsonLd(): string {
  return ld([
    ORG,
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Rumio",
      url: SITE,
      inLanguage: "es",
      potentialAction: { "@type": "SearchAction", target: `${SITE}/rutas?q={q}`, "query-input": "required name=q" },
    },
    {
      "@context": "https://schema.org",
      "@type": "MobileApplication",
      name: "Rumio",
      operatingSystem: "Android",
      applicationCategory: "TravelApplication",
      fileSize: `${APP.sizeMb}MB`,
      softwareVersion: APP.version,
      offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    },
  ]);
}
