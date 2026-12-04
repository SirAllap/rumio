import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Marker } from "react-native-maps";

type MarkerTap = (e: { stopPropagation?: () => void }) => void;

/**
 * Small round marker in the app's colours (Google's default pins are big,
 * stand up from the point and hide the numbered points next to them).
 */
function RoundMarker({
  latitude,
  longitude,
  title,
  description,
  onPress,
  zIndex,
  children,
}: {
  latitude: number;
  longitude: number;
  title?: string;
  description?: string;
  onPress?: MarkerTap;
  zIndex: number;
  children: ReactNode;
}) {
  // Android rasterises custom markers once: track changes briefly (see ArrowMarker).
  const [track, setTrack] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTrack(false), 900);
    return () => clearTimeout(t);
  }, []);
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={track}
      title={title}
      description={description}
      onPress={onPress}
      zIndex={zIndex}
    >
      <View style={styles.wrap}>{children}</View>
    </Marker>
  );
}

export type EndKind = "start" | "finish" | "startFinish" | "turn";

const END_ICON: Record<EndKind, keyof typeof Ionicons.glyphMap> = {
  start: "play",
  finish: "flag",
  startFinish: "flag",
  turn: "return-up-back",
};

/** Start, finish and turn-around point of a route. */
export function EndMarker({
  kind,
  latitude,
  longitude,
  title,
  description,
  onPress,
}: {
  kind: EndKind;
  latitude: number;
  longitude: number;
  title?: string;
  description?: string;
  onPress?: MarkerTap;
}) {
  const turn = kind === "turn";
  return (
    <RoundMarker
      latitude={latitude}
      longitude={longitude}
      title={title}
      description={description}
      onPress={onPress}
      // Under the numbered points: those carry the information.
      zIndex={4}
    >
      <View style={[styles.dot, turn ? styles.turn : styles.end]}>
        <Ionicons name={END_ICON[kind]} size={12} color={turn ? "#bf4e2a" : "#f6f1e9"} />
      </View>
    </RoundMarker>
  );
}

/** Where a photo was taken (amber while it's still only on this phone). */
export function PhotoPinMarker({
  latitude,
  longitude,
  pending,
  title,
  description,
  onPress,
}: {
  latitude: number;
  longitude: number;
  pending: boolean;
  title?: string;
  description?: string;
  onPress?: MarkerTap;
}) {
  return (
    <RoundMarker
      latitude={latitude}
      longitude={longitude}
      title={title}
      description={description}
      onPress={onPress}
      zIndex={5}
    >
      <View style={[styles.dot, styles.photo, pending && styles.photoPending]}>
        <Ionicons name="camera" size={12} color={pending ? "#fff" : "#bf4e2a"} />
      </View>
    </RoundMarker>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  end: { backgroundColor: "#22201d", borderColor: "#fff" },
  turn: { backgroundColor: "#f6f1e9", borderColor: "#bf4e2a" },
  photo: { backgroundColor: "#fff", borderColor: "#bf4e2a" },
  photoPending: { backgroundColor: "#c98a06", borderColor: "#fff" },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#f59e0b", borderColor: "#fff" },
  numText: { color: "#fff", fontWeight: "900", fontSize: 12 },
  mine: { backgroundColor: "#7c4d8f", borderColor: "#fff" },
});

/** A numbered point of interest (same look as the route page's). */
export function NumMarker({
  latitude,
  longitude,
  num,
  title,
  description,
}: {
  latitude: number;
  longitude: number;
  num: number;
  title?: string;
  description?: string;
}) {
  return (
    <RoundMarker latitude={latitude} longitude={longitude} title={title} description={description} zIndex={6}>
      <View style={[styles.dot, styles.num]}>
        <Text style={styles.numText}>{num}</Text>
      </View>
    </RoundMarker>
  );
}

/** A point you saved yourself while walking. */
export function MyPoiMarker({
  latitude,
  longitude,
  title,
  description,
}: {
  latitude: number;
  longitude: number;
  title?: string;
  description?: string;
}) {
  return (
    <RoundMarker latitude={latitude} longitude={longitude} title={title} description={description} zIndex={6}>
      <View style={[styles.dot, styles.mine]}>
        <Ionicons name="bookmark" size={11} color="#fff" />
      </View>
    </RoundMarker>
  );
}
