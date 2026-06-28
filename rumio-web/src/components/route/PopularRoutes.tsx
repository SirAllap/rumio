"use client";

import { useEffect, useState } from "react";
import { Flame } from "lucide-react";

import { RouteCard } from "@/components/route/RouteCard";
import { getPopularRoutes } from "@/lib/api";
import type { RouteListItem } from "@/lib/types";

export function PopularRoutes() {
  const [routes, setRoutes] = useState<RouteListItem[] | null>(null);

  useEffect(() => {
    getPopularRoutes()
      .then(setRoutes)
      .catch(() => setRoutes([]));
  }, []);

  if (!routes || routes.length === 0) return null;

  return (
    <section className="container py-8">
      <h2 className="mb-4 flex items-center gap-2 text-2xl font-semibold">
        <Flame className="h-6 w-6 text-primary" /> Popular routes
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {routes.map((r) => (
          <RouteCard key={r.id} route={r} />
        ))}
      </div>
    </section>
  );
}
