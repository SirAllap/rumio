"use client";

import L from "leaflet";
import { useEffect } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";

import "leaflet/dist/leaflet.css";
import "leaflet.heat";

function HeatLayer({ points }: { points: [number, number, number][] }) {
  const map = useMap();
  useEffect(() => {
    // leaflet.heat augments L with heatLayer at runtime (no types).
    const layer = (L as unknown as {
      heatLayer: (pts: number[][], opts?: object) => L.Layer;
    }).heatLayer(points, { radius: 25, blur: 18, maxZoom: 12 });
    layer.addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, points]);
  return null;
}

export default function HeatmapInner({
  points,
}: {
  points: [number, number, number][];
}) {
  return (
    <MapContainer center={[40.4168, -3.7038]} zoom={6} scrollWheelZoom className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <HeatLayer points={points} />
    </MapContainer>
  );
}
