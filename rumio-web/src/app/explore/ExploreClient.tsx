"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import RoutesMap from "@/components/map/RoutesMap";
import { RouteCard } from "@/components/route/RouteCard";
import { RouteCardGridSkeleton } from "@/components/route/RouteCardSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listRoutes } from "@/lib/api";
import type { RouteFilters, RouteListItem } from "@/lib/types";
import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  ROUTE_TAGS,
  ROUTE_TYPE_LABELS,
} from "@/lib/utils";

const FILTER_DEBOUNCE_MS = 350;

export default function ExploreClient() {
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  // `inputFilters` updates immediately for a responsive UI; `filters` is the
  // debounced value that actually drives fetching.
  const [inputFilters, setInputFilters] = useState<RouteFilters>({});
  const [filters, setFilters] = useState<RouteFilters>({});
  const [bbox, setBbox] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const bboxDebounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Monotonic request id so out-of-order responses are ignored.
  const requestId = useRef(0);

  const activeFilterCount = Object.values(inputFilters).filter(
    (v) => v !== undefined
  ).length;

  function patchFilters(patch: Partial<RouteFilters>) {
    setInputFilters((f) => ({ ...f, ...patch }));
  }

  function clearFilters() {
    setInputFilters({});
    setSelectedTags([]);
  }

  function toggleTag(slug: string) {
    setSelectedTags((cur) => {
      const next = cur.includes(slug)
        ? cur.filter((t) => t !== slug)
        : [...cur, slug];
      patchFilters({ tags: next.length ? next.join(",") : undefined });
      return next;
    });
  }

  // Debounce filter input → committed `filters` so we don't fire a request and
  // re-render on every keystroke (#125, #160).
  useEffect(() => {
    const id = setTimeout(() => setFilters(inputFilters), FILTER_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [inputFilters]);

  const fetchPage = useCallback(
    async (nextPage: number) => {
      const reset = nextPage === 1;
      const id = ++requestId.current;
      if (reset) setLoading(true);
      else setLoadingMore(true);
      try {
        const data = await listRoutes({ ...filters, bbox, page: nextPage });
        // Ignore a stale response that a newer request has superseded.
        if (id !== requestId.current) return;
        setRoutes((prev) => (reset ? data.results : [...prev, ...data.results]));
        setHasNext(Boolean(data.next));
        setPage(nextPage);
      } catch {
        if (id === requestId.current && reset) setRoutes([]);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [filters, bbox]
  );

  // Reset to page 1 whenever committed filters or the map bounds change.
  useEffect(() => {
    fetchPage(1);
  }, [fetchPage]);

  const onBoundsChange = useCallback((next: string) => {
    clearTimeout(bboxDebounce.current);
    bboxDebounce.current = setTimeout(() => setBbox(next), 400);
  }, []);

  const cards = useMemo(
    () => routes.map((route) => <RouteCard key={route.id} route={route} />),
    [routes]
  );

  return (
    <div className="container py-6">
      <h1 className="mb-4 text-2xl font-semibold">Explore routes</h1>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="search">Search</Label>
          <Input
            id="search"
            placeholder="Route name…"
            onChange={(e) => patchFilters({ search: e.target.value || undefined })}
          />
        </div>
        <div>
          <Label htmlFor="activity">Activity</Label>
          <select
            id="activity"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            onChange={(e) =>
              patchFilters({ activity_type: e.target.value || undefined })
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
              patchFilters({ difficulty: e.target.value || undefined })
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

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <div>
          <Label htmlFor="min_distance">Min distance (km)</Label>
          <Input
            id="min_distance"
            type="number"
            min={0}
            onChange={(e) =>
              patchFilters({
                min_distance: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </div>
        <div>
          <Label htmlFor="max_distance">Max distance (km)</Label>
          <Input
            id="max_distance"
            type="number"
            min={0}
            onChange={(e) =>
              patchFilters({
                max_distance: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </div>
        <div>
          <Label htmlFor="min_elevation">Min D+ (m)</Label>
          <Input
            id="min_elevation"
            type="number"
            min={0}
            onChange={(e) =>
              patchFilters({
                min_elevation: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </div>
        <div>
          <Label htmlFor="max_elevation">Max D+ (m)</Label>
          <Input
            id="max_elevation"
            type="number"
            min={0}
            onChange={(e) =>
              patchFilters({
                max_elevation: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          />
        </div>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="ordering">Sort by</Label>
          <select
            id="ordering"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            onChange={(e) =>
              patchFilters({ ordering: e.target.value || undefined })
            }
          >
            <option value="recent">Newest</option>
            <option value="rating">Top rated</option>
            <option value="popular">Most liked</option>
            <option value="distance">Shortest</option>
            <option value="-distance">Longest</option>
            <option value="elevation">Most elevation</option>
          </select>
        </div>
        <div>
          <Label htmlFor="route_type">Route type</Label>
          <select
            id="route_type"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            onChange={(e) =>
              patchFilters({ route_type: e.target.value || undefined })
            }
          >
            <option value="">Any</option>
            {Object.entries(ROUTE_TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="min_rating">Min rating</Label>
          <select
            id="min_rating"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            onChange={(e) =>
              patchFilters({
                min_rating: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          >
            <option value="">Any</option>
            <option value="4">4+ stars</option>
            <option value="3">3+ stars</option>
            <option value="2">2+ stars</option>
          </select>
        </div>
      </div>

      <fieldset className="mb-4 border-0 p-0">
        <legend className="text-sm font-medium">Tags</legend>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {Object.entries(ROUTE_TAGS).map(([slug, label]) => {
            const on = selectedTags.includes(slug);
            return (
              <button
                key={slug}
                type="button"
                onClick={() => toggleTag(slug)}
                aria-pressed={on}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  on
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-background hover:bg-muted"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-[520px] overflow-hidden rounded-lg border lg:sticky lg:top-20">
          <RoutesMap routes={routes} onBoundsChange={onBoundsChange} />
        </div>
        <div>
          <div className="mb-2 flex items-center gap-3">
            <p className="text-sm text-muted-foreground">
              {loading
                ? "Loading…"
                : `${routes.length} result${routes.length !== 1 ? "s" : ""}`}
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-full border border-primary bg-primary/10 px-2.5 py-0.5 text-xs text-primary hover:bg-primary/20"
              >
                {activeFilterCount} filter{activeFilterCount !== 1 ? "s" : ""} active · Clear all
              </button>
            )}
          </div>
          {loading ? (
            <RouteCardGridSkeleton
              count={4}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{cards}</div>
          )}
          {hasNext && (
            <div className="mt-4 flex justify-center">
              <Button
                variant="outline"
                onClick={() => fetchPage(page + 1)}
                disabled={loadingMore}
              >
                {loadingMore ? "Loading…" : "Load more"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
