import { useEffect, useSyncExternalStore } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useOffline } from "@/lib/connectivity";
import { tx } from "@/lib/i18n";
import { useServerSlow } from "@/lib/netActivity";
import { colors, spacing } from "@/lib/theme";

// Screens that already say the server is waking (Explore's banner) hide the bar,
// so the same message doesn't show twice and cover the content.
let hidden = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** While ``active``, the app-wide "connecting" bar stays hidden. */
export function useHideServerWakeBar(active: boolean) {
  useEffect(() => {
    if (!active) return;
    hidden += 1;
    listeners.forEach((fn) => fn());
    return () => {
      hidden -= 1;
      listeners.forEach((fn) => fn());
    };
  }, [active]);
}

/**
 * App-wide bar shown while any request to the server is taking long (the free
 * server sleeps and needs up to a minute to wake). It tells the user their tap
 * is being handled so they don't tap again. Doesn't block touches.
 */
export function ServerWakeBar() {
  const slow = useServerSlow();
  const offline = useOffline();
  const insets = useSafeAreaInsets();
  const suppressed = useSyncExternalStore(subscribe, () => hidden > 0);
  if ((!slow && !offline) || suppressed) return null;
  if (offline) {
    return (
      <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 72 }]}>
        <View style={[styles.bar, styles.offline]} accessibilityLiveRegion="polite">
          <Text style={styles.text}>
            {tx(
              "No connection — showing what's saved on your phone.",
              "Sin conexión: mostrando lo guardado en el móvil."
            )}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 72 }]}>
      <View style={styles.bar} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={colors.white} />
        <Text style={styles.text}>
          {tx(
            "Connecting to the server… it can take up to a minute after a while unused.",
            "Conectando con el servidor… si llevaba rato sin usarse puede tardar hasta un minuto."
          )}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.lg, right: spacing.lg, alignItems: "center" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 14,
    backgroundColor: "rgba(17,24,39,0.92)",
  },
  offline: { paddingVertical: spacing.sm, backgroundColor: "rgba(17,24,39,0.8)" },
  text: { color: colors.white, fontSize: 13, fontWeight: "600", flexShrink: 1 },
});
