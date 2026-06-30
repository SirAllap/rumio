"use client";

import Link from "next/link";
import { useEffect } from "react";
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";

import type { RouteListItem } from "@/lib/types";
import { formatDistance, formatElevation } from "@/lib/utils";
import "leaflet/dist/leaflet.css";

function LocateControl() {
  const map = useMap();

  function locate() {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => map.setView([pos.coords.latitude, pos.coords.longitude], 13),
      () => {
        /* permission denied or unavailable — no-op */
      }
    );
  }

  return (
    <div className="leaflet-top leaflet-right">
      <div className="leaflet-control leaflet-bar">
        {/* A real button (not an anchor) — it performs an action, not
            navigation. Inline styles replicate Leaflet's default `.leaflet-bar a`
            sizing/colours so the control looks unchanged. */}
        <button
          type="button"
          title="Center on my location"
          aria-label="Center on my location"
          onClick={() => locate()}
          style={{
            display: "block",
            width: 26,
            height: 26,
            fontSize: 18,
            lineHeight: "26px",
            textAlign: "center",
            background: "#fff",
            color: "#000",
            border: "none",
            cursor: "pointer",
          }}
        >
          ◎
        </button>
      </div>
    </div>
  );
}

interface Props {
  routes: RouteListItem[];
  center?: [number, number];
  zoom?: number;
  onBoundsChange?: (bbox: string) => void;
  className?: string;
}

// MapContainer applies center/zoom only on mount; re-apply them imperatively
// when the props change so the view re-centers on later updates (#156).
function ViewUpdater({
  center,
  zoom,
}: {
  center: [number, number];
  zoom: number;
}) {
  const map = useMap();
  const [lat, lng] = center;
  // Depend on primitive values so a fresh array literal with identical
  // coordinates doesn't re-fire setView on every render.
  useEffect(() => {
    map.setView([lat, lng], zoom);
  }, [map, lat, lng, zoom]);
  return null;
}

function BoundsWatcher({ onChange }: { onChange: (bbox: string) => void }) {
  const map = useMapEvents({
    moveend() {
      const b = map.getBounds();
      onChange(
        [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
          .map((n) => n.toFixed(5))
          .join(",")
      );
    },
  });
  return null;
}

export default function RoutesMapInner({
  routes,
  center = [40.4168, -3.7038], // Madrid fallback
  zoom = 6,
  onBoundsChange,
}: Props) {
  return (
    <MapContainer center={center} zoom={zoom} scrollWheelZoom className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ViewUpdater center={center} zoom={zoom} />
      <LocateControl />
      {onBoundsChange && <BoundsWatcher onChange={onBoundsChange} />}
      {routes.map((route) => {
        if (!route.start_point) return null;
        const [lng, lat] = route.start_point.coordinates;
        return (
          <CircleMarker
            key={route.id}
            center={[lat, lng]}
            radius={8}
            pathOptions={{
              color: "#15803d",
              fillColor: "#22c55e",
              fillOpacity: 0.85,
            }}
          >
            <Popup>
              <Link href={`/routes/${route.id}`} className="font-medium text-primary">
                {route.title}
              </Link>
              <div className="text-xs text-muted-foreground">
                {formatDistance(route.distance_km)} · {formatElevation(route.elevation_gain_m)} D+
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
