"use client";

import { PaginatedRouteList } from "@/components/route/PaginatedRouteList";
import { getUserRoutes } from "@/lib/api";

export function UserRoutesList({ username }: { username: string }) {
  return (
    <PaginatedRouteList
      fetchPage={(page) => getUserRoutes(username, page)}
      emptyText="No public routes yet."
    />
  );
}
