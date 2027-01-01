import { Ionicons } from "@expo/vector-icons";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { PhotoViewer } from "@/components/PhotoViewer";
import { Button, EmptyState } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { tx, useLang } from "@/lib/i18n";
import {
  listAllPending,
  type PendingPhoto,
  removePending,
  uploadRoutePhotos,
} from "@/lib/pendingPhotos";
import { colors, radius, spacing } from "@/lib/theme";

function when(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Photos taken while following routes that aren't uploaded yet: see them, where
 * they were taken, leave some out, or upload them now. Finished walks upload on
 * their own when there's signal; nothing is lost if the app is closed.
 */
export default function PendingPhotosScreen() {
  useLang();
  const router = useRouter();
  const { user } = useAuth();
  const [items, setItems] = useState<PendingPhoto[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [progress, setProgress] = useState<{ d: number; tot: number } | null>(null);
  const [viewing, setViewing] = useState<{ list: PendingPhoto[]; i: number } | null>(null);

  const reload = useCallback(() => {
    void listAllPending().then(setItems);
  }, []);
  useFocusEffect(reload);

  const groups = new Map<number, PendingPhoto[]>();
  for (const p of items) groups.set(p.routeId, [...(groups.get(p.routeId) ?? []), p]);

  const upload = async (routeId: number) => {
    if (!user) {
      router.push("/login");
      return;
    }
    setBusy(routeId);
    try {
      const sent = await uploadRoutePhotos(routeId, (d, tot) => setProgress({ d, tot }));
      reload();
      const left = (await listAllPending()).filter((p) => p.routeId === routeId).length;
      Alert.alert(
        tx("Photos", "Fotos"),
        left === 0
          ? tx(`${sent === 1 ? "1 photo" : `${sent} photos`} uploaded to the route.`, `${sent === 1 ? "1 foto subida" : `${sent} fotos subidas`} a la ruta.`)
          : tx(
              `${sent} uploaded, ${left} still waiting (no signal?). They'll go up on their own later.`,
              `${sent} subidas y ${left} pendientes (¿sin cobertura?). Se subirán solas más tarde.`,
            ),
      );
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const remove = (p: PendingPhoto) =>
    Alert.alert(tx("Delete this photo?", "¿Borrar esta foto?"), tx("It won't be uploaded.", "No se subirá."), [
      { text: tx("Cancel", "Cancelar"), style: "cancel" },
      {
        text: tx("Delete", "Borrar"),
        style: "destructive",
        onPress: async () => {
          await removePending(p);
          reload();
        },
      },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: tx("Pending photos", "Fotos pendientes") }} />
      <PhotoViewer
        key={viewing ? `${viewing.list[0]?.routeId}-${viewing.i}` : "none"}
        index={viewing ? viewing.i : null}
        onClose={() => setViewing(null)}
        photos={(viewing?.list ?? []).map((p) => ({
          key: String(p.takenAt),
          uri: p.uri,
          date: when(p.takenAt),
          caption: `${p.routeTitle ?? ""} · km ${(p.alongM / 1000).toFixed(1)}`,
          lat: p.lat,
          lng: p.lng,
        }))}
      />
      {items.length === 0 ? (
        <EmptyState
          icon="images-outline"
          title={tx("All your photos are uploaded", "Todas tus fotos están subidas")}
          subtitle={tx(
            "Photos you take while following a route wait here until they're uploaded.",
            "Las fotos que haces siguiendo una ruta esperan aquí hasta que se suben.",
          )}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.hint}>
            {tx(
              "They're safe on your phone. Finished walks upload on their own when there's signal.",
              "Están a salvo en tu móvil. Las de rutas terminadas se suben solas cuando hay conexión.",
            )}
          </Text>
          {[...groups.entries()].map(([routeId, photos]) => (
            <View key={routeId} style={styles.group}>
              <Pressable onPress={() => router.push(`/route/${routeId}`)} accessibilityRole="button">
                <Text style={styles.title}>
                  {photos[0].routeTitle || tx(`Route ${routeId}`, `Ruta ${routeId}`)}{" "}
                  <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                </Text>
              </Pressable>
              <Text style={styles.hint}>
                {photos.length} {photos.length === 1 ? tx("photo", "foto") : tx("photos", "fotos")}
                {photos[0].ready ? tx(" · walk finished", " · ruta terminada") : ""}
              </Text>
              {photos.map((p) => (
                <View key={p.takenAt} style={styles.row}>
                  <Pressable onPress={() => setViewing({ list: photos, i: photos.indexOf(p) })} accessibilityRole="imagebutton">
                    <Image source={{ uri: p.uri }} style={styles.thumb} />
                  </Pressable>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.rowTitle}>
                      km {(p.alongM / 1000).toFixed(1)} · {when(p.takenAt)}
                    </Text>
                    <Pressable
                      onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`)}
                      accessibilityRole="link"
                    >
                      <Text style={styles.link}>
                        <Ionicons name="location" size={12} color={colors.primary} /> {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                      </Text>
                    </Pressable>
                  </View>
                  <Pressable accessibilityRole="button" onPress={() => remove(p)} style={styles.del} accessibilityLabel={tx("Delete", "Borrar")}>
                    <Ionicons name="trash-outline" size={20} color={colors.danger} />
                  </Pressable>
                </View>
              ))}
              {busy === routeId && progress && (
                <Text style={styles.hint}>
                  {tx(
                    `Uploading ${Math.min(progress.d + 1, progress.tot)} of ${progress.tot}…`,
                    `Subiendo ${Math.min(progress.d + 1, progress.tot)} de ${progress.tot}…`,
                  )}
                </Text>
              )}
              <Button
                title={tx("Upload now", "Subir ahora")}
                icon="cloud-upload-outline"
                loading={busy === routeId}
                disabled={busy != null && busy !== routeId}
                onPress={() => void upload(routeId)}
              />
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  hint: { fontSize: 13, color: colors.textMuted },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  title: { fontSize: 16, fontWeight: "800", color: colors.text },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  thumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.chipBg },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  link: { fontSize: 12, color: colors.primary },
  del: { padding: 8 },
});
