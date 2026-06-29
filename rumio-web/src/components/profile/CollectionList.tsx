"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Layers } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { getUserCollections } from "@/lib/api";
import type { Collection } from "@/lib/types";

export function CollectionList({ username }: { username: string }) {
  const [collections, setCollections] = useState<Collection[] | null>(null);

  useEffect(() => {
    getUserCollections(username)
      .then((d) => setCollections(d.results))
      .catch(() => setCollections([]));
  }, [username]);

  if (collections === null)
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-lg border">
            <Skeleton className="h-32 w-full rounded-none" />
            <div className="space-y-2 p-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    );
  if (collections.length === 0)
    return <p className="text-muted-foreground">No lists yet.</p>;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {collections.map((c) => (
        <Link
          key={c.id}
          href={`/collections/${c.id}`}
          className="group overflow-hidden rounded-lg border transition hover:shadow-md"
        >
          <div className="relative h-32 bg-muted">
            {c.cover ? (
              <Image
                src={c.cover}
                alt={c.name}
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <Layers className="h-8 w-8" />
              </div>
            )}
            {!c.is_public && (
              <span className="absolute right-2 top-2 rounded bg-background/90 px-1.5 py-0.5 text-xs">
                Private
              </span>
            )}
          </div>
          <div className="p-3">
            <h3 className="font-semibold group-hover:text-primary">{c.name}</h3>
            <p className="text-sm text-muted-foreground">
              {c.route_count} {c.route_count === 1 ? "route" : "routes"}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}
