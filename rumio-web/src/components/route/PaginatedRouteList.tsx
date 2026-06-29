"use client";

import React, { useEffect, useRef, useState } from "react";

import { RouteCard } from "@/components/route/RouteCard";
import { RouteCardGridSkeleton } from "@/components/route/RouteCardSkeleton";
import { Button } from "@/components/ui/button";
import type { Paginated, RouteListItem } from "@/lib/types";

export function PaginatedRouteList({
  fetchPage,
  emptyText = "No routes yet.",
  emptyNode,
}: {
  fetchPage: (page: number) => Promise<Paginated<RouteListItem>>;
  emptyText?: string;
  emptyNode?: React.ReactNode;
}) {
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);

  // Keep the latest fetcher without retriggering the initial load.
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  async function load(next: number) {
    const reset = next === 1;
    if (reset) setLoading(true);
    else setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const data = await fetchRef.current(next);
      setRoutes((prev) => (reset ? data.results : [...prev, ...data.results]));
      setHasNext(Boolean(data.next));
      setPage(next);
    } catch {
      if (reset) setRoutes([]);
      // Surface a "Load more" failure so the user knows the page didn't arrive
      // and can retry (#159).
      else setLoadMoreError(true);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return <RouteCardGridSkeleton />;
  if (routes.length === 0) {
    if (emptyNode) return <>{emptyNode}</>;
    return <p className="text-muted-foreground">{emptyText}</p>;
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {routes.map((r) => (
          <RouteCard key={r.id} route={r} />
        ))}
      </div>
      {hasNext && (
        <div className="mt-4 flex flex-col items-center gap-2">
          {loadMoreError && (
            <p className="text-sm text-destructive" role="alert">
              Couldn&apos;t load more routes. Please try again.
            </p>
          )}
          <Button
            variant="outline"
            onClick={() => load(page + 1)}
            disabled={loadingMore}
          >
            {loadingMore ? "Loading…" : loadMoreError ? "Retry" : "Load more"}
          </Button>
        </div>
      )}
    </>
  );
}
