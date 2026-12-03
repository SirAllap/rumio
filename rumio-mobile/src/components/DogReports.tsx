import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { deleteDogReport, errorMessage, getDogReports, postDogReport } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ageLabel, DOG_REPORT_KINDS, kindInfo, kmOnTrack, sortReports } from "@/lib/dogReports";
import type { LatLng } from "@/lib/gpx";
import { tx } from "@/lib/i18n";
import { colors, radius, spacing } from "@/lib/theme";
import type { DogReport, DogReportKind } from "@/lib/types";

const k = (n: number) => n.toFixed(1).replace(".", tx(".", ","));

/**
 * "Avisos de otros con perros": what walkers saw lately on this route
 * (processionary, cattle, mastiffs, a dry fountain…), each fading on its own
 * clock, and buttons to warn the next ones.
 */
export function DogReports({ routeId, track, onReports }: { routeId: number; track: LatLng[]; onReports?: (r: DogReport[]) => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const [reports, setReports] = useState<DogReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<DogReportKind | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    let alive = true;
    getDogReports(routeId)
      .then((r) => {
        if (!alive) return;
        setReports(r);
        onReports?.(r);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId]);

  async function send() {
    if (!kind) return;
    setSending(true);
    setError(null);
    try {
      // If you're on the route right now, say where (km) so others get warned there.
      let km: number | null = null;
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status === "granted") {
          const pos = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
          if (pos) km = kmOnTrack({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }, track);
        }
      } catch {
        km = null;
      }
      const saved = await postDogReport(routeId, kind, note.trim(), km);
      const next = [saved, ...(reports ?? []).filter((r) => r.id !== saved.id)];
      setReports(next);
      onReports?.(next);
      setOpen(false);
      setKind(null);
      setNote("");
    } catch (e) {
      setError(errorMessage(e, tx("Couldn't send it. Try again.", "No se pudo enviar. Prueba otra vez.")));
    } finally {
      setSending(false);
    }
  }

  async function remove(r: DogReport) {
    try {
      await deleteDogReport(routeId, r.id);
      const next = (reports ?? []).filter((x) => x.id !== r.id);
      setReports(next);
      onReports?.(next);
    } catch {
      setError(tx("Couldn't delete it.", "No se pudo borrar."));
    }
  }

  const list = sortReports(reports ?? [], now);
  return (
    <View style={styles.box}>
      <Text style={styles.section}>{tx("From other walkers with dogs", "Avisos de otros con perros")}</Text>
      {reports === null && !failed ? <ActivityIndicator size="small" color={colors.primary} style={{ alignSelf: "flex-start" }} /> : null}
      {failed ? <Text style={styles.muted}>{tx("Couldn't load the warnings now.", "No se pudieron cargar los avisos ahora.")}</Text> : null}
      {reports && !list.length ? <Text style={styles.muted}>{tx("No recent warnings.", "Sin avisos recientes.")}</Text> : null}
      {list.map((r) => {
        const info = kindInfo(r.kind);
        return (
          <View key={r.id} style={styles.line}>
            <Text style={styles.icon}>{info.icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.text, info.warn && styles.warn]}>
                {info.label()}
                {r.km != null ? ` · km ${k(r.km)}` : ""}
                {r.note ? `: ${r.note}` : ""}
              </Text>
              <Text style={styles.sub}>
                {ageLabel(r.created_at, now)} · {r.user}
                {info.todo() ? ` · ${info.todo()}` : ""}
              </Text>
            </View>
            {user?.username === r.user ? (
              <Pressable onPress={() => remove(r)} hitSlop={8} accessibilityRole="button" accessibilityLabel={tx("Delete my warning", "Borrar mi aviso")}>
                <Text style={styles.del}>✕</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {!open ? (
        <Pressable
          style={styles.warnBtn}
          onPress={() => (user ? setOpen(true) : router.push("/login"))}
          accessibilityRole="button"
        >
          <Text style={styles.warnBtnText}>
            📣 {user ? tx("Warn others", "Avisar a otros") : tx("Log in to warn others", "Inicia sesión para avisar a otros")}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.form}>
          <Text style={styles.formTitle}>{tx("What did you see?", "¿Qué has visto?")}</Text>
          <View style={styles.chips}>
            {DOG_REPORT_KINDS.map((x) => (
              <Pressable
                key={x.kind}
                onPress={() => setKind(x.kind)}
                style={[styles.chip, kind === x.kind && styles.chipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: kind === x.kind }}
              >
                <Text style={[styles.chipText, kind === x.kind && styles.chipTextOn]}>
                  {x.icon} {x.label()}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={styles.input}
            placeholder={tx("Details (optional): where, how many…", "Detalles (opcional): dónde, cuántos…")}
            placeholderTextColor={colors.textFaint}
            value={note}
            onChangeText={(v) => setNote(v.slice(0, 280))}
            multiline
          />
          {kind ? (
            <Text style={styles.sub}>
              {tx(`Shown for ${kindInfo(kind).days} days. If you're on the route now, it's saved with your km.`, `Se verá ${kindInfo(kind).days} días. Si estás en la ruta, se guarda con tu km.`)}
            </Text>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.row}>
            <Pressable style={styles.cancel} onPress={() => setOpen(false)} accessibilityRole="button">
              <Text style={styles.cancelText}>{tx("Cancel", "Cancelar")}</Text>
            </Pressable>
            <Pressable style={[styles.send, (!kind || sending) && styles.off]} disabled={!kind || sending} onPress={send} accessibilityRole="button">
              {sending ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.sendText}>{tx("Send warning", "Enviar aviso")}</Text>}
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm, marginTop: 4 },
  section: { fontSize: 12, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginTop: 6 },
  muted: { fontSize: 13, color: colors.textMuted },
  line: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  icon: { fontSize: 15, width: 22 },
  text: { fontSize: 13, color: colors.text, lineHeight: 18 },
  sub: { fontSize: 11, color: colors.textFaint, marginTop: 1 },
  warn: { color: "#b45309", fontWeight: "700" },
  del: { fontSize: 14, color: colors.textFaint, paddingHorizontal: 4 },
  warnBtn: { borderWidth: 1, borderColor: colors.primaryBorder, backgroundColor: colors.primarySurface, borderRadius: radius.md, padding: 10 },
  warnBtnText: { fontSize: 13, fontWeight: "800", color: colors.primary },
  form: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, gap: 8 },
  formTitle: { fontSize: 13, fontWeight: "800", color: colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, color: colors.text, fontWeight: "600" },
  chipTextOn: { color: colors.white },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 8, minHeight: 40, color: colors.text, fontSize: 13 },
  error: { fontSize: 12, color: colors.danger },
  row: { flexDirection: "row", gap: 8, justifyContent: "flex-end" },
  cancel: { paddingHorizontal: 14, paddingVertical: 9 },
  cancelText: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
  send: { backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 9, minWidth: 110, alignItems: "center" },
  sendText: { color: colors.white, fontWeight: "800", fontSize: 13 },
  off: { opacity: 0.5 },
});
