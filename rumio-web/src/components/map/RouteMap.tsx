"use client";

import dynamic from "next/dynamic";

import type { RouteDetail } from "@/lib/types";

const Inner = dynamic(() => import("./RouteMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-muted text-sm text-muted-foreground">
      Loading map…
    </div>
  ),
});

export default function RouteMap({ route }: { route: RouteDetail }) {
  return <Inner route={route} />;
}
