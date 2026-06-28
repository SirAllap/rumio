"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { RouteCard } from "@/components/route/RouteCard";
import { Button } from "@/components/ui/button";
import { getFeed } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RouteListItem } from "@/lib/types";

export function FeedSection() {
  const { user } = useAuth();
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!user) return;
    getFeed()
      .then((d) => setRoutes(d.results))
      .catch(() => setRoutes([]))
      .finally(() => setLoaded(true));
  }, [user]);

  if (!user) return null;

  if (loaded && routes.length === 0) {
    return (
      <section className="container pt-8">
        <h2 className="mb-2 text-2xl font-semibold">Your feed</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Follow other explorers to see their routes here.
        </p>
        <Link href="/explore">
          <Button variant="outline" size="sm">Explore routes</Button>
        </Link>
      </section>
    );
  }

  if (!loaded || routes.length === 0) return null;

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
