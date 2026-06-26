"use client";

import dynamic from "next/dynamic";

const Inner = dynamic(() => import("./RoutePlannerInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-muted text-sm text-muted-foreground">
      Loading map…
    </div>
  ),
});

export default function RoutePlanner(props: {
  points: [number, number][];
  onAdd: (lng: number, lat: number) => void;
}) {
  return <Inner {...props} />;
}
