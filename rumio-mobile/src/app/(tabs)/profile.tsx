import { Ionicons } from "@expo/vector-icons";
import { useRouter, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { FlatList, Pressable, Share, StyleSheet, Text, View } from "react-native";

import { BadgeShelf } from "@/components/BadgeShelf";
import { CollectionRowList } from "@/components/CollectionRowList";
import { PremiumBanner } from "@/components/PremiumBanner";
import { ProfileHeader } from "@/components/ProfileHeader";
import { ProfileStats } from "@/components/ProfileStats";
import { ProfileTabs, type ProfileTabItem } from "@/components/ProfileTabs";
import { RouteCard } from "@/components/RouteCard";
import { Button, EmptyState, LoadingState } from "@/components/ui";
import { createCollection, getUserRoutes, listMyCollections, peek } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { listAllPending } from "@/lib/pendingPhotos";
import { t, useLang, tx } from "@/lib/i18n";
import { colors, radius, spacing } from "@/lib/theme";
import type { Collection, RouteListItem } from "@/lib/types";

type Tab = "routes" | "lists" | "planned";

export default function ProfileScreen() {
  const { user, loading } = useAuth();
  const [pendingPhotos, setPendingPhotos] = useState(0);
  useFocusEffect(
    useCallback(() => {
      void listAllPending().then((l) => setPendingPhotos(l.length));
    }, []),
  );
  useLang();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("routes");
  // Draw at once from what this screen showed last time; refresh behind.
  const cachedRoutes = user ? peek(() => getUserRoutes(user.username, 1)) : undefined;
  const [routes, setRoutes] = useState<RouteListItem[]>(cachedRoutes?.results ?? []);
  const [routesLoaded, setRoutesLoaded] = useState(Boolean(cachedRoutes));
  const [collections, setCollections] = useState<Collection[]>(
    peek(() => listMyCollections())?.results ?? [],
  );
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const reqId = useRef(0);

  const loadRoutes = useCallback(async (nextPage: number, username: string) => {
    const id = ++reqId.current;
    if (nextPage > 1) setLoadingMore(true);
    try {
      const d = await getUserRoutes(username, nextPage);
      if (id !== reqId.current) return;
      setRoutes((prev) => (nextPage === 1 ? d.results : [...prev, ...d.results]));
      setHasNext(Boolean(d.next));
      setPage(nextPage);
    } catch {
      /* keep what's on screen (cached) rather than blanking the list */
    } finally {
      if (id === reqId.current) {
        setLoadingMore(false);
        setRoutesLoaded(true);
      }
    }
  }, []);

  // The profile can mount before the session is restored: once the user is
  // known, draw what's saved on the phone instead of waiting for the server.
  const [peekedFor, setPeekedFor] = useState(user?.username);
  if (user && peekedFor !== user.username) {
    setPeekedFor(user.username);
    const saved = routesLoaded ? undefined : peek(() => getUserRoutes(user.username, 1));
    if (saved) {
      setRoutes(saved.results);
      setRoutesLoaded(true);
    }
  }

  const loadCollections = useCallback(async () => {
    try {
      const d = await listMyCollections();
      setCollections(d.results);
    } catch {
      /* keep the cached lists */
    }
  }, []);

  // Refresh both lists on focus so newly created routes/collections show up.
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      loadRoutes(1, user.username);
      loadCollections();
    }, [user, loadRoutes, loadCollections]),
  );

  async function createList(name: string): Promise<boolean> {
    try {
      const created = await createCollection({ name });
      setCollections((c) => [created, ...c]);
      return true;
    } catch {
      return false;
    }
  }

  async function shareProfile() {
    if (!user) return;
    try {
      await Share.share({ message: tx(`Check out @${user.username} on Rumio`, `Mira el perfil de @${user.username} en Rumio`) });
    } catch {
      /* user dismissed the share sheet */
    }
  }

  if (loading) return null;

  if (!user) {
    return (
      <View style={styles.center}>
        <Text style={styles.gateText}>{tx("Log in to see your profile and routes.", "Inicia sesión para ver tu perfil y tus rutas.")}</Text>
        <Button title={t("p.login")} onPress={() => router.push("/login")} />
        <Pressable accessibilityRole="button" onPress={() => router.push("/register")}>
          <Text style={styles.link}>{tx("Create an account", "Crear una cuenta")}</Text>
        </Pressable>
      </View>
    );
  }

  const tabs: ProfileTabItem<Tab>[] = [
    { key: "routes", label: t("p.yourRoutes"), count: user.routes_count },
    { key: "lists", label: t("p.lists"), count: collections.length },
    { key: "planned", label: t("p.planned"), count: 0 },
  ];

  return (
    <FlatList
      style={styles.container}
      data={tab === "routes" ? routes : []}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item }) => (
        <View style={styles.routeItem}>
          <RouteCard route={item} />
        </View>
      )}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (tab === "routes" && hasNext && !loadingMore) {
          loadRoutes(page + 1, user.username);
        }
      }}
      ListFooterComponent={loadingMore ? <LoadingState fill={false} /> : null}
      ListHeaderComponent={
        <>
          <ProfileHeader
            user={user}
            onSearch={() => router.push("/")}
            onSettings={() => router.push("/settings")}
            onShare={shareProfile}
            onPressFollowers={() =>
              router.push(`/connections?username=${user.username}&mode=followers`)
            }
            onPressFollowing={() =>
              router.push(`/connections?username=${user.username}&mode=following`)
            }
            rightSlot={
              <Pressable accessibilityRole="button" style={styles.editBtn} onPress={() => router.push("/settings")}>
                <Text style={styles.editText}>{t("p.edit")}</Text>
              </Pressable>
            }
          />
          <View style={styles.section}>
            {pendingPhotos > 0 && (
              <Pressable style={styles.pendingBanner} onPress={() => router.push("/pending-photos")} accessibilityRole="button">
                <Ionicons name="images" size={20} color="#92400e" />
                <Text style={styles.pendingText}>
                  {tx(
                    `${pendingPhotos} photo(s) waiting to upload — see them`,
                    `${pendingPhotos} foto(s) pendientes de subir: verlas`,
                  )}
                </Text>
                <Ionicons name="chevron-forward" size={18} color="#92400e" />
              </Pressable>
            )}
            <View style={styles.quickActions}>
              {SHORTCUTS.map((sc) => (
                <Pressable
                  key={sc.href}
                  style={styles.quickBtn}
                  onPress={() => router.push(sc.href)}
                  accessibilityRole="button"
                >
                  <Ionicons name={sc.icon} size={22} color={colors.primary} />
                  <Text style={styles.quickText} numberOfLines={1}>
                    {tx(sc.en, sc.es)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ProfileStats username={user.username} />
            <BadgeShelf username={user.username} />
            <View style={styles.bannerWrap}>
              <PremiumBanner />
            </View>
            <ProfileTabs tabs={tabs} active={tab} onChange={setTab} />
            {tab === "lists" && (
              <CollectionRowList collections={collections} onCreate={createList} />
            )}
            {tab === "planned" && (
              <EmptyState
                icon="map-outline"
                title={t("p.planFirst")}
                subtitle={t("p.planFirstSub")}
                action={{ label: t("p.planRoute"), onPress: () => router.push("/planner") }}
              />
            )}
          </View>
        </>
      }
      ListEmptyComponent={
        tab !== "routes" ? null : routesLoaded ? (
          <Text style={styles.empty}>{t("p.noRoutes")}</Text>
        ) : (
          <LoadingState fill={false} />
        )
      }
    />
  );
}

const SHORTCUTS: {
  href: "/saved" | "/history" | "/import-gpx" | "/offline" | "/planner" | "/heatmap";
  icon: keyof typeof Ionicons.glyphMap;
  en: string;
  es: string;
}[] = [
  { href: "/saved", icon: "bookmark-outline", en: "Saved", es: "Guardadas" },
  { href: "/history", icon: "stats-chart-outline", en: "History", es: "Historial" },
  { href: "/import-gpx", icon: "cloud-upload-outline", en: "Import GPX", es: "Importar GPX" },
  { href: "/offline", icon: "download-outline", en: "Downloaded", es: "Descargadas" },
  { href: "/planner", icon: "create-outline", en: "Plan", es: "Planificar" },
  { href: "/heatmap", icon: "flame-outline", en: "Heatmap", es: "Mapa de calor" },
];

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg,
    padding: spacing.xxl,
  },
  gateText: { color: colors.textMuted, fontSize: 16, textAlign: "center" },
  link: { color: colors.primary, fontWeight: "600" },
  section: { paddingHorizontal: spacing.xl },
  routeItem: { paddingHorizontal: spacing.xl },
  quickActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  quickBtn: {
    width: "31.5%",
    alignItems: "center",
    gap: 4,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pendingBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: "#fef3c7",
  },
  pendingText: { flex: 1, color: "#92400e", fontWeight: "700" },
  quickText: { color: colors.text, fontWeight: "600", fontSize: 12 },
  logoutText: { color: colors.danger, fontWeight: "600" },
  editBtn: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  editText: { color: colors.primary, fontWeight: "700" },
  bannerWrap: { marginTop: spacing.xl },
  empty: {
    textAlign: "center",
    color: colors.textFaint,
    marginTop: spacing.xl,
    paddingHorizontal: spacing.xl,
  },
});
