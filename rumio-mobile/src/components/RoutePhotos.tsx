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
  View,
} from "react-native";

import { errorMessage, getRoutePhotos, uploadRoutePhoto } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  choosePhoto,
  explainPermission,
  photoFormData,
  PhotoPermissionError,
} from "@/lib/photos";
import type { RoutePhoto } from "@/lib/types";
import { tx } from "@/lib/i18n";
import { PhotoViewer } from "@/components/PhotoViewer";

export function RoutePhotos({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const router = useRouter();
  const [photos, setPhotos] = useState<RoutePhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getRoutePhotos(routeId, controller.signal)
      .then((p) => {
        if (!controller.signal.aborted) setPhotos(p);
      })
      .catch(() => {
        // Ignore aborts from fast navigation; only reset on a real failure.
        if (!controller.signal.aborted) setPhotos([]);
      });
    return () => controller.abort();
  }, [routeId]);

  async function addPhoto() {
    if (!user) {
      router.push("/login");
      return;
    }
    try {
      const picked = await choosePhoto();
      if (!picked) return;
      setUploading(true);
      const created = await uploadRoutePhoto(routeId, () =>
        photoFormData(picked),
      );
      setPhotos((prev) => [created, ...prev]);
    } catch (e) {
      if (e instanceof PhotoPermissionError) explainPermission(e);
      else Alert.alert("Error", errorMessage(e, "Could not upload the photo."));
    } finally {
      setUploading(false);
    }
  }

  return (
    <View>
      <View style={styles.head}>
        <Text style={styles.title}>{tx("Photos", "Fotos")} ({photos.length})</Text>
        <Pressable
          style={[styles.addBtn, uploading && styles.off]}
          onPress={addPhoto}
          disabled={uploading}
          accessibilityRole="button"
          accessibilityLabel={tx("Add a photo", "Añadir foto")}
        >
          {uploading ? (
            <ActivityIndicator size="small" color="#15803d" />
          ) : (
            <>
              <Ionicons name="camera-outline" size={16} color="#15803d" />
              <Text style={styles.addText}>{tx("Add", "Añadir")}</Text>
            </>
          )}
        </Pressable>
      </View>

      {photos.length === 0 ? (
        <Text style={styles.empty}>
          {tx("No photos yet. Be the first to share what this trail looks like.", "Aún no hay fotos. Sé el primero en enseñar cómo es esta ruta.")}
        </Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.gallery}
        >
          {photos.map((p, i) => (
            <Pressable
              key={p.id}
              style={styles.item}
              onPress={() => setViewing(i)}
              accessibilityRole="imagebutton"
              accessibilityLabel={tx("Open photo", "Abrir foto")}
            >
              <Image source={{ uri: p.photo }} style={styles.photo} contentFit="cover" />
              <Text style={styles.by}>{tx("by", "de")} {p.user}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <PhotoViewer
        key={viewing ?? -1}
        index={viewing}
        onClose={() => setViewing(null)}
        photos={photos.map((p) => ({
          key: String(p.id),
          uri: p.photo,
          author: p.user,
          date: new Date(p.created_at).toLocaleDateString(),
          lat: p.point?.coordinates?.[1],
          lng: p.point?.coordinates?.[0],
        }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
  },
  title: { fontSize: 16, fontWeight: "700", color: "#111827" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#15803d",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minWidth: 64,
    justifyContent: "center",
  },
  off: { opacity: 0.6 },
  addText: { color: "#15803d", fontWeight: "600" },
  empty: { color: "#6b7280", marginTop: 10 },
  gallery: { marginTop: 10 },
  item: { marginRight: 10 },
  photo: { width: 160, height: 120, borderRadius: 10, backgroundColor: "#f1f5f0" },
  by: { fontSize: 11, color: "#6b7280", marginTop: 4 },
});
