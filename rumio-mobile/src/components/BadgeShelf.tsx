import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { getUserBadges, peek } from "@/lib/api";
import type { UserBadges } from "@/lib/types";
import { tx } from "@/lib/i18n";

export function BadgeShelf({ username }: { username: string }) {
  const [data, setData] = useState<UserBadges | null>(() => peek(() => getUserBadges(username)) ?? null);

  useEffect(() => {
    let active = true;
    getUserBadges(username)
      .then((d) => active && setData(d))
      .catch(() => undefined); // keep the last-seen badges
    return () => {
      active = false;
    };
  }, [username]);

  if (!data || data.earned_count === 0) return null;

  const earned = data.badges.filter((b) => b.earned);

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>
        {tx(`Achievements: ${data.earned_count} of ${data.total_count}`, `Logros: ${data.earned_count} de ${data.total_count}`)}
      </Text>
      <View style={styles.row}>
        {earned.map((b) => (
          <View key={b.slug} style={styles.badge}>
            <Text style={styles.icon}>{b.icon}</Text>
            <Text style={styles.name}>{b.name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch", marginTop: 14 },
  title: { fontSize: 20, fontWeight: "800", color: "#22201d", marginBottom: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#efc9b5",
    backgroundColor: "#fbf1ea",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  icon: { fontSize: 15 },
  name: { fontSize: 13, fontWeight: "600", color: "#22201d" },
});
