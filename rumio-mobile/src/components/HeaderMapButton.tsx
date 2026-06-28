import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet } from "react-native";

/** Header button that opens the community heatmap. */
export function HeaderMapButton() {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push("/heatmap")}
      style={styles.btn}
      accessibilityLabel="Open heatmap"
      accessibilityRole="button"
    >
      <Ionicons name="flame-outline" size={24} color="#15803d" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { marginLeft: 16, padding: 2 },
});
