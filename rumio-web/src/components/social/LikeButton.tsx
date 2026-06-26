"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Heart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { likeRoute, unlikeRoute } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export function LikeButton({
  routeId,
  initialCount,
  initialLiked,
}: {
  routeId: number;
  initialCount: number;
  initialLiked: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialCount);
  const [pending, setPending] = useState(false);

  async function toggle() {
    if (!user) {
      router.push("/login");
      return;
    }
    setPending(true);
    const next = !liked;
    setLiked(next);
    setCount((c) => c + (next ? 1 : -1));
    try {
      await (next ? likeRoute(routeId) : unlikeRoute(routeId));
    } catch {
      // Revert on failure.
      setLiked(!next);
      setCount((c) => c + (next ? -1 : 1));
    } finally {
      setPending(false);
    }
  }

  return (
    <Button variant={liked ? "default" : "outline"} onClick={toggle} disabled={pending}>
      <Heart className={cn("h-4 w-4", liked && "fill-current")} />
      {count}
    </Button>
  );
}
