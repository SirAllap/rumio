"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { PaginatedRouteList } from "@/components/route/PaginatedRouteList";
import { Button } from "@/components/ui/button";
import { getSaved } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SavedPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/saved");
  }, [loading, user, router]);

  if (loading || !user) return null;

  return (
    <div className="container py-8">
      <h1 className="mb-4 text-2xl font-semibold">Saved routes</h1>
      <PaginatedRouteList
        fetchPage={(page) => getSaved(page)}
        emptyNode={
          <div>
            <p className="mb-3 text-muted-foreground">You haven&apos;t saved any routes yet.</p>
            <Link href="/explore">
              <Button variant="outline">Explore routes</Button>
            </Link>
          </div>
        }
      />
    </div>
  );
}
