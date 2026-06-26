"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bookmark } from "lucide-react";

import { Button } from "@/components/ui/button";
import { saveRoute, unsaveRoute } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export function SaveButton({
  routeId,
  initialSaved,
}: {
  routeId: number;
  initialSaved: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [saved, setSaved] = useState(initialSaved);
  const [pending, setPending] = useState(false);

  async function toggle() {
    if (!user) {
      router.push("/login");
      return;
    }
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
    <Button variant={saved ? "default" : "outline"} onClick={toggle} disabled={pending}>
      <Bookmark className={cn("h-4 w-4", saved && "fill-current")} />
      {saved ? "Saved" : "Save"}
    </Button>
  );
}
