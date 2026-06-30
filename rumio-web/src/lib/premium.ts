/**
 * Rumio Premium marketing data, shared by the landing page and the pricing
 * page so copy/pricing can't drift between them. Premium itself lives in the
 * mobile app — the web is the free planner/searcher and surfaces Premium as
 * an upsell with a "get the app" call to action.
 *
 * Keep the trial duration and plan pricing in sync with the mobile app
 * (rumio-mobile/src/app/(tabs)/premium.tsx).
 */

/** Free-trial length for the launch offer, in months. */
export const TRIAL_MONTHS = 6;

/** Human-readable trial label, e.g. "6 months free". */
export const TRIAL_LABEL = `${TRIAL_MONTHS} months free`;

/** App store listing URLs. Set via env once the listings are live. */
export const APP_STORE_URL =
  process.env.NEXT_PUBLIC_APP_STORE_URL ?? "https://apps.apple.com/app/rumio";
export const PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL ??
  "https://play.google.com/store/apps/details?id=app.rumio";

export interface PremiumFeature {
  title: string;
  body: string;
}

/** The premium-only mobile features, mirrored from the mobile upsell. */
export const PREMIUM_FEATURES: PremiumFeature[] = [
  {
    title: "Turn-by-turn navigation",
    body: "Follow any trail with a live direction arrow, distance remaining and off-route alerts.",
  },
  {
    title: "Offline maps",
    body: "Download routes before you go and keep navigating with no signal — wherever the trail leads.",
  },
  {
    title: "Live tracking",
    body: "Share a live map link so friends and family can follow your activity in real time.",
  },
];

export interface PremiumPlan {
  id: string;
  label: string;
  price: string;
  perMonth: string;
  /** Highlighted as the best value. */
  highlight: boolean;
  badge?: string;
}

/** Subscription plans, mirrored from the mobile app. */
export const PREMIUM_PLANS: PremiumPlan[] = [
  {
    id: "year",
    label: "1 Year",
    price: "€19.99",
    perMonth: "€1.67/month",
    highlight: true,
    badge: "SAVE 50%",
  },
  {
    id: "quarter",
    label: "3 months",
    price: "€9.99",
    perMonth: "€3.33/month",
    highlight: false,
  },
];

/** What you get free on every Rumio account (web + mobile). */
export const FREE_FEATURES: string[] = [
  "Browse, search and filter every community route",
  "Interactive map, heatmap and elevation profiles",
  "Live weather and trip planning",
  "Save routes, build collections and join challenges",
  "Record activities and upload your own GPX",
  "Ratings, reviews, comments and following",
];

/** What Premium adds on top of the free tier. */
export const PREMIUM_INCLUDES: string[] = [
  "Everything in Free",
  "Turn-by-turn navigation with off-route alerts",
  "Offline maps for no-signal trails",
  "Live tracking links for friends and family",
];
