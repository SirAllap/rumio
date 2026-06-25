"use client";

import Link from "next/link";
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMapEvents,
} from "react-leaflet";

import type { RouteListItem } from "@/lib/types";
import "leaflet/dist/leaflet.css";

interface Props {
  routes: RouteListItem[];
  center?: [number, number];
  zoom?: number;
  onBoundsChange?: (bbox: string) => void;
  className?: string;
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
                {route.distance_km} km · {route.elevation_gain_m} m D+
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
