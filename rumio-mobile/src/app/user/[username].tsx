import { Image } from "expo-image";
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

import { BadgeShelf } from "@/components/BadgeShelf";
import { ProfileLists } from "@/components/ProfileLists";
import { ProfileStats } from "@/components/ProfileStats";
import { ProfileTabs, type ProfileTab } from "@/components/ProfileTabs";
import { RouteCard } from "@/components/RouteCard";
import {
  followUser,
  getUser,
  getUserCompleted,
  getUserRoutes,
  unfollowUser,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { tapLight } from "@/lib/haptics";
import type { RouteListItem, User } from "@/lib/types";

export default function UserProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { user: me } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<User | null>(null);
  const [tab, setTab] = useState<ProfileTab>("routes");
  const [routes, setRoutes] = useState<RouteListItem[]>([]);
  const [following, setFollowing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const loadList = useCallback(
    async (nextPage: number, which: ProfileTab) => {
      const id = ++reqId.current;
      if (nextPage > 1) setLoadingMore(true);
      try {
        const fetcher = which === "completed" ? getUserCompleted : getUserRoutes;
        const r = await fetcher(username, nextPage);
        if (id !== reqId.current) return;
        setRoutes((prev) => (nextPage === 1 ? r.results : [...prev, ...r.results]));
        setHasNext(Boolean(r.next));
        setPage(nextPage);
      } catch {
        if (id === reqId.current && nextPage === 1) setRoutes([]);
      } finally {
        if (id === reqId.current) setLoadingMore(false);
      }
    },
    [username]
  );

  useEffect(() => {
    setLoading(true);
    getUser(username)
      .then((u) => {
        setProfile(u);
        setFollowing(u.is_following);
      })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [username]);

  // Load the active tab's list (also re-runs when the tab changes). The Lists
  // tab renders collections (not paginated routes), so skip the fetch.
  useEffect(() => {
    if (tab !== "lists") loadList(1, tab);
  }, [loadList, tab]);

  function changeTab(next: ProfileTab) {
    if (next === tab) return;
    setRoutes([]);
    setTab(next);
  }

  function loadMore() {
    if (tab !== "lists" && hasNext && !loadingMore) loadList(page + 1, tab);
  }

  async function toggleFollow() {
    if (!me) {
      router.push("/login");
      return;
    }
    const next = !following;
    if (next) tapLight();
    setFollowing(next);
    try {
      await (next ? followUser(username) : unfollowUser(username));
    } catch {
      setFollowing(!next);
    }
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;
  if (!profile) {
    return (
      <View style={styles.center}>
        <Text>User not found.</Text>
      </View>
    );
  }

  const isSelf = me?.username === profile.username;

  return (
    <FlatList
      style={styles.container}
      data={routes}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => <RouteCard route={item} />}
      contentContainerStyle={{ padding: 12 }}
      onEndReachedThreshold={0.5}
      onEndReached={loadMore}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: 16 }} color="#15803d" />
        ) : null
      }
      ListHeaderComponent={
        <View style={styles.header}>
          <Stack.Screen options={{ title: profile.username }} />
          <View style={styles.avatar}>
            {profile.avatar ? (
              <Image source={{ uri: profile.avatar }} style={styles.avatarImg} contentFit="cover" />
            ) : (
              <Text style={styles.avatarText}>
                {profile.username.charAt(0).toUpperCase()}
              </Text>
            )}
          </View>
          <Text style={styles.name}>{profile.name || profile.username}</Text>
          <Text style={styles.handle}>@{profile.username}</Text>
          <View style={styles.counts}>
            <Text style={styles.count}>{profile.routes_count} routes</Text>
            <Pressable
              onPress={() =>
                router.push(`/connections?username=${profile.username}&mode=followers`)
              }
              accessibilityRole="link"
              accessibilityLabel="View followers"
            >
              <Text style={[styles.count, styles.countLink]}>
                {profile.followers_count} followers
              </Text>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push(`/connections?username=${profile.username}&mode=following`)
              }
              accessibilityRole="link"
              accessibilityLabel="View following"
            >
              <Text style={[styles.count, styles.countLink]}>
                {profile.following_count} following
              </Text>
            </Pressable>
          </View>
          {!!profile.bio && <Text style={styles.bio}>{profile.bio}</Text>}
          {!isSelf && (
            <Pressable
              style={[styles.followBtn, following && styles.followingBtn]}
              onPress={toggleFollow}
              accessibilityRole="button"
              accessibilityState={{ selected: following }}
              accessibilityLabel={
                following
                  ? `Unfollow ${profile.username}`
                  : `Follow ${profile.username}`
              }
            >
              <Text style={[styles.followText, following && styles.followingText]}>
                {following ? "Following" : "Follow"}
              </Text>
            </Pressable>
          )}
          <ProfileStats username={profile.username} />
          <BadgeShelf username={profile.username} />
          <ProfileTabs tab={tab} onChange={changeTab} />
        </View>
      }
      ListEmptyComponent={
        tab === "lists" ? (
          <ProfileLists username={profile.username} />
        ) : (
          <Text style={styles.empty}>
            {tab === "completed"
              ? "No completed routes yet."
              : "No public routes yet."}
          </Text>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { alignItems: "center", gap: 4, paddingVertical: 12 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#dcfce7",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { fontSize: 28, fontWeight: "800", color: "#15803d" },
  name: { fontSize: 20, fontWeight: "800", color: "#111827", marginTop: 6 },
  handle: { color: "#6b7280" },
  counts: { flexDirection: "row", gap: 16, marginTop: 6 },
  count: { color: "#4b5563", fontSize: 13 },
  countLink: { color: "#15803d", fontWeight: "600" },
  bio: { color: "#374151", textAlign: "center", marginTop: 6, paddingHorizontal: 16 },
  followBtn: {
    marginTop: 12,
    backgroundColor: "#15803d",
    paddingHorizontal: 24,
    paddingVertical: 8,
    borderRadius: 8,
  },
  followingBtn: { backgroundColor: "#dcfce7" },
  followText: { color: "#fff", fontWeight: "700" },
  followingText: { color: "#15803d" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 20 },
});
