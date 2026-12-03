import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { tx, useLang } from "@/lib/i18n";
import { MAP_LAYERS, useMapLayer, type MapLayer } from "@/lib/mapLayer";
import { updatePrefs } from "@/lib/prefs";
import { colors, radius, shadows } from "@/lib/theme";

const ICONS: Record<MapLayer, keyof typeof Ionicons.glyphMap> = {
  standard: "map-outline",
  terrain: "trail-sign-outline",
  satellite: "earth-outline",
};

function label(l: MapLayer): string {
  if (l === "terrain") return tx("Terrain", "Relieve");
  if (l === "satellite") return tx("Satellite", "Satélite");
  return tx("Map", "Mapa");
}

/**
 * Floating "layers" button for a map: tap to pick Map / Terrain / Satellite.
 * The choice is saved and applies to every map in the app. Position it with
 * `style` (it is absolutely positioned by the caller).
 */
export function MapLayerButton({ style }: { style?: StyleProp<ViewStyle> }) {
  useLang();
  const layer = useMapLayer();
  const [open, setOpen] = useState(false);

  function pick(l: MapLayer) {
    updatePrefs({ mapLayer: l });
    setOpen(false);
  }

  return (
    <View style={[styles.wrap, style]} pointerEvents="box-none">
      {open ? (
        <View style={styles.menu}>
          {MAP_LAYERS.map((l) => {
            const active = l === layer;
            return (
              <Pressable
                key={l}
                onPress={() => pick(l)}
                style={[styles.option, active && styles.optionActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Ionicons name={ICONS[l]} size={16} color={active ? colors.white : colors.primary} />
                <Text style={[styles.optionText, active && styles.optionTextActive]}>{label(l)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Pressable
          onPress={() => setOpen(true)}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={tx("Map layer", "Capa del mapa")}
        >
          <Ionicons name="layers-outline" size={22} color={colors.primary} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", alignItems: "flex-end" },
  btn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  menu: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...shadows.card,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  optionActive: { backgroundColor: colors.primary },
  optionText: { fontSize: 13, fontWeight: "700", color: colors.primary },
  optionTextActive: { color: colors.white },
});
