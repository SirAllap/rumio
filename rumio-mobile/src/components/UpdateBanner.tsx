import { Ionicons } from "@expo/vector-icons";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { APK_URL, dismissUpdate, useAppUpdate } from "@/lib/appUpdate";
import { tx } from "@/lib/i18n";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";

/** On Home, while there's a newer APK than the one installed. */
export function UpdateBanner() {
  if (!useAppUpdate()) return null;
  return (
    <View style={styles.box}>
      <Ionicons name="arrow-down-circle-outline" size={26} color={getBrandText()} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{tx("New version of Rumio", "Hay una versión nueva de Rumio")}</Text>
        <Text style={styles.sub}>{tx("It installs over this one and keeps everything.", "Se instala encima y no pierdes nada.")}</Text>
        <View style={styles.row}>
          <Pressable onPress={() => void Linking.openURL(APK_URL).catch(() => undefined)} style={styles.btn} accessibilityRole="button">
            <Text style={styles.go}>{tx("Download", "Descargar")}</Text>
          </Pressable>
          <Pressable onPress={dismissUpdate} style={styles.btn} accessibilityRole="button">
            <Text style={styles.later}>{tx("Not now", "Ahora no")}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", gap: spacing.md, backgroundColor: colors.primarySurface, borderRadius: radius.lg, padding: spacing.lg, paddingBottom: 4, marginBottom: spacing.xl },
  title: { fontSize: 16, fontWeight: "800", color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 2 },
  row: { flexDirection: "row", gap: spacing.xl },
  btn: { minHeight: 48, justifyContent: "center" },
  go: { fontSize: 15, fontWeight: "800", color: "#8e3a1f" },
  later: { fontSize: 15, fontWeight: "600", color: colors.textMuted },
});
