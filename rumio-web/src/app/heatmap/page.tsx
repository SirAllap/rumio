"use client";

import { useEffect, useState } from "react";

import Heatmap from "@/components/map/Heatmap";
import { getHeatmap } from "@/lib/api";

export default function HeatmapPage() {
  const [points, setPoints] = useState<[number, number, number][]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getHeatmap()
      .then(setPoints)
      .catch(() => setPoints([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="container py-6">
      <h1 className="mb-1 text-2xl font-semibold">Popular zones</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        {loading ? "Loading…" : `Heatmap of ${points.length} route start points.`}
      </p>
      <div className="h-[600px] overflow-hidden rounded-lg border">
        <Heatmap points={points} />
      </div>
    </div>
  );
}
