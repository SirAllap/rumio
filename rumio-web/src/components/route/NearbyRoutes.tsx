"use client";

import { useEffect, useState } from "react";

import { RouteCard } from "@/components/route/RouteCard";
import { getNearbyRoutes } from "@/lib/api";
import type { RouteListItem } from "@/lib/types";

export function NearbyRoutes({ routeId }: { routeId: number }) {
  const [routes, setRoutes] = useState<RouteListItem[] | null>(null);

  useEffect(() => {
    getNearbyRoutes(routeId)
      .then(setRoutes)
      .catch(() => setRoutes([]));
  }, [routeId]);

  if (!routes || routes.length === 0) return null;

  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold">More routes nearby</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {routes.map((r) => (
          <RouteCard key={r.id} route={r} />
        ))}
      </div>
    </section>
  );
}
