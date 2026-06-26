import Link from "next/link";

import RoutesMap from "@/components/map/RoutesMap";
import { FeedSection } from "@/components/route/FeedSection";
import { RouteCard } from "@/components/route/RouteCard";
import { Button } from "@/components/ui/button";
import { listRoutes } from "@/lib/api";
import type { RouteListItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let routes: RouteListItem[] = [];
  try {
    const data = await listRoutes({ page: 1 });
    routes = data.results;
  } catch {
    routes = [];
  }

  return (
    <div>
      <section className="border-b bg-gradient-to-b from-primary/10 to-background">
        <div className="container py-12 text-center">
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            Discover your next adventure
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-balance text-muted-foreground">
            Free hiking, cycling and trail running routes — with maps, elevation
            profiles and live weather. Plan it, walk it, share it.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/explore">
              <Button size="lg">Explore routes</Button>
            </Link>
            <Link href="/routes/new">
              <Button size="lg" variant="outline">
                Upload a route
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <FeedSection />

      <section className="container py-8">
        <div className="mb-6 h-[360px] overflow-hidden rounded-lg border">
          <RoutesMap routes={routes} />
        </div>

        <h2 className="mb-4 text-2xl font-semibold">Latest routes</h2>
        {routes.length === 0 ? (
          <p className="text-muted-foreground">
            No routes yet. Be the first to{" "}
            <Link href="/routes/new" className="text-primary underline">
              upload one
            </Link>
            .
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {routes.map((route) => (
              <RouteCard key={route.id} route={route} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
