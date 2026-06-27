import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { errorMessage, joinChallenge, listChallenges } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTIVITY_LABELS, type Challenge } from "@/lib/types";

export default function ChallengesScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      listChallenges()
        .then((d) => setChallenges(d.results))
        .catch(() => setChallenges([]))
        .finally(() => setLoading(false));
    }, [])
  );

  async function join(id: number) {
    if (!user) {
      router.push("/login");
      return;
    }
    setJoining(id);
    try {
      await joinChallenge(id);
      setChallenges((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, joined: true, participants_count: c.participants_count + 1 }
            : c
        )
      );
    } catch (e) {
      Alert.alert("Error", errorMessage(e, "Could not join the challenge."));
    } finally {
      setJoining(null);
    }
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;

  return (
    <FlatList
      style={styles.container}
      data={challenges}
      keyExtractor={(c) => String(c.id)}
      contentContainerStyle={{ padding: 12 }}
      ListEmptyComponent={<Text style={styles.empty}>No challenges right now.</Text>}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.title}>{item.title}</Text>
          {!!item.activity_type && (
            <Text style={styles.meta}>
              {ACTIVITY_LABELS[item.activity_type] ?? item.activity_type} · goal {item.target_count}
            </Text>
          )}
          {!!item.description && <Text style={styles.desc}>{item.description}</Text>}
          <Text style={styles.meta}>
            {item.start_date} → {item.end_date} · {item.participants_count} joined
          </Text>
          <Pressable
            style={[styles.btn, item.joined && styles.btnJoined]}
            onPress={() => join(item.id)}
            disabled={item.joined || joining === item.id}
          >
            <Text style={[styles.btnText, item.joined && styles.btnTextJoined]}>
              {item.joined
                ? "Joined"
                : joining === item.id
                  ? "Joining…"
                  : "Join challenge"}
            </Text>
          </Pressable>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 14,
    marginBottom: 12,
    gap: 4,
  },
  title: { fontSize: 16, fontWeight: "700", color: "#111827" },
  meta: { fontSize: 12, color: "#6b7280" },
  desc: { fontSize: 14, color: "#374151" },
  btn: {
    marginTop: 8,
    backgroundColor: "#15803d",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnJoined: { backgroundColor: "#dcfce7" },
  btnText: { color: "#fff", fontWeight: "700" },
  btnTextJoined: { color: "#15803d" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
});
