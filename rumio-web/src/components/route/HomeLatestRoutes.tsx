"use client";

import { PaginatedRouteList } from "@/components/route/PaginatedRouteList";
import { listRoutes } from "@/lib/api";

export function HomeLatestRoutes() {
  return (
    <PaginatedRouteList
      fetchPage={(page) => listRoutes({ page })}
      emptyText="No routes yet — be the first to add one."
    />
  );
}
