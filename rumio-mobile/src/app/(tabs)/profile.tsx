import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState, useEffect } from "react";
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BadgeShelf } from "@/components/BadgeShelf";
import { CollectionRowList } from "@/components/CollectionRowList";
import { PremiumBanner } from "@/components/PremiumBanner";
import { Avatar, Button } from "@/components/ui";
import { challengeOver, listChallenges, createCollection, listMyCollections, peek } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { WEB_URL } from "@/lib/config";
import { type DiaryEntry, dogStats, listDiary } from "@/lib/dogDiary";
import type { Dog } from "@/lib/dogs";
import { formatDistance, formatDuration, formatElevation } from "@/lib/format";
import { totalsOf } from "@/lib/history";
import { tx, useLang } from "@/lib/i18n";
import { listAllPending } from "@/lib/pendingPhotos";
import { getPrefs } from "@/lib/prefs";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import type { Collection } from "@/lib/types";
import { useMyLists } from "@/lib/useRoutePool";

type Href =
  | "/history" | "/dog-diary" | "/dogs" | "/planner" | "/heatmap" | "/feed" | "/challenges"
  | "/pet-first-aid" | "/lost-dog" | "/settings";

/** You: what you've walked, your dogs, and the way to everything else. Routes live in Mis rutas. */
export default function ProfileScreen() {
  useLang();
  const { user, loading } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const lists = useMyLists();
  const [pending, setPending] = useState(0);
  const [dogs, setDogs] = useState<Dog[]>(getPrefs().dogsInfo);
  const [diary, setDiary] = useState<DiaryEntry[]>([]);
  const [collections, setCollections] = useState<Collection[]>(peek(() => listMyCollections())?.results ?? []);
  const [refreshing, setRefreshing] = useState(false);

  const loadCollections = useCallback(
    () =>
      listMyCollections()
        .then((d) => setCollections(d.results))
        .catch(() => undefined), // keep what was there
    [],
  );

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setDogs(getPrefs().dogsInfo);
      setDiary(listDiary());
      void listAllPending().then((l) => alive && setPending(l.length));
      if (user) void loadCollections();
      return () => {
        alive = false;
      };
    }, [user, loadCollections]),
  );

  const [challenges, setChallenges] = useState(false);
  useEffect(() => {
    let alive = true;
    // Only worth a row when there's one to join or one of yours.
    listChallenges()
      .then((d) => alive && setChallenges(d.results.some((c) => c.joined || !challengeOver(c))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  async function createList(name: string): Promise<boolean> {
    try {
      const created = await createCollection({ name });
      setCollections((c) => [created, ...c]);
      return true;
    } catch {
      return false;
    }
  }

  if (loading) return null;

  if (!user) {
    return (
      <View style={styles.gate}>
        <Text style={styles.gateText}>{tx("Log in to see your profile and routes.", "Inicia sesión para ver tu perfil y tus rutas.")}</Text>
        <Button title={tx("Log in", "Entrar")} onPress={() => router.push("/login")} />
        <Pressable accessibilityRole="button" onPress={() => router.push("/register")} style={styles.gateLink}>
          <Text style={styles.link}>{tx("Create an account", "Crear una cuenta")}</Text>
        </Pressable>
      </View>
    );
  }

  const totals = totalsOf(lists.done);
  const go = (href: Href) => () => router.push(href);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top + spacing.lg, paddingBottom: spacing.xxl }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void Promise.all([lists.reload(), loadCollections()]).finally(() => setRefreshing(false));
          }}
        />
      }
    >
      <View style={styles.head}>
        <Avatar uri={user.avatar} name={user.username} size={60} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={2} accessibilityRole="header">
            {user.name || user.username}
          </Text>
          <Text style={styles.muted} numberOfLines={1}>@{user.username}</Text>
        </View>
        <IconBtn
          icon="share-social-outline"
          label={tx("Share profile", "Compartir perfil")}
          onPress={() =>
            void Share.share({
              message: tx(`@${user.username} on Rumio: ${WEB_URL}/profile/${user.username}`, `@${user.username} en Rumio: ${WEB_URL}/profile/${user.username}`),
            }).catch(() => undefined)
          }
        />
        <IconBtn icon="settings-outline" label={tx("Settings", "Ajustes")} onPress={go("/settings")} />
      </View>
      {user.bio ? <Text style={styles.bio}>{user.bio}</Text> : null}

      {pending > 0 ? (
        <Pressable style={styles.pending} onPress={() => router.push("/pending-photos")} accessibilityRole="button">
          <Ionicons name="images-outline" size={22} color={colors.text} />
          <Text style={styles.pendingText}>
            {pending === 1 ? tx("1 photo waiting to upload", "1 foto pendiente de subir") : tx(`${pending} photos waiting to upload`, `${pending} fotos pendientes de subir`)}
          </Text>
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        </Pressable>
      ) : null}

      <Pressable style={({ pressed }) => [styles.walked, pressed && { opacity: 0.9 }]} onPress={go("/history")} accessibilityRole="button">
        {totals.count ? (
          <>
            <Text style={styles.km}>{formatDistance(totals.km)}</Text>
            <Text style={styles.kmSub}>
              {totals.count === 1 ? tx("walked on 1 route", "andados en 1 ruta") : tx(`walked on ${totals.count} routes`, `andados en ${totals.count} rutas`)}
            </Text>
            <View style={styles.facts}>
              <Fact value={`+${formatElevation(totals.climbM)}`} label={tx("climbed", "subidos")} />
              <Fact value={formatDuration(totals.minutes)} label={tx("on the trail", "en el monte")} />
              <Ionicons name="chevron-forward" size={22} color={colors.onInk} />
            </View>
          </>
        ) : (
          <>
            <Text style={styles.first}>{tx("Your first route is waiting", "Os espera la primera ruta")}</Text>
            <Text style={styles.kmSub}>{tx("When you finish one and mark it as done, it adds up here.", "Cuando terminéis una y la marquéis como hecha, se irá sumando aquí.")}</Text>
          </>
        )}
      </Pressable>

      <Section title={tx("Your dogs", "Tus perros")} action={dogs.length ? { label: tx("Diary", "Diario"), onPress: go("/dog-diary") } : undefined}>
        {dogs.map((d) => {
          const s = dogStats(diary, d.id);
          return (
            <Pressable key={d.id} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]} onPress={go("/dogs")} accessibilityRole="button">
              {d.photo ? (
                <Image source={{ uri: d.photo }} style={styles.dog} contentFit="cover" />
              ) : (
                <View style={[styles.dog, styles.dogBlank]}>
                  <Ionicons name="paw" size={20} color={getBrandText()} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{d.name || tx("No name", "Sin nombre")}</Text>
                <Text style={styles.muted}>
                  {s.outings
                    ? tx(`${s.outings} outing(s), ${formatDistance(s.km)}`, `${s.outings} ${s.outings === 1 ? "salida" : "salidas"}, ${formatDistance(s.km)}`)
                    : tx("No outings yet", "Aún sin salidas")}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textFaint} />
            </Pressable>
          );
        })}
        {dogs.length ? null : (
          <Row icon="paw-outline" title={tx("Add your dog", "Añadir a tu perro")} sub={tx("Heat, water and warnings made for them", "Calor, agua y avisos pensados para él")} onPress={go("/dogs")} />
        )}
        <Row icon="medkit-outline" title={tx("First aid", "Primeros auxilios")} onPress={go("/pet-first-aid")} />
        <Row icon="search-outline" title={tx("Lost dog", "Perro perdido")} onPress={go("/lost-dog")} last />
      </Section>

      <View style={styles.pad}>
        <BadgeShelf username={user.username} />
      </View>

      <Section title={tx("Tools", "Herramientas")}>
        <Row icon="create-outline" title={tx("Draw a route", "Dibujar una ruta")} onPress={go("/planner")} />
        <Row icon="flame-outline" title={tx("Busiest areas", "Zonas con más rutas")} sub={tx("Where people on Rumio walk", "Por dónde anda la gente de Rumio")} onPress={go("/heatmap")} last />
      </Section>

      <Section title={tx("People", "Gente")}>
        <Row icon="people-outline" title={tx("Community", "Comunidad")} onPress={go("/feed")} />
        {challenges ? <Row icon="trophy-outline" title={tx("Challenges", "Retos")} onPress={go("/challenges")} /> : null}
        <Row
          icon="person-add-outline"
          title={tx("Following", "Siguiendo")}
          value={String(user.following_count)}
          onPress={() => router.push(`/connections?username=${user.username}&mode=following`)}
        />
        <Row
          icon="person-outline"
          title={tx("Followers", "Seguidores")}
          value={String(user.followers_count)}
          onPress={() => router.push(`/connections?username=${user.username}&mode=followers`)}
          last
        />
      </Section>

      <View style={styles.section}>
        <Text style={styles.h2} accessibilityRole="header">{tx("My lists", "Mis listas")}</Text>
        <CollectionRowList collections={collections} onCreate={createList} />
      </View>

      <View style={styles.pad}>
        <PremiumBanner />
      </View>
    </ScrollView>
  );
}

