import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet } from "react-native";
import { tx } from "@/lib/i18n";

/** Header button that opens the community heatmap. */
export function HeaderMapButton() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push("/heatmap")}
      style={styles.btn}
      accessibilityLabel={tx("Open heatmap", "Abrir mapa de calor")}
      accessibilityRole="button"
    >
      <Ionicons name="flame-outline" size={24} color="#bf4e2a" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { marginLeft: 16, padding: 2 },
});
