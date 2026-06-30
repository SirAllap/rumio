// Single source of truth for the legal pages (/privacy, /terms) and the footer.
//
// Infra-derived values are already filled in. The values marked `TODO(launch)`
// below are legal/business facts only the operator can supply — fill them in
// before you publish the app to the stores. They are tracked in
// docs/LAUNCH_CHECKLIST.md. Until they're set the pages still render, but with
// obvious placeholder text.
export const LEGAL = {
  // Display/operating name used throughout the copy.
  appName: "Rumio",

  // Date the current policy/terms take effect. Update when you change the text.
  effectiveDate: "June 30, 2026",

  // --- TODO(launch): legal/business facts (see docs/LAUNCH_CHECKLIST.md) ---
  // The registered legal entity that operates Rumio and its address.
  legalEntityName: "[Legal entity name — TODO]",
  registeredAddress: "[Registered business address — TODO]",
  // Contact addresses. These can be the same mailbox; abuse/reports should be
  // monitored because app stores require a working abuse contact for UGC.
  privacyEmail: "[privacy@your-domain — TODO]",
  supportEmail: "[support@your-domain — TODO]",
  abuseEmail: "[abuse@your-domain — TODO]",
  // Limitation-of-liability cap and the law/courts that govern the terms.
  liabilityCap: "[Liability cap, e.g. the amount you paid us in the last 12 months — TODO]",
  governingLaw: "[Governing law jurisdiction — TODO]",
  courts: "[Courts with jurisdiction — TODO]",

  // --- Infra-derived (already correct for the current deployment) ---
  websiteUrl: "https://rumio-blush.vercel.app",
  hostingProviders: "Render (United States) for the application and Neon for the database",
  storageProvider: "Cloudflare R2",
  mapTileProvider: "OpenStreetMap",
  analyticsStatement:
    "We do not use third-party advertising or analytics cookies.",
  backupRetention: "30 days",
  logRetention: "30 days",
  minimumAge: "13",
  // How users can delete their account (in-app account deletion ships with 1B).
  accountDeletionMethod: "from your account settings, or by contacting us",
} as const;
