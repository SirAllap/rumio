"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bookmark, Heart } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  getMyRouteState,
  likeRoute,
  saveRoute,
  unlikeRoute,
  unsaveRoute,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export function LikeSaveBar({
  routeId,
  initialLikes,
  initialLiked,
  initialSaved,
}: {
  routeId: number;
  initialLikes: number;
  initialLiked: boolean;
  initialSaved: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState(initialLiked);
  const [saved, setSaved] = useState(initialSaved);
  const [pending, setPending] = useState(false);

  // The page is server-rendered anonymously, so reconcile the logged-in user's
  // like/save state once on mount.
  useEffect(() => {
    if (!user) return;
    getMyRouteState(routeId)
      .then((r) => {
        setLiked(r.is_liked);
        setSaved(r.is_saved);
        setLikes(r.likes_count);
      })
      .catch(() => {});
  }, [user, routeId]);

  async function toggleLike() {
    if (!user) return router.push("/login");
    setPending(true);
    const next = !liked;
    setLiked(next);
    setLikes((c) => c + (next ? 1 : -1));
    try {
      await (next ? likeRoute(routeId) : unlikeRoute(routeId));
    } catch {
      setLiked(!next);
      setLikes((c) => c + (next ? -1 : 1));
    } finally {
      setPending(false);
    }
  }

  async function toggleSave() {
    if (!user) return router.push("/login");
    setPending(true);
    const next = !saved;
    setSaved(next);
    try {
      await (next ? saveRoute(routeId) : unsaveRoute(routeId));
    } catch {
      setSaved(!next);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant={liked ? "default" : "outline"}
        onClick={toggleLike}
        disabled={pending}
        aria-pressed={liked}
        aria-label={liked ? "Unlike this route" : "Like this route"}
      >
        <Heart className={cn("h-4 w-4", liked && "fill-current")} aria-hidden="true" />
        {likes}
      </Button>
      <Button
        variant={saved ? "default" : "outline"}
        onClick={toggleSave}
        disabled={pending}
        aria-pressed={saved}
        aria-label={saved ? "Remove from saved" : "Save this route"}
      >
        <Bookmark className={cn("h-4 w-4", saved && "fill-current")} aria-hidden="true" />
        {saved ? "Saved" : "Save"}
      </Button>
    </>
  );
}
