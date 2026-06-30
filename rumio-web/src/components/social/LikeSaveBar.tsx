"use client";

import { useEffect, useState } from "react";
import { Bookmark, CheckCircle2, Heart, Loader2 } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { Button } from "@/components/ui/button";
import {
  completeRoute,
  getMyRouteState,
  likeRoute,
  saveRoute,
  uncompleteRoute,
  unlikeRoute,
  unsaveRoute,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

type PendingAction = "like" | "save" | "complete" | null;

export function LikeSaveBar({
  routeId,
  initialLikes,
  initialLiked,
  initialSaved,
  initialCompleted = false,
}: {
  routeId: number;
  initialLikes: number;
  initialLiked: boolean;
  initialSaved: boolean;
  initialCompleted?: boolean;
}) {
  const { user } = useAuth();
  const { requireAuth } = useLoginGate();
  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState(initialLiked);
  const [saved, setSaved] = useState(initialSaved);
  const [completed, setCompleted] = useState(initialCompleted);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  useEffect(() => {
    if (!user) return;
    getMyRouteState(routeId)
      .then((r) => {
        setLiked(r.is_liked);
        setSaved(r.is_saved);
        setLikes(r.likes_count);
        setCompleted(r.is_completed);
      })
      .catch(() => {});
  }, [user, routeId]);

  async function toggleLike() {
    if (!user && !(await requireAuth("Log in to like routes you love."))) return;
    setPendingAction("like");
    const next = !liked;
    setLiked(next);
    setLikes((c) => c + (next ? 1 : -1));
    try {
      await (next ? likeRoute(routeId) : unlikeRoute(routeId));
    } catch {
      setLiked(!next);
      setLikes((c) => c + (next ? -1 : 1));
    } finally {
      setPendingAction(null);
    }
  }

  async function toggleSave() {
    if (!user && !(await requireAuth("Log in to save routes for later."))) return;
    setPendingAction("save");
    const next = !saved;
    setSaved(next);
    try {
      await (next ? saveRoute(routeId) : unsaveRoute(routeId));
    } catch {
      setSaved(!next);
    } finally {
      setPendingAction(null);
    }
  }

  async function toggleCompleted() {
    if (!user && !(await requireAuth("Log in to track routes you've completed."))) return;
    setPendingAction("complete");
    const next = !completed;
    setCompleted(next);
    try {
      await (next ? completeRoute(routeId) : uncompleteRoute(routeId));
    } catch {
      setCompleted(!next);
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <>
      <Button
        variant={liked ? "default" : "outline"}
        onClick={toggleLike}
        disabled={pendingAction !== null}
        aria-pressed={liked}
        aria-label={liked ? "Unlike this route" : "Like this route"}
      >
        {pendingAction === "like" ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Heart className={cn("h-4 w-4", liked && "fill-current")} aria-hidden="true" />
        )}
        {likes}
      </Button>
      <Button
        variant={completed ? "default" : "outline"}
        onClick={toggleCompleted}
        disabled={pendingAction !== null}
        aria-pressed={completed}
        aria-label={completed ? "Remove completion" : "Log completion of this route"}
        title="Log that you've completed this route"
      >
        {pendingAction === "complete" ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <CheckCircle2
            className={cn("h-4 w-4", completed && "fill-current")}
            aria-hidden="true"
          />
        )}
        {completed ? "Completed" : "Log completion"}
      </Button>
      <Button
        variant={saved ? "default" : "outline"}
        onClick={toggleSave}
        disabled={pendingAction !== null}
        aria-pressed={saved}
        aria-label={saved ? "Remove from saved" : "Save this route"}
      >
        {pendingAction === "save" ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Bookmark className={cn("h-4 w-4", saved && "fill-current")} aria-hidden="true" />
        )}
        {saved ? "Saved" : "Save"}
      </Button>
    </>
  );
}
