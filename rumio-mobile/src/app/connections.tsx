import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useInFlight } from "@/lib/useInFlight";
import { tx } from "@/lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { Avatar, LoadingState } from "@/components/ui";
import { followUser, getFollowers, getFollowing, unfollowUser } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, radius, spacing } from "@/lib/theme";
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
  const title = mode === "following" ? tx("Following", "Siguiendo") : tx("Followers", "Seguidores");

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

  if (loading) return <LoadingState />;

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
        ListFooterComponent={loadingMore ? <LoadingState fill={false} /> : null}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {mode === "following" ? tx("Not following anyone yet.", "Aún no sigues a nadie.") : tx("No followers yet.", "Aún no tienes seguidores.")}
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
  const guard = useInFlight();

  async function toggle() {
    if (!canFollow) {
      router.push("/login");
      return;
    }
    const next = !following;
    await guard.run("follow", async () => {
      setFollowing(next);
      try {
        await (next ? followUser(user.username) : unfollowUser(user.username));
      } catch {
        setFollowing(!next);
      }
    });
  }

  return (
    <View style={styles.row}>
      <Pressable
        style={styles.rowMain}
        onPress={() => router.push(`/user/${user.username}`)}
        accessibilityRole="link"
        accessibilityLabel={tx(`View ${user.username}'s profile`, `Ver perfil de ${user.username}`)}
      >
        <Avatar uri={user.avatar} name={user.username} size={44} />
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
            following ? tx(`Unfollow ${user.username}`, `Dejar de seguir a ${user.username}`) : tx(`Follow ${user.username}`, `Seguir a ${user.username}`)
          }
        >
          <Text style={[styles.followText, following && styles.followingText]}>
            {following ? tx("Following", "Siguiendo") : tx("Follow", "Seguir")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowMain: { flexDirection: "row", alignItems: "center", gap: spacing.lg, flex: 1 },
  names: { flexShrink: 1 },
  name: { fontSize: 15, fontWeight: "700", color: colors.text },
  handle: { color: colors.textMuted, fontSize: 13 },
  followBtn: {
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: spacing.sm,
  },
  followingBtn: { backgroundColor: colors.primarySurface },
  followText: { color: colors.white, fontWeight: "700", fontSize: 13 },
  followingText: { color: colors.primary },
  empty: { textAlign: "center", color: colors.textMuted, marginTop: 40 },
});
