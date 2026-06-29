"use client";

import dynamic from "next/dynamic";

// Lazy-load the recharts-backed chart so the large recharts bundle is only
// fetched when this below-the-fold chart actually renders, keeping it out of
// the initial route-page JS (#157). ssr:false avoids shipping recharts in the
// server-rendered HTML; a lightweight placeholder reserves the box height.
export const ElevationChart = dynamic(
  () => import("./ElevationChart").then((m) => m.ElevationChart),
  {
    ssr: false,
    loading: () => <div className="h-56 w-full animate-pulse rounded-md bg-muted" />,
  }
);
