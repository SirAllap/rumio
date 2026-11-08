import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Marker } from "react-native-maps";

/**
 * A direction arrow on the map. On Android a marker with a custom view is
 * rasterised once; if that happens before the view has drawn, the marker shows
 * blank. So it tracks view changes for a moment after mounting and then stops
 * (tracking forever is expensive).
 */
export function ArrowMarker({
  latitude,
  longitude,
  bearing,
}: {
  latitude: number;
  longitude: number;
  bearing: number;
}) {
  const [track, setTrack] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTrack(false), 800);
    return () => clearTimeout(t);
  }, []);
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      rotation={bearing}
      flat
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={track}
      tappable={false}
    >
      <View style={styles.arrow}>
        <Ionicons name="caret-up" size={16} color="#fff" />
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  arrow: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#15803d",
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
});
