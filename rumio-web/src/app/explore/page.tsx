import type { Metadata } from "next";

import ExploreClient from "./ExploreClient";

// Server component: emits per-page metadata (a client component cannot export
// generateMetadata) and a canonical URL, then delegates the interactive,
// filter-driven grid/map to the client (#136, #143).
export const metadata: Metadata = {
  title: "Explore routes",
  description:
    "Browse and filter hiking, cycling and trail-running routes by activity, difficulty, distance, elevation and rating. Discover your next outdoor adventure on Rumio.",
  alternates: { canonical: "/explore" },
  openGraph: {
    title: "Explore routes · Rumio",
    description:
      "Browse and filter outdoor GPS routes by activity, difficulty, distance and more.",
    type: "website",
    url: "/explore",
  },
};

export default function ExplorePage() {
  return <ExploreClient />;
}
