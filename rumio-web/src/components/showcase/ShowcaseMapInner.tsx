"use client";

import { Fragment, useEffect } from "react";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import L, { type LatLngBoundsExpression, type LatLngExpression } from "leaflet";
import "leaflet/dist/leaflet.css";

export interface MapRoute {
  id: number;
  n: number;
  title: string;
  href: string;
  start: [number, number] | null; // [lng, lat]
  path: [number, number][] | null; // [[lng, lat], ...]
}

function thin(path: [number, number][], max = 300): LatLngExpression[] {
  const step = Math.max(1, Math.floor(path.length / max));
  return path.filter((_, i) => i % step === 0 || i === path.length - 1).map(([lng, lat]) => [lat, lng]);
}

function Fit({ bounds }: { bounds: LatLngBoundsExpression | null }) {
  const map = useMap();
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
  }, [map, bounds]);
  return null;
}

export default function ShowcaseMapInner({ routes, numbered }: { routes: MapRoute[]; numbered: boolean }) {
  const pts: [number, number][] = [];
  for (const r of routes) {
    if (r.path) for (const [lng, lat] of r.path) pts.push([lat, lng]);
    else if (r.start) pts.push([r.start[1], r.start[0]]);
  }
  const bounds: LatLngBoundsExpression | null = pts.length ? L.latLngBounds(pts) : null;
  return (
    <MapContainer
      center={[37.2, -4.6]}
      zoom={7}
      scrollWheelZoom={false}
      style={{ width: "100%", height: "100%" }}
      attributionControl
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Fit bounds={bounds} />
      {routes.map((r) => (
        <Fragment key={r.id}>
          {r.path && <Polyline positions={thin(r.path)} pathOptions={{ color: "#22201d", weight: 3.5, opacity: 0.8 }} />}
          {r.start && (
            <Marker
              position={[r.start[1], r.start[0]]}
              icon={L.divIcon({
                className: "",
                html: `<span class="pinnum">${numbered ? r.n : ""}</span>`,
                iconSize: [26, 26],
                iconAnchor: [13, 13],
              })}
              eventHandlers={{ click: () => (window.location.href = r.href) }}
              keyboard
              title={r.title}
            >
              <Tooltip direction="top" offset={[0, -12]}>
                {r.title}
              </Tooltip>
            </Marker>
          )}
        </Fragment>
      ))}
    </MapContainer>
  );
}
