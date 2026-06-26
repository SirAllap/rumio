"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { PaginatedRouteList } from "@/components/route/PaginatedRouteList";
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
        emptyText="You haven't saved any routes yet."
      />
    </div>
  );
}
