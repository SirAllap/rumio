"use client";

import dynamic from "next/dynamic";

const Inner = dynamic(() => import("./HeatmapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-muted text-sm text-muted-foreground">
      Loading map…
    </div>
  ),
});

export default function Heatmap({ points }: { points: [number, number, number][] }) {
  return <Inner points={points} />;
}
