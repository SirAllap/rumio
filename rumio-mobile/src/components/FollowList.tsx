import { Link, useRouter } from "expo-router";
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
import { tapLight } from "@/lib/haptics";
import type { Paginated, User } from "@/lib/types";

type Kind = "followers" | "following";

const fetchers: Record<
  Kind,
  (username: string, page: number) => Promise<Paginated<User>>
> = {
  followers: getFollowers,
  following: getFollowing,
};

export function FollowList({ username, kind }: { username: string; kind: Kind }) {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++reqId.current;
      if (nextPage > 1) setLoadingMore(true);
      else setLoading(true);
      try {
        const data = await fetchers[kind](username, nextPage);
        if (id !== reqId.current) return;
        setUsers((prev) => (nextPage === 1 ? data.results : [...prev, ...data.results]));
        setHasNext(Boolean(data.next));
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
    [username, kind],
  );

  useEffect(() => {
    load(1);
  }, [load]);

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;

  return (
    <FlatList
      style={styles.container}
      data={users}
      keyExtractor={(u) => String(u.id)}
      renderItem={({ item }) => (
        <UserRow user={item} isMe={me?.username === item.username} />
      )}
      contentContainerStyle={styles.list}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (hasNext && !loadingMore) load(page + 1);
      }}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color="#15803d" />
        ) : null
      }
      ListEmptyComponent={
        <Text style={styles.empty}>
          {kind === "followers" ? "No followers yet." : "Not following anyone yet."}
        </Text>
      }
    />
  );
}

function UserRow({ user, isMe }: { user: User; isMe: boolean }) {
  const { user: me } = useAuth();
  const router = useRouter();
  const [following, setFollowing] = useState(user.is_following);

  async function toggle() {
    if (!me) {
      router.push("/login");
      return;
    }
    const next = !following;
    if (next) tapLight();
    setFollowing(next);
    try {
      await (next ? followUser(user.username) : unfollowUser(user.username));
    } catch {
      setFollowing(!next);
    }
  }

  return (
    <View style={styles.row}>
      <Link href={`/user/${user.username}`} asChild>
        <Pressable
          style={styles.rowMain}
          accessibilityRole="link"
          accessibilityLabel={`View ${user.username}'s profile`}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {user.username.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.rowText}>
            <Text style={styles.name} numberOfLines={1}>
              {user.name || user.username}
            </Text>
            <Text style={styles.handle} numberOfLines={1}>
              @{user.username}
            </Text>
          </View>
        </Pressable>
      </Link>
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
  container: { flex: 1, backgroundColor: "#fff" },
  list: { padding: 12, flexGrow: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#dcfce7",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 18, fontWeight: "800", color: "#15803d" },
  rowText: { flex: 1 },
  name: { fontWeight: "700", color: "#111827" },
  handle: { color: "#6b7280", fontSize: 13 },
  followBtn: {
    backgroundColor: "#15803d",
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 8,
  },
  followingBtn: { backgroundColor: "#dcfce7" },
  followText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  followingText: { color: "#15803d" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 40 },
});
