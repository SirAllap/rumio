"use client";

import { useEffect, useState } from "react";

import { RouteCard } from "@/components/route/RouteCard";
import { RouteCardGridSkeleton } from "@/components/route/RouteCardSkeleton";
import { getFeed } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RouteListItem } from "@/lib/types";

export function FeedSection() {
  const { user } = useAuth();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    getFeed()
      .then((d) => setRoutes(d.results))
      .catch(() => setRoutes([]))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) return null;
  // Once we know the feed is empty, render nothing rather than reserving space
  // that would only collapse — but show a placeholder while the request is in
  // flight so the rest of the page doesn't jump down when results land.
  if (!loading && routes.length === 0) return null;

  return (
    <section className="container pt-8">
      <h2 className="mb-4 text-2xl font-semibold">From people you follow</h2>
      {loading ? (
        <RouteCardGridSkeleton count={3} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {routes.map((route) => (
            <RouteCard key={route.id} route={route} />
          ))}
        </div>
      )}
    </section>
  );
}
