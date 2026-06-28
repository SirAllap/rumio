"use client";

import { useState } from "react";

import { PaginatedRouteList } from "@/components/route/PaginatedRouteList";
import { getUserCompleted, getUserRoutes } from "@/lib/api";
import { cn } from "@/lib/utils";

type Tab = "routes" | "completed";

export function ProfileRouteTabs({ username }: { username: string }) {
  const [tab, setTab] = useState<Tab>("routes");

  return (
    <div>
      <div className="mb-4 flex gap-2 border-b">
        {(["routes", "completed"] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium capitalize",
              tab === t
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "routes" ? (
        <PaginatedRouteList
          key="routes"
          fetchPage={(page) => getUserRoutes(username, page)}
          emptyText="No public routes yet."
        />
      ) : (
        <PaginatedRouteList
          key="completed"
          fetchPage={(page) => getUserCompleted(username, page)}
          emptyText="No completed routes logged yet."
        />
      )}
    </div>
  );
}
