import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getUnreadCount } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { getBrandText } from "@/lib/theme";
import { tx } from "@/lib/i18n";

export function HeaderBell() {
  const { user } = useAuth();
  const router = useRouter();
  const [count, setCount] = useState(0);

  // Refresh the unread badge whenever the screen regains focus.
  useFocusEffect(
    useCallback(() => {
      if (!user) {
        setCount(0);
        return;
      }
      let active = true;
      getUnreadCount()
        .then((data) => {
          if (active) setCount(data.count);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [user]),
  );

  if (!user) return null;

  return (
    <Pressable accessibilityRole="button"
      onPress={() => router.push("/notifications")}
      style={styles.btn}
      accessibilityLabel={tx("Notifications", "Notificaciones")}
    >
      <Ionicons name="notifications-outline" size={24} color={getBrandText()} />
      {count > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count > 9 ? "9+" : count}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 48, height: 48, marginRight: 4, alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    backgroundColor: "#dc2626",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
