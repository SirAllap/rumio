import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { RouteCard } from "@/components/RouteCard";
import { deleteCollection, getCollection } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { CollectionDetail } from "@/lib/types";
import { tx } from "@/lib/i18n";

export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [collection, setCollection] = useState<CollectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    getCollection(id)
      .then(setCollection)
      .catch(() => setCollection(null))
      .finally(() => setLoading(false));
  }, [id]);

  function confirmDelete() {
    if (!collection) return;
    Alert.alert(tx("Delete list", "Borrar lista"), tx(`Delete "${collection.name}"?`, `¿Borrar «${collection.name}»?`), [
      { text: tx("Cancel", "Cancelar"), style: "cancel" },
      {
        text: tx("Delete", "Borrar"),
        style: "destructive",
        onPress: async () => {
          setDeleting(true);
          try {
            await deleteCollection(collection.id);
            router.back();
          } catch {
            Alert.alert(tx("Error", "Error"), tx("Could not delete the list.", "No se pudo borrar la lista."));
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;
  if (!collection)
    return (
      <View style={styles.center}>
        <Text style={styles.empty}>{tx("This list doesn't exist or is private.", "Esta lista no existe o es privada.")}</Text>
      </View>
    );

  const isOwner = user?.username === collection.owner;

  return (
    <>
      <Stack.Screen options={{ title: collection.name }} />
      <FlatList
        style={styles.container}
        data={collection.routes}
        keyExtractor={(r) => String(r.id)}
        renderItem={({ item }) => <RouteCard route={item} />}
        contentContainerStyle={{ padding: 12 }}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.meta}>
              {tx("by", "de")} @{collection.owner} · {collection.route_count}{" "}
              {collection.route_count === 1 ? tx("route", "ruta") : tx("routes", "rutas")}
              {collection.is_public ? "" : tx(" · Private", " · Privada")}
            </Text>
            {collection.description ? (
              <Text style={styles.desc}>{collection.description}</Text>
            ) : null}
            {isOwner && (
              <Pressable accessibilityRole="button"
                style={[styles.deleteBtn, deleting && { opacity: 0.6 }]}
                onPress={confirmDelete}
                disabled={deleting}
                accessibilityState={{ busy: deleting }}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#dc2626" />
                ) : (
                  <Ionicons name="trash-outline" size={16} color="#dc2626" />
                )}
                <Text style={styles.deleteText}>
                  {deleting ? tx("Deleting…", "Borrando…") : tx("Delete list", "Borrar lista")}
                </Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>{tx("No routes in this list yet.", "Aún no hay rutas en esta lista.")}</Text>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  header: { paddingBottom: 8, gap: 6 },
  meta: { color: "#6b7280", fontSize: 13 },
  desc: { color: "#374151", fontSize: 14, lineHeight: 20 },
  deleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 4,
  },
  deleteText: { color: "#dc2626", fontWeight: "600" },
  empty: { textAlign: "center", color: "#6b7280", marginTop: 30 },
});
