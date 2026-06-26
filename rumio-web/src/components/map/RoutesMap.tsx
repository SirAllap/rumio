"use client";

import dynamic from "next/dynamic";

import type { RouteListItem } from "@/lib/types";

const Inner = dynamic(() => import("./RoutesMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-muted text-sm text-muted-foreground">
      Loading map…
    </div>
  ),
});

interface Props {
  routes: RouteListItem[];
  center?: [number, number];
  zoom?: number;
  onBoundsChange?: (bbox: string) => void;
}

export default function RoutesMap(props: Props) {
  return <Inner {...props} />;
}
