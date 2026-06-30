"use client";

import Image from "next/image";
import { useState } from "react";
import { Trash2 } from "lucide-react";

import { removePhoto } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { RoutePhoto } from "@/lib/types";
import { formatApiError } from "@/lib/utils";

/**
 * Route photo grid with a moderator-only "Remove image" overlay. Removing a photo
 * deletes the image blob via the moderation API (the public URL then 404s) and
 * drops it from the grid. Normal users just see the photos.
 */
export function RoutePhotoGrid({
  photos,
  routeTitle,
}: {
  photos: RoutePhoto[];
  routeTitle: string;
}) {
  const { user } = useAuth();
  const canModerate = !!user?.can_moderate;
  const [removed, setRemoved] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);

  const visible = photos.filter((p) => !removed.has(p.id));
  if (visible.length === 0) {
    return <p className="text-sm text-muted-foreground">No photos yet.</p>;
  }

  async function remove(id: number) {
    if (!window.confirm("Remove this image? This permanently deletes the file.")) return;
    setBusy(id);
    try {
      await removePhoto("route_photo", id);
      setRemoved((s) => new Set(s).add(id));
    } catch (e) {
      alert(formatApiError(e, "Could not remove the image."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {visible.map((p, i) => (
        <div
          key={p.id}
          className="group relative aspect-square w-full overflow-hidden rounded-xl"
        >
          <Image
            src={p.photo}
            alt={`${routeTitle} — photo ${i + 1} of ${visible.length}`}
            fill
            sizes="(max-width: 640px) 50vw, 33vw"
            className="object-cover"
          />
          {canModerate && (
            <button
              type="button"
              onClick={() => remove(p.id)}
              disabled={busy === p.id}
              aria-label="Remove image (moderator)"
              className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1.5 text-white opacity-0 transition group-hover:opacity-100 focus:opacity-100 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
