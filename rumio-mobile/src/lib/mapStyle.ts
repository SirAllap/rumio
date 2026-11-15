import { darkFlag } from "./darkFlag";

/** Google Maps style used when dark mode is on (Android; iOS uses userInterfaceStyle). */
const DARK_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#16211b" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#98a69c" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#121614" }] },
  { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#394239" }] },
  { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#18271e" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#7b8a7f" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#173222" }] },
  { featureType: "poi.park", elementType: "labels.text.fill", stylers: [{ color: "#6fae85" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2b3730" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#1d2721" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#b3beb6" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3a4a40" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#1f2a24" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0e2433" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#5b8aa6" }] },
];

/** Spread onto a <MapView>: empty in light mode, dark style in dark mode. */
export function mapThemeProps(): {
  customMapStyle?: typeof DARK_MAP_STYLE;
  userInterfaceStyle?: "dark";
} {
  return darkFlag.dark ? { customMapStyle: DARK_MAP_STYLE, userInterfaceStyle: "dark" } : {};
}
