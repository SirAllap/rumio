"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, use } from "react";
import { Trash2 } from "lucide-react";

import { RouteCard } from "@/components/route/RouteCard";
import { RouteCardGridSkeleton } from "@/components/route/RouteCardSkeleton";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  deleteCollection,
  getCollection,
  removeRouteFromCollection,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { CollectionDetail } from "@/lib/types";
import { formatApiError } from "@/lib/utils";

export default function CollectionPage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = use(props.params);
  const router = useRouter();
  const { user } = useAuth();
  const [collection, setCollection] = useState<CollectionDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCollection(params.id)
      .then(setCollection)
      .catch(() => setNotFound(true));
  }, [params.id]);

  if (notFound)
    return (
      <div className="container py-16 text-center text-muted-foreground">
        This list doesn&apos;t exist or is private.
      </div>
    );
  if (!collection)
    return (
      <div className="container py-8">
        <div className="mb-6 space-y-2">
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
        </div>
        <RouteCardGridSkeleton />
      </div>
    );

  const isOwner = user?.username === collection.owner;

  async function handleDelete() {
    if (!collection || deleting) return;
    if (!confirm(`Delete the list "${collection.name}"?`)) return;
    setError(null);
    setDeleting(true);
    try {
      await deleteCollection(collection.id);
      router.push(`/profile/${collection.owner}`);
    } catch (err) {
      setError(formatApiError(err, "Could not delete this list."));
      setDeleting(false);
    }
  }

  async function handleRemove(routeId: number) {
    if (!collection || removingId !== null) return;
    setError(null);
    setRemovingId(routeId);
    const prev = collection;
    // Optimistic update, reverted on failure.
    setCollection({
      ...collection,
      routes: collection.routes.filter((r) => r.id !== routeId),
      route_count: collection.route_count - 1,
    });
    try {
      await removeRouteFromCollection(collection.id, routeId);
    } catch (err) {
      setCollection(prev);
      setError(formatApiError(err, "Could not remove that route."));
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="container py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{collection.name}</h1>
          <p className="text-sm text-muted-foreground">
            A list by{" "}
            <a
              href={`/profile/${collection.owner}`}
              className="hover:text-primary"
            >
              @{collection.owner}
            </a>{" "}
            · {collection.route_count}{" "}
            {collection.route_count === 1 ? "route" : "routes"}
            {!collection.is_public && " · Private"}
          </p>
          {collection.description && (
            <p className="mt-2 max-w-2xl text-sm">{collection.description}</p>
          )}
        </div>
        {isOwner && (
          <Button variant="outline" onClick={handleDelete} disabled={deleting}>
            <Trash2 className="h-4 w-4" /> {deleting ? "Deleting…" : "Delete list"}
          </Button>
        )}
      </div>

      {error && (
        <p className="mb-4 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {collection.routes.length === 0 ? (
        <p className="text-muted-foreground">No routes in this list yet.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collection.routes.map((r) => (
            <div key={r.id} className="relative">
              <RouteCard route={r} />
              {isOwner && (
                <button
                  type="button"
                  onClick={() => handleRemove(r.id)}
                  disabled={removingId !== null}
                  aria-label="Remove from list"
                  className="absolute right-2 top-2 z-30 rounded-full bg-background/90 p-1.5 shadow hover:bg-background disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
