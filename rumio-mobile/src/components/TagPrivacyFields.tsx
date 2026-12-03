import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { ROUTE_TAGS } from "@/lib/types";
import { tx } from "@/lib/i18n";

/**
 * Tag multi-select + public/private toggle, shared by the record and planner
 * create flows so both expose the same metadata at creation time.
 */
export function TagPrivacyFields({
  tags,
  onToggleTag,
  isPublic,
  onChangePublic,
}: {
  tags: string[];
  onToggleTag: (slug: string) => void;
  isPublic: boolean;
  onChangePublic: (value: boolean) => void;
}) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{tx("Tags", "Etiquetas")}</Text>
      <View style={styles.chips}>
        {Object.entries(ROUTE_TAGS).map(([slug, label]) => {
          const on = tags.includes(slug);
          return (
            <Pressable
              key={slug}
              onPress={() => onToggleTag(slug)}
              style={[styles.chip, on && styles.chipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tx(`Tag: ${label}`, `Etiqueta: ${label}`)}
            >
              <Text style={[styles.chipText, on && styles.chipTextActive]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.publicRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{tx("Public", "Pública")}</Text>
          <Text style={styles.hint}>
            {isPublic
              ? tx("Anyone can discover this route.", "Cualquiera puede encontrar esta ruta.")
              : tx("Only you can see this route.", "Solo tú puedes verla.")}
          </Text>
        </View>
        <Switch
          value={isPublic}
          onValueChange={onChangePublic}
          accessibilityLabel={tx("Public route", "Ruta pública")}
          trackColor={{ true: "#15803d" }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontSize: 13, fontWeight: "700", color: "#111827" },
  hint: { fontSize: 12, color: "#6b7280", marginTop: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d1d5db",
  },
  chipActive: { backgroundColor: "#dcfce7", borderColor: "#15803d" },
  chipText: { color: "#4b5563", fontSize: 13 },
  chipTextActive: { color: "#15803d", fontWeight: "700" },
  publicRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 },
});
