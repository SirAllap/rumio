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

import type { RouteDetail } from "@/lib/types";
import "leaflet/dist/leaflet.css";

// MapContainer applies `bounds` only on mount; re-fit imperatively when the
// bounds change so the view tracks a changed track (#156).
function FitBounds({ bounds }: { bounds: LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds);
  }, [map, bounds]);
  return null;
}

export default function RouteMapInner({ route }: { route: RouteDetail }) {
  // GeoJSON is [lng, lat]; Leaflet wants [lat, lng].
  const positions = useMemo<LatLngExpression[]>(
    () => route.path.coordinates.map(([lng, lat]) => [lat, lng]),
    [route.path.coordinates]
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

  const waypoints = route.waypoints ?? [];

  if (!bounds) {
    return (
      <div className="flex h-full w-full items-center justify-center text-sm text-muted-foreground">
        No track data to display.
      </div>
    );
  }

  return (
    <MapContainer bounds={bounds} scrollWheelZoom className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds bounds={bounds} />
      <Polyline positions={positions} pathOptions={{ color: "#15803d", weight: 4 }} />
      {positions.length > 0 && (
        <CircleMarker
          center={positions[0]}
          radius={7}
          pathOptions={{ color: "#fff", fillColor: "#16a34a", fillOpacity: 1, weight: 2 }}
        >
          <Popup>Start</Popup>
        </CircleMarker>
      )}
      {waypoints.map((wp) => {
        const [lng, lat] = wp.point.coordinates;
        return (
          <CircleMarker
            key={wp.id}
            center={[lat, lng]}
            radius={5}
            pathOptions={{ color: "#1d4ed8", fillColor: "#3b82f6", fillOpacity: 0.9 }}
          >
            <Popup>{wp.name}</Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
