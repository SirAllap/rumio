"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import RoutesMap from "@/components/map/RoutesMap";
import { RouteCard } from "@/components/route/RouteCard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listRoutes } from "@/lib/api";
import type { RouteFilters, RouteListItem } from "@/lib/types";
import { ACTIVITY_LABELS, DIFFICULTY_LABELS } from "@/lib/utils";

export default function ExplorePage() {
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [filters, setFilters] = useState<RouteFilters>({});
  const [bbox, setBbox] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout>>();

  const fetchRoutes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listRoutes({ ...filters, bbox });
      setRoutes(data.results);
    } catch {
      setRoutes([]);
    } finally {
      setLoading(false);
    }
  }, [filters, bbox]);

  useEffect(() => {
    fetchRoutes();
  }, [fetchRoutes]);

  const onBoundsChange = useCallback((next: string) => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => setBbox(next), 400);
  }, []);

  return (
    <div className="container py-6">
      <h1 className="mb-4 text-2xl font-semibold">Explore routes</h1>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="search">Search</Label>
          <Input
            id="search"
            placeholder="Route name…"
            onChange={(e) =>
              setFilters((f) => ({ ...f, search: e.target.value || undefined }))
            }
          />
        </div>
        <div>
          <Label htmlFor="activity">Activity</Label>
          <select
            id="activity"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                activity_type: e.target.value || undefined,
              }))
            }
          >
            <option value="">All</option>
            {Object.entries(ACTIVITY_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="difficulty">Difficulty</Label>
          <select
            id="difficulty"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                difficulty: e.target.value || undefined,
              }))
            }
          >
            <option value="">All</option>
            {Object.entries(DIFFICULTY_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-[520px] overflow-hidden rounded-lg border lg:sticky lg:top-20">
          <RoutesMap routes={routes} onBoundsChange={onBoundsChange} />
        </div>
        <div>
          <p className="mb-2 text-sm text-muted-foreground">
            {loading ? "Loading…" : `${routes.length} route(s) in view`}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {routes.map((route) => (
              <RouteCard key={route.id} route={route} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
