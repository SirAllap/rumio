import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Marker } from "react-native-maps";

import type { ViewerPhoto } from "@/components/PhotoViewer";
import { getLanguage, tx } from "@/lib/i18n";
import { fetchGooglePlace, fetchGooglePlacePhotos, GOOGLE_PHOTOS_ENABLED, type GooglePlace, photoCount, photoCredit, poiPhotos } from "@/lib/poiPhotos";
import { colors } from "@/lib/theme";
import type { Waypoint, WaypointPhoto } from "@/lib/types";

// Google photos of a place, kept for this app session only (Google's terms).
const sessionGoogle = new Map<string, WaypointPhoto[]>();

/** Every point's photos, with Google's added once they arrive. */
export function usePoiPhotos(waypoints: Waypoint[]): Record<number, WaypointPhoto[]> {
  const [google, setGoogle] = useState<Record<string, WaypointPhoto[]>>(() => {
    const out: Record<string, WaypointPhoto[]> = {};
    for (const [k, v] of sessionGoogle) out[k] = v;
    return out;
  });
  const ids = waypoints
    .map((w) => w.google_place_id || "")
    .filter(Boolean)
    .join(",");
  useEffect(() => {
    if (!GOOGLE_PHOTOS_ENABLED || !ids) return;
    let alive = true;
    for (const pid of new Set(ids.split(","))) {
      if (sessionGoogle.has(pid)) continue;
      void fetchGooglePlacePhotos(pid).then((photos) => {
        sessionGoogle.set(pid, photos);
        if (alive) setGoogle((cur) => ({ ...cur, [pid]: photos }));
      });
    }
    return () => {
      alive = false;
    };
  }, [ids]);
  return useMemo(() => {
    const out: Record<number, WaypointPhoto[]> = {};
    for (const w of waypoints) out[w.id] = poiPhotos(w, w.google_place_id ? google[w.google_place_id] : undefined);
    return out;
  }, [waypoints, google]);
}

// Google's own places tapped on the map, kept for this app session only.
const sessionPlaces = new Map<string, GooglePlace>();

/** Details of a Google Maps place tapped on the map (undefined while loading). */
export function useGooglePlace(placeId: string | undefined, name: string): GooglePlace | undefined {
  const [got, setGot] = useState<GooglePlace | undefined>(undefined);
  useEffect(() => {
    if (!placeId || sessionPlaces.has(placeId)) return;
    let alive = true;
    void fetchGooglePlace(placeId, name, getLanguage()).then((p) => {
      sessionPlaces.set(placeId, p);
      if (alive) setGot(p);
    });
    return () => {
      alive = false;
    };
    // The name is only a fallback for the same place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeId]);
  if (!placeId) return undefined;
  return sessionPlaces.get(placeId) ?? (got?.id === placeId ? got : undefined);
}

/** The point's photos for the full-screen viewer, captioned and credited. */
export function toViewer(name: string, photos: WaypointPhoto[]): ViewerPhoto[] {
  return photos.map((p, i) => ({
    key: `${i}-${p.url}`,
    uri: p.url,
    caption: name,
    credit: photoCredit(p),
    creditUrl: p.page || undefined,
  }));
}

/** Square thumbnail with a "3" badge, for the points list. */
export function PoiThumb({ photos, onOpen }: { photos: WaypointPhoto[]; onOpen: (i: number) => void }) {
  if (!photos.length) return null;
  return (
    <Pressable
      onPress={() => onOpen(0)}
      accessibilityRole="button"
      accessibilityLabel={tx(`See ${photoCount(photos.length)}`, `Ver ${photoCount(photos.length)}`)}
    >
      <Image source={{ uri: photos[0].thumb }} style={styles.thumb} contentFit="cover" transition={150} />
      <View style={styles.badge}>
        <Ionicons name="images" size={11} color="#fff" />
        <Text style={styles.badgeText}>{photos.length}</Text>
      </View>
    </Pressable>
  );
}

/** Row of thumbnails for the map card; the last one says "+N" if there are more. */
export function PoiPhotoStrip({ photos, onOpen }: { photos: WaypointPhoto[]; onOpen: (i: number) => void }) {
  if (!photos.length) return null;
  const shown = photos.slice(0, 4);
  const more = photos.length - shown.length;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
      {shown.map((p, i) => (
        <Pressable
          key={p.url}
          onPress={() => onOpen(i)}
          accessibilityRole="imagebutton"
          accessibilityLabel={tx(`Photo ${i + 1}`, `Foto ${i + 1}`)}
        >
          <Image source={{ uri: p.thumb }} style={styles.stripImg} contentFit="cover" transition={150} />
          {more > 0 && i === shown.length - 1 && (
            <View style={styles.more}>
              <Text style={styles.moreText}>+{more}</Text>
            </View>
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Numbered map pin (same number as the list), with a camera when it has photos. */
export function PoiMarker({
  waypoint,
  num,
  hasPhotos,
  callout,
  onPress,
}: {
  waypoint: Waypoint;
  num: number;
  hasPhotos: boolean;
  callout: boolean;
  onPress?: () => void;
}) {
  // Android rasterises custom markers once: track changes briefly (see
  // ArrowMarker). The parent remounts it (key) when its photos arrive.
  const [track, setTrack] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTrack(false), 900);
    return () => clearTimeout(t);
  }, []);
  const [lng, lat] = waypoint.point.coordinates;
  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lng }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={track}
      // Above the start/finish and photo markers.
      zIndex={6}
      title={callout ? waypoint.name : undefined}
      description={callout ? waypoint.description || undefined : undefined}
      onPress={
        onPress
          ? (e: { stopPropagation?: () => void }) => {
              e.stopPropagation?.();
              onPress();
            }
          : undefined
      }
    >
      {/* Room around the pin so Android doesn't crop the camera badge. */}
      <View style={styles.pinWrap}>
        <View style={styles.pin}>
          <Text style={styles.pinText}>{num}</Text>
        </View>
        {hasPhotos && (
          <View style={styles.pinCam}>
            <Ionicons name="camera" size={10} color={colors.text} />
          </View>
        )}
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: "#eae2d5" },
  badge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(34,32,29,0.78)",
  },
  badgeText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  strip: { gap: 8, paddingVertical: 2 },
  stripImg: { width: 96, height: 72, borderRadius: 10, backgroundColor: "#eae2d5" },
  more: {
    ...StyleSheet.absoluteFill,
    borderRadius: 10,
    backgroundColor: "rgba(34,32,29,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: { color: "#fff", fontSize: 18, fontWeight: "900" },
  pinWrap: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  pin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#f59e0b",
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  pinText: { color: "#fff", fontWeight: "900", fontSize: 13 },
  pinCam: {
    position: "absolute",
    right: 1,
    top: 1,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#f59e0b",
  },
});
