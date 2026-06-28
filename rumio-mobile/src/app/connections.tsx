import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { followUser, getFollowers, getFollowing, unfollowUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";

export default function ConnectionsScreen() {
  const { username, mode } = useLocalSearchParams<{
    username: string;
    mode: "followers" | "following";
  }>();
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const fetchPage = mode === "following" ? getFollowing : getFollowers;
  const title = mode === "following" ? "Following" : "Followers";

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++reqId.current;
      if (nextPage > 1) setLoadingMore(true);
      try {
        const d = await fetchPage(username, nextPage);
        if (id !== reqId.current) return;
        setUsers((prev) => (nextPage === 1 ? d.results : [...prev, ...d.results]));
        setHasNext(Boolean(d.next));
        setPage(nextPage);
      } catch {
        if (id === reqId.current && nextPage === 1) setUsers([]);
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [fetchPage, username]
  );

  useEffect(() => {
    load(1);
  }, [load]);

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title }} />
      <FlatList
        data={users}
        keyExtractor={(u) => u.username}
        contentContainerStyle={{ padding: 12 }}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasNext && !loadingMore) load(page + 1);
        }}
        renderItem={({ item }) => (
          <UserRow user={item} isMe={me?.username === item.username} canFollow={!!me} />
        )}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator style={{ marginVertical: 16 }} color="#15803d" />
          ) : null
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {mode === "following" ? "Not following anyone yet." : "No followers yet."}
          </Text>
        }
      />
    </View>
  );
}

function UserRow({
  user,
  isMe,
  canFollow,
}: {
  user: User;
  isMe: boolean;
  canFollow: boolean;
}) {
  const router = useRouter();
  const [following, setFollowing] = useState(user.is_following);

  async function toggle() {
    if (!canFollow) {
      router.push("/login");
      return;
    }
    const next = !following;
    setFollowing(next);
    try {
      await (next ? followUser(user.username) : unfollowUser(user.username));
    } catch {
      setFollowing(!next);
    }
  }

  return (
    <View style={styles.row}>
      <Pressable
        style={styles.rowMain}
        onPress={() => router.push(`/user/${user.username}`)}
        accessibilityRole="link"
        accessibilityLabel={`View ${user.username}'s profile`}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {user.username.charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.names}>
          <Text style={styles.name}>{user.name || user.username}</Text>
          <Text style={styles.handle}>@{user.username}</Text>
        </View>
      </Pressable>
      {!isMe && (
        <Pressable
          style={[styles.followBtn, following && styles.followingBtn]}
          onPress={toggle}
          accessibilityRole="button"
          accessibilityState={{ selected: following }}
          accessibilityLabel={
            following ? `Unfollow ${user.username}` : `Follow ${user.username}`
          }
        >
          <Text style={[styles.followText, following && styles.followingText]}>
            {following ? "Following" : "Follow"}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  rowMain: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#dcfce7",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 18, fontWeight: "800", color: "#15803d" },
  names: { flexShrink: 1 },
  name: { fontSize: 15, fontWeight: "700", color: "#111827" },
  handle: { color: "#6b7280", fontSize: 13 },
  followBtn: {
    borderWidth: 1,
    borderColor: "#15803d",
    backgroundColor: "#15803d",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  followingBtn: { backgroundColor: "#dcfce7" },
  followText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  followingText: { color: "#15803d" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
});
