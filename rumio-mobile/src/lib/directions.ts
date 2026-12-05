/**
 * "How to get there": open driving directions in the app the walker uses
 * (Settings → Para llegar en coche): Google Maps, Waze, or Android's own
 * chooser (a geo: link, which lists every maps/navigation app installed).
 */
import { Linking } from "react-native";

import { tx } from "./i18n";
import { getPrefs, type NavApp } from "./prefs";

export function directionsUrl(app: NavApp, lat: number, lng: number, placeId?: string): string {
  const ll = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  if (app === "waze") return `https://waze.com/ul?ll=${ll}&navigate=yes`;
  if (app === "ask") return `geo:${ll}?q=${ll}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving${placeId ? `&destination_place_id=${encodeURIComponent(placeId)}` : ""}`;
}

export function navAppLabel(app: NavApp): string {
  return app === "waze" ? "Waze" : app === "ask" ? tx("another app", "otra app") : "Google Maps";
}

/** Opens directions in the chosen app (default: the one in Settings); falls back to Google Maps on the web. */
export async function openDirections(lat: number, lng: number, opts: { app?: NavApp; placeId?: string } = {}): Promise<void> {
  const app = opts.app ?? getPrefs().navApp;
  try {
    await Linking.openURL(directionsUrl(app, lat, lng, opts.placeId));
  } catch {
    if (app !== "google") await Linking.openURL(directionsUrl("google", lat, lng, opts.placeId)).catch(() => undefined);
  }
}
