import { useSyncExternalStore } from "react";

/**
 * Base map layer for every map in the app, as a tiny observable store (no
 * dependencies, like darkFlag). prefs.ts sets it from the saved preference;
 * maps read it with `useMapLayer()` and switch at once when it changes.
 *
 * - standard: Google's default map (dark-styled in dark mode).
 * - terrain:  relief shading + contour lines — reads the mountain at a glance.
 * - satellite: aerial imagery with place names (Google "hybrid").
 */
export type MapLayer = "standard" | "terrain" | "satellite";

export const MAP_LAYERS: MapLayer[] = ["standard", "terrain", "satellite"];

let layer: MapLayer = "standard";
const listeners = new Set<() => void>();

export function getMapLayer(): MapLayer {
  return layer;
}

export function setMapLayerValue(value: MapLayer): void {
  if (layer === value) return;
  layer = value;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useMapLayer(): MapLayer {
  return useSyncExternalStore(subscribe, getMapLayer, getMapLayer);
}

/** react-native-maps `mapType` for a layer. */
export function googleMapType(value: MapLayer): "standard" | "terrain" | "hybrid" {
  return value === "satellite" ? "hybrid" : value;
}

export function parseMapLayer(raw: unknown): MapLayer {
  return raw === "terrain" || raw === "satellite" ? raw : "standard";
}
