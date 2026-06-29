import { useRouter, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BadgeShelf } from "@/components/BadgeShelf";
import { ProfileLists } from "@/components/ProfileLists";
import { ProfileStats } from "@/components/ProfileStats";
import { ProfileTabs, type ProfileTab } from "@/components/ProfileTabs";
import { RouteCard } from "@/components/RouteCard";
import { Avatar, Button, LoadingState } from "@/components/ui";
import { getUserCompleted, getUserRoutes } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";
import { FlatList } from "react-native";

export default function ProfileScreen() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<ProfileTab>("routes");
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(
    async (nextPage: number, username: string, which: ProfileTab) => {
      const id = ++reqId.current;
      if (nextPage > 1) setLoadingMore(true);
      try {
        const fetcher = which === "completed" ? getUserCompleted : getUserRoutes;
        const d = await fetcher(username, nextPage);
        if (id !== reqId.current) return;
        setRoutes((prev) => (nextPage === 1 ? d.results : [...prev, ...d.results]));
        setHasNext(Boolean(d.next));
        setPage(nextPage);
      } catch {
        if (id === reqId.current && nextPage === 1) setRoutes([]);
      } finally {
        if (id === reqId.current) setLoadingMore(false);
      }
    },
    []
  );

  // Re-runs on focus and whenever the active tab changes while focused. The
  // Lists tab renders collections (not paginated routes), so skip the fetch.
  useFocusEffect(
    useCallback(() => {
      if (user && tab !== "lists") load(1, user.username, tab);
    }, [user, load, tab])
  );

  function changeTab(next: ProfileTab) {
    if (next === tab) return;
    setRoutes([]);
    setTab(next);
  }

  if (loading) return null;

  if (!user) {
    return (
      <View style={styles.center}>
        <Text style={styles.gateText}>Log in to see your profile and routes.</Text>
        <Button title="Log in" onPress={() => router.push("/login")} />
        <Pressable onPress={() => router.push("/register")}>
          <Text style={styles.link}>Create an account</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      data={routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <RouteCard route={item} />}
      contentContainerStyle={{ padding: spacing.lg }}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (user && tab !== "lists" && hasNext && !loadingMore)
          load(page + 1, user.username, tab);
      }}
      ListFooterComponent={loadingMore ? <LoadingState fill={false} /> : null}
      ListHeaderComponent={
        <View style={styles.header}>
          <Avatar uri={user.avatar} name={user.username} size={72} />
          <Text style={styles.name}>{user.name || user.username}</Text>
          <Text style={styles.handle}>@{user.username}</Text>
          <View style={styles.counts}>
            <Text style={styles.count}>{user.routes_count} routes</Text>
            <Pressable
              onPress={() =>
                router.push(`/connections?username=${user.username}&mode=followers`)
              }
              accessibilityRole="link"
              accessibilityLabel="View followers"
            >
              <Text style={[styles.count, styles.countLink]}>
                {user.followers_count} followers
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push(`/connections?username=${user.username}&mode=following`)
              }
              accessibilityRole="link"
              accessibilityLabel="View following"
            >
              <Text style={[styles.count, styles.countLink]}>
                {user.following_count} following
              </Text>
            </Pressable>
          </View>
          <View style={styles.headerActions}>
            <Pressable style={styles.editBtn} onPress={() => router.push("/settings")}>
              <Text style={styles.editText}>Edit profile</Text>
            </Pressable>
            <Pressable style={styles.editBtn} onPress={() => router.push("/saved")}>
              <Text style={styles.editText}>Saved</Text>
            </Pressable>
            <Pressable style={styles.logout} onPress={logout}>
              <Text style={styles.logoutText}>Log out</Text>
            </Pressable>
          </View>
          <ProfileStats username={user.username} />
          <BadgeShelf username={user.username} />
          <ProfileTabs tab={tab} onChange={changeTab} />
        </View>
      }
      ListEmptyComponent={
        tab === "lists" ? (
          <ProfileLists username={user.username} />
        ) : (
          <Text style={styles.empty}>
            {tab === "completed" ? "No completed routes yet." : "No routes yet."}
          </Text>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xxl },
  gateText: { color: colors.textMuted, fontSize: 16, textAlign: "center" },
  header: { alignItems: "center", gap: spacing.xs, paddingVertical: spacing.xl },
  name: { fontSize: 20, fontWeight: "800", color: colors.text, marginTop: spacing.sm },
  handle: { color: colors.textFaint },
  counts: { flexDirection: "row", gap: spacing.xl, marginTop: spacing.sm },
  count: { color: colors.textMuted, fontSize: 13 },
  countLink: { color: colors.primary, fontWeight: "600" },
  headerActions: { flexDirection: "row", gap: spacing.xl, marginTop: spacing.lg, alignItems: "center" },
  editBtn: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  editText: { color: colors.primary, fontWeight: "600" },
  logout: {},
  logoutText: { color: colors.danger, fontWeight: "600" },
  link: { color: colors.primary, fontWeight: "600" },
  empty: { textAlign: "center", color: colors.textFaint, marginTop: spacing.xl },
});
