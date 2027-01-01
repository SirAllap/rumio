import { useRouter } from "expo-router";
import { tx } from "@/lib/i18n";
import { useCallback, useState } from "react";
import { EmptyState } from "@/components/ui";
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

import { errorMessage, challengeOver, joinChallenge, listChallenges, peek } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTIVITY_LABELS, type Challenge } from "@/lib/types";

/** "2026-11-01" → "1 nov" / "Nov 1" (raw ISO dates read like a database dump). */
function shortDay(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  if (!m || !d) return iso;
  const es = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const en = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return tx(`${en[m - 1]} ${d}`, `${d} ${es[m - 1]}`);
}

export default function ChallengesScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const cached = peek(() => listChallenges());
  const [challenges, setChallenges] = useState<Challenge[]>(cached?.results ?? []);
  const [loading, setLoading] = useState(!cached);
  const [joining, setJoining] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      listChallenges()
        .then((d) => setChallenges(d.results))
        .catch(() => undefined) // keep what's on screen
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
      const participation = await joinChallenge(id);
      setChallenges((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                joined: true,
                participants_count: c.participants_count + 1,
                progress: participation.progress,
                completed: participation.completed_at != null,
              }
            : c
        )
      );
    } catch (e) {
      Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not join the challenge.", "No se pudo unir al reto.")));
    } finally {
      setJoining(null);
    }
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#bf4e2a" />;

  return (
    <FlatList
      style={styles.container}
      data={challenges.filter((c) => c.joined || !challengeOver(c))}
      keyExtractor={(c) => String(c.id)}
      contentContainerStyle={{ padding: 20, flexGrow: 1 }}
      ListEmptyComponent={<EmptyState icon="trophy-outline" title={tx("No challenges right now.", "No hay retos ahora mismo.")} />}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.title}>{item.title}</Text>
          {!!item.activity_type && (
            <Text style={styles.meta}>
              {ACTIVITY_LABELS[item.activity_type] ?? item.activity_type} · {tx("goal", "objetivo")} {item.target_count}
            </Text>
          )}
          {!!item.description && <Text style={styles.desc}>{item.description}</Text>}
          <Text style={styles.meta}>
            {shortDay(item.start_date)} – {shortDay(item.end_date)} · {item.participants_count} {tx("joined", "apuntados")}
          </Text>
          {item.joined && (
            <View style={styles.progressWrap}>
              <View style={styles.progressHeader}>
                <Text style={[styles.progressLabel, item.completed && styles.progressDone]}>
                  {item.completed ? tx("Completed", "Completado") : tx("Your progress", "Tu progreso")}
                </Text>
                <Text style={styles.meta}>
                  {Math.min(item.progress, item.target_count)} / {item.target_count}
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.min(
                        100,
                        item.target_count > 0
                          ? (item.progress / item.target_count) * 100
                          : 0
                      )}%`,
                    },
                  ]}
                />
              </View>
            </View>
          )}
          <Pressable accessibilityRole="button"
            style={[styles.btn, item.joined && styles.btnJoined]}
            onPress={() => join(item.id)}
            disabled={item.joined || joining === item.id}
          >
            <Text style={[styles.btnText, item.joined && styles.btnTextJoined]}>
              {item.joined
                ? item.completed
                  ? tx("Completed", "Completado")
                  : tx("Joined", "Te has unido")
                : joining === item.id
                  ? tx("Joining…", "Uniéndote…")
                  : tx("Join challenge", "Unirme al reto")}
            </Text>
          </Pressable>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f6f1e9" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    padding: 14,
    marginBottom: 12,
    gap: 4,
  },
  title: { fontSize: 16, fontWeight: "700", color: "#22201d" },
  meta: { fontSize: 12, color: "#746a5e" },
  desc: { fontSize: 14, color: "#423c35" },
  btn: {
    marginTop: 8,
    backgroundColor: "#bf4e2a",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnJoined: { backgroundColor: "#f8e4d9" },
  btnText: { color: "#fff", fontWeight: "700" },
  btnTextJoined: { color: "#bf4e2a" },
  progressWrap: { marginTop: 8, gap: 4 },
  progressHeader: { flexDirection: "row", justifyContent: "space-between" },
  progressLabel: { fontSize: 12, fontWeight: "600", color: "#746a5e" },
  progressDone: { color: "#bf4e2a" },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "#e8dfd2",
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 4, backgroundColor: "#bf4e2a" },
});
