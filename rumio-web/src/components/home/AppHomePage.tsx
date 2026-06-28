"use client";

import RoutesMap from "@/components/map/RoutesMap";
import { FeedSection } from "@/components/route/FeedSection";
import type { RouteListItem } from "@/lib/types";

export function AppHomePage({ routes }: { routes: RouteListItem[] }) {
  return (
    <div>
      <FeedSection />

      <section className="container py-8">
        <h2 className="mb-4 text-2xl font-semibold">Routes near you</h2>
        <div className="h-[420px] overflow-hidden rounded-lg border">
          <RoutesMap routes={routes} />
        </div>
      </section>
    </div>
  );
}
