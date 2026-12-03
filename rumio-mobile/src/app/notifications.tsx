import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { listNotifications, markNotificationsRead, peek } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Notification } from "@/lib/types";
import { tx } from "@/lib/i18n";

function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return tx("just now", "ahora");
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return tx(`${mins}m ago`, `hace ${mins} min`);
  const hours = Math.floor(mins / 60);
  if (hours < 24) return tx(`${hours}h ago`, `hace ${hours} h`);
  const days = Math.floor(hours / 24);
  if (days < 7) return tx(`${days}d ago`, `hace ${days} d`);
  return new Date(iso).toLocaleDateString();
}

export default function NotificationsScreen() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const cached = peek(() => listNotifications(1));
  const [items, setItems] = useState<Notification[]>(cached?.results ?? []);
  const [loading, setLoading] = useState(!cached);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);

  const load = useCallback(async (nextPage: number) => {
    const reset = nextPage === 1;
    if (!reset) setLoadingMore(true);
    try {
      const data = await listNotifications(nextPage);
      setItems((prev) => (reset ? data.results : [...prev, ...data.results]));
      setHasNext(Boolean(data.next));
      setPage(nextPage);
      if (reset) await markNotificationsRead();
    } catch {
      /* keep what's on screen */
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
      return;
    }
    if (user) load(1);
  }, [authLoading, user, load, router]);

  if (authLoading || !user) return null;
  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;

  return (
    <FlatList
      style={styles.container}
      data={items}
      keyExtractor={(n) => String(n.id)}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button"
          style={[styles.row, item.read ? null : styles.unread]}
          disabled={!item.route_id}
          onPress={() =>
            item.route_id && router.push(`/route/${item.route_id}`)
          }
        >
          <Text style={styles.text}>
            <Text style={styles.actor}>{item.actor}</Text> {item.verb_label}
            {item.route_title ? (
              <Text style={styles.route}> “{item.route_title}”</Text>
            ) : null}
          </Text>
          <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
        </Pressable>
      )}
      onEndReached={() => {
        if (hasNext && !loadingMore) load(page + 1);
      }}
      onEndReachedThreshold={0.5}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color="#15803d" />
        ) : null
      }
      ListEmptyComponent={
        <Text style={styles.empty}>{tx("No notifications yet.", "Aún no tienes notificaciones.")}</Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e5e7eb",
    backgroundColor: "#fff",
  },
  unread: { backgroundColor: "#ecfdf5" },
  text: { fontSize: 15, color: "#111827" },
  actor: { fontWeight: "700" },
  route: { fontWeight: "600", color: "#15803d" },
  time: { marginTop: 4, fontSize: 12, color: "#6b7280" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
});
