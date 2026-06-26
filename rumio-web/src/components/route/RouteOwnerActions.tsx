"use client";

import Link from "next/link";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export function RouteOwnerActions({
  routeId,
  owner,
}: {
  routeId: number;
  owner: string;
}) {
  const { user } = useAuth();
  if (!user || user.username !== owner) return null;
  return (
    <Link href={`/routes/${routeId}/edit`}>
      <Button variant="outline" size="sm">
        <Pencil className="h-4 w-4" /> Edit
      </Button>
    </Link>
  );
}
