"use client";

import dynamic from "next/dynamic";

import type { TrackPing } from "@/lib/types";

const Inner = dynamic(() => import("./TrackMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-muted text-sm text-muted-foreground">
      Loading map…
    </div>
  ),
});

export default function TrackMap({ pings }: { pings: TrackPing[] }) {
  return <Inner pings={pings} />;
}