function IconBtn({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={24} color={colors.text} />
    </Pressable>
  );
}

const Fact = ({ value, label }: { value: string; label: string }) => (
  <View style={{ flex: 1 }}>
    <Text style={styles.factValue}>{value}</Text>
    <Text style={styles.factLabel}>{label}</Text>
  </View>
);

function Section({ title, action, children }: { title: string; action?: { label: string; onPress: () => void }; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={styles.h2} accessibilityRole="header">{title}</Text>
        {action ? (
          <Pressable onPress={action.onPress} style={styles.action} accessibilityRole="button">
            <Text style={styles.link}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.group}>{children}</View>
    </View>
  );
}

function Row({ icon, title, sub, value, onPress, last }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub?: string; value?: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable style={({ pressed }) => [styles.row, last && { borderBottomWidth: 0 }, pressed && { opacity: 0.6 }]} onPress={onPress} accessibilityRole="button">
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={22} color={getBrandText()} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {sub ? <Text style={styles.muted}>{sub}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      <Ionicons name="chevron-forward" size={20} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  gate: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xxl, backgroundColor: colors.bg },
  gateText: { color: colors.textMuted, fontSize: 16, lineHeight: 23, textAlign: "center" },
  gateLink: { minHeight: 48, justifyContent: "center" },
  link: { fontSize: 15, fontWeight: "700", color: "#8e3a1f" },
  pad: { paddingHorizontal: spacing.xl },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingLeft: spacing.xl, paddingRight: spacing.md },
  name: { fontSize: 24, fontWeight: "800", letterSpacing: -0.4, color: colors.text },
  muted: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  bio: { fontSize: 15, lineHeight: 22, color: colors.textMuted, paddingHorizontal: spacing.xl, marginTop: spacing.md },
  iconBtn: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  pending: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, marginHorizontal: spacing.xl, marginTop: spacing.xl, paddingHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.primarySurface },
  pendingText: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.text },
  walked: { marginHorizontal: spacing.xl, marginTop: spacing.xl, padding: spacing.xl, borderRadius: radius.xl, backgroundColor: colors.ink },
  km: { fontSize: 38, fontWeight: "800", letterSpacing: -1, color: colors.onInk },
  kmSub: { fontSize: 15, lineHeight: 21, color: colors.onInk, opacity: 0.85 },
  first: { fontSize: 20, fontWeight: "800", color: colors.onInk, marginBottom: 4 },
  facts: { flexDirection: "row", alignItems: "center", marginTop: spacing.xl },
  factValue: { fontSize: 18, fontWeight: "800", color: colors.onInk },
  factLabel: { fontSize: 14, color: colors.onInk, opacity: 0.85 },
  section: { paddingHorizontal: spacing.xl, marginTop: spacing.xxl },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  h2: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3, color: colors.text },
  action: { minHeight: 48, justifyContent: "center", paddingLeft: spacing.lg },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.lg, minHeight: 60, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { width: 44, alignItems: "center" },
  rowTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  value: { fontSize: 15, fontWeight: "700", color: colors.textMuted },
  dog: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.thumb },
  dogBlank: { alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySurface },
});
