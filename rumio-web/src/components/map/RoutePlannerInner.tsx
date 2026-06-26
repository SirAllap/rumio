"use client";

import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  useMapEvents,
} from "react-leaflet";

import "leaflet/dist/leaflet.css";

function ClickCapture({ onAdd }: { onAdd: (lng: number, lat: number) => void }) {
  useMapEvents({
    click(e) {
      onAdd(e.latlng.lng, e.latlng.lat);
    },
  });
  return null;
}

export default function RoutePlannerInner({
  points,
  onAdd,
}: {
  points: [number, number][]; // [lng, lat]
  onAdd: (lng: number, lat: number) => void;
}) {
  const latlngs = points.map(([lng, lat]) => [lat, lng] as [number, number]);
  return (
    <MapContainer center={[40.4168, -3.7038]} zoom={6} scrollWheelZoom className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ClickCapture onAdd={onAdd} />
      {latlngs.length > 1 && (
        <Polyline positions={latlngs} pathOptions={{ color: "#15803d", weight: 4 }} />
      )}
      {latlngs.map((p, i) => (
        <CircleMarker
          key={i}
          center={p}
          radius={4}
          pathOptions={{ color: "#15803d", fillColor: "#22c55e", fillOpacity: 1 }}
        />
      ))}
    </MapContainer>
  );
}
