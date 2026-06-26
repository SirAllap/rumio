"use client";

import { useEffect, useState } from "react";

import { RouteCard } from "@/components/route/RouteCard";
import { getFeed } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RouteListItem } from "@/lib/types";

export function FeedSection() {
  const { user } = useAuth();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);

  useEffect(() => {
    if (user) getFeed().then((d) => setRoutes(d.results)).catch(() => setRoutes([]));
  }, [user]);

  if (!user || routes.length === 0) return null;

  return (
    <section className="container pt-8">
      <h2 className="mb-4 text-2xl font-semibold">From people you follow</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {routes.map((route) => (
          <RouteCard key={route.id} route={route} />
        ))}
      </div>
    </section>
  );
}
