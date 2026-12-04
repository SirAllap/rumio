import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useState, type RefObject } from "react";
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import type MapView from "react-native-maps";

import { tx } from "@/lib/i18n";
import { colors } from "@/lib/theme";

/**
 * "Where am I" button in the app's style (replaces Google's grey square, which
 * also ended up under the status bar). Centres the map on you.
 */
export function LocateButton({
  mapRef,
  style,
}: {
  mapRef: RefObject<MapView | null>;
  style?: StyleProp<ViewStyle>;
}) {
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);

  async function locate() {
    if (busy) return;
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setDenied(true);
        return;
      }
      setDenied(false);
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: 60_000 }).catch(() => null)) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      mapRef.current?.animateCamera(
        { center: { latitude: pos.coords.latitude, longitude: pos.coords.longitude }, zoom: 16 },
        { duration: 500 },
      );
    } catch {
      // No fix right now: leave the map where it is.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      onPress={locate}
      style={({ pressed }) => [styles.btn, pressed && styles.pressed, style]}
      accessibilityRole="button"
      accessibilityLabel={tx("Show where I am", "Ver dónde estoy")}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Ionicons name={denied ? "navigate-circle-outline" : "locate"} size={22} color={colors.primary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  pressed: { opacity: 0.7 },
});
