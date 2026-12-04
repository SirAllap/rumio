import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  completeRoute,
  errorMessage,
  getCompletions,
  uploadCompletionPhoto,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  choosePhoto,
  explainPermission,
  photoFormData,
  PhotoPermissionError,
} from "@/lib/photos";
import type { Completion } from "@/lib/types";
import { tx } from "@/lib/i18n";

export function TripReports({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const router = useRouter();
  const [reports, setReports] = useState<Completion[]>([]);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [photoPending, setPhotoPending] = useState<number | null>(null);

  useEffect(() => {
    getCompletions(routeId)
      .then(setReports)
      .catch(() => setReports([]));
  }, [routeId]);

  async function share() {
    if (!note.trim()) return;
    setPending(true);
    try {
      await completeRoute(routeId, note.trim());
      setReports(await getCompletions(routeId));
      setNote("");
    } catch {
      /* ignore */
    } finally {
      setPending(false);
    }
  }

  async function addPhoto(completionId: number) {
    try {
      const picked = await choosePhoto();
      if (!picked) return;
      setPhotoPending(completionId);
      const created = await uploadCompletionPhoto(
        completionId,
        () => photoFormData(picked),
      );
      setReports((prev) =>
        prev.map((r) =>
          r.id === completionId ? { ...r, photos: [...r.photos, created] } : r,
        ),
      );
    } catch (e) {
      if (e instanceof PhotoPermissionError) explainPermission(e);
      else Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not add the photo.", "No se pudo añadir la foto.")));
    } finally {
      setPhotoPending(null);
    }
  }

  return (
    <View>
      <Text style={styles.title}>{tx("Trip reports", "Crónicas")}</Text>

      {user ? (
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder={tx("Share how it went…", "Cuenta qué tal fue…")}
            value={note}
            onChangeText={setNote}
            multiline
          />
          <Pressable accessibilityRole="button"
            style={[styles.shareBtn, (pending || !note.trim()) && styles.off]}
            disabled={pending || !note.trim()}
            onPress={share}
          >
            <Text style={styles.shareText}>{tx("Share", "Compartir")}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => router.push("/login")}>
          <Text style={styles.loginHint}>{tx("Log in to share a trip report.", "Inicia sesión para contar tu salida.")}</Text>
        </Pressable>
      )}

      {reports.length === 0 ? (
        <Text style={styles.empty}>{tx("No trip reports yet.", "Aún no hay crónicas.")}</Text>
      ) : (
        reports.map((r) => (
          <View key={r.id} style={styles.report}>
            <View style={styles.reportHead}>
              <View style={styles.avatar}>
                {r.user_avatar ? (
                  <Image source={{ uri: r.user_avatar }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarText}>
                    {r.user.charAt(0).toUpperCase()}
                  </Text>
                )}
              </View>
              <Text style={styles.reportUser}>{r.user}</Text>
              <Text style={styles.reportDate}>
                {new Date(r.completed_on).toLocaleDateString()}
              </Text>
            </View>
            {r.note ? <Text style={styles.note}>{r.note}</Text> : null}
            {r.photos.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photos}>
                {r.photos.map((p) => (
                  <Image key={p.id} source={{ uri: p.photo }} style={styles.photo} />
                ))}
              </ScrollView>
            )}
            {user?.username === r.user && (
              <Pressable
                style={[styles.addPhoto, photoPending === r.id && styles.off]}
                onPress={() => addPhoto(r.id)}
                disabled={photoPending === r.id}
                accessibilityRole="button"
                accessibilityLabel={tx("Add a photo to this trip report", "Añadir foto a la crónica")}
              >
                {photoPending === r.id ? (
                  <ActivityIndicator size="small" color="#bf4e2a" />
                ) : (
                  <>
                    <Ionicons name="camera-outline" size={15} color="#bf4e2a" />
                    <Text style={styles.addPhotoText}>{tx("Add photo", "Añadir foto")}</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 12, fontWeight: "800", color: "#746a5e", letterSpacing: 0.8, textTransform: "uppercase", marginTop: 18 },
  form: { flexDirection: "row", gap: 8, marginTop: 8, alignItems: "flex-start" },
  input: {
    color: "#22201d",
    flex: 1,
    borderWidth: 1,
    borderColor: "#d6caba",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 40,
  },
  shareBtn: {
    backgroundColor: "#bf4e2a",
    borderRadius: 8,
    paddingHorizontal: 16,
    justifyContent: "center",
    minHeight: 40,
  },
  off: { opacity: 0.5 },
  shareText: { color: "#fff", fontWeight: "700" },
  loginHint: { color: "#bf4e2a", marginTop: 8 },
  empty: { color: "#746a5e", marginTop: 10 },
  report: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    padding: 10,
  },
  reportHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#f8e4d9",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { color: "#bf4e2a", fontWeight: "800", fontSize: 12 },
  reportUser: { fontWeight: "600", color: "#22201d" },
  reportDate: { marginLeft: "auto", color: "#746a5e", fontSize: 12 },
  note: { marginTop: 6, color: "#423c35", lineHeight: 20 },
  photos: { marginTop: 8 },
  photo: { width: 96, height: 96, borderRadius: 8, marginRight: 8 },
  addPhoto: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#bf4e2a",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minWidth: 110,
    justifyContent: "center",
  },
  addPhotoText: { color: "#bf4e2a", fontWeight: "600", fontSize: 13 },
});
