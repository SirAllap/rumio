"use client";

import { useEffect, useMemo } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import type { LatLngBoundsExpression, LatLngExpression } from "leaflet";

import type { TrackPing } from "@/lib/types";
import "leaflet/dist/leaflet.css";

function FitBounds({ bounds }: { bounds: LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds, { maxZoom: 16, padding: [24, 24] });
  }, [map, bounds]);
  return null;
}

export default function TrackMapInner({ pings }: { pings: TrackPing[] }) {
  // GeoJSON is [lng, lat]; Leaflet wants [lat, lng].
  const positions = useMemo<LatLngExpression[]>(
    () =>
      pings.map((p) => {
        const [lng, lat] = p.point.coordinates;
        return [lat, lng];
      }),
    [pings]
  );

  const bounds = useMemo<LatLngBoundsExpression | null>(() => {
    if (positions.length === 0) return null;
    const lats = positions.map((p) => (p as [number, number])[0]);
    const lngs = positions.map((p) => (p as [number, number])[1]);
    return [
      [Math.min(...lats), Math.min(...lngs)],
      [Math.max(...lats), Math.max(...lngs)],
    ];
  }, [positions]);

  if (!bounds) {
    return (
      <div className="flex h-full w-full items-center justify-center text-sm text-muted-foreground">
        Waiting for the first location…
      </div>
    );
  }

  const start = positions[0];
  const current = positions[positions.length - 1];

  return (
    <MapContainer bounds={bounds} scrollWheelZoom className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds bounds={bounds} />
      <Polyline positions={positions} pathOptions={{ color: "#15803d", weight: 4 }} />
      <CircleMarker
        center={start}
        radius={6}
        pathOptions={{ color: "#fff", fillColor: "#16a34a", fillOpacity: 1, weight: 2 }}
      >
        <Popup>Start</Popup>
      </CircleMarker>
      <CircleMarker
        center={current}
        radius={9}
        pathOptions={{ color: "#fff", fillColor: "#dc2626", fillOpacity: 1, weight: 3 }}
      >
        <Popup>Current position</Popup>
      </CircleMarker>
    </MapContainer>
  );
}
