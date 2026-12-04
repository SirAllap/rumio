import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  addRouteToCollection,
  createCollection,
  listMyCollections,
} from "@/lib/api";
import type { Collection } from "@/lib/types";
import { tx } from "@/lib/i18n";

export function AddToListModal({
  routeId,
  visible,
  onClose,
}: {
  routeId: number;
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [added, setAdded] = useState<Set<number>>(new Set());
  const [newName, setNewName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    listMyCollections()
      .then((d) => setCollections(d.results))
      .catch(() => setCollections([]))
      .finally(() => setLoading(false));
  }, [visible]);

  async function addTo(collectionId: number) {
    setBusy(true);
    try {
      await addRouteToCollection(collectionId, routeId);
      setAdded((s) => new Set(s).add(collectionId));
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  async function createAndAdd() {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const created = await createCollection({ name });
      await addRouteToCollection(created.id, routeId);
      setCollections((c) => [created, ...c]);
      setAdded((s) => new Set(s).add(created.id));
      setNewName("");
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable accessible={false} style={styles.backdrop} onPress={onClose}>
        <Pressable accessible={false} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]} onPress={(e) => e.stopPropagation()}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{tx("Add to list", "Añadir a una lista")}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} accessibilityLabel={tx("Close", "Cerrar")}>
              <Ionicons name="close" size={22} color="#746a5e" />
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator style={{ marginVertical: 20 }} color="#bf4e2a" />
          ) : collections.length === 0 ? (
            <Text style={styles.empty}>{tx("No lists yet — create one below.", "Aún no hay listas: crea una abajo.")}</Text>
          ) : (
            collections.map((c) => (
              <Pressable accessibilityRole="button"
                key={c.id}
                style={styles.row}
                disabled={busy || added.has(c.id)}
                onPress={() => addTo(c.id)}
              >
                <Text style={styles.rowText}>{c.name}</Text>
                {added.has(c.id) && (
                  <Ionicons name="checkmark" size={18} color="#bf4e2a" />
                )}
              </Pressable>
            ))
          )}

          <View style={styles.createRow}>
            <TextInput
              style={styles.input}
              placeholder={tx("New list name", "Nombre de la lista")}
              value={newName}
              onChangeText={setNewName}
            />
            <Pressable accessibilityRole="button"
              style={[styles.addBtn, (busy || !newName.trim()) && styles.addBtnOff]}
              disabled={busy || !newName.trim()}
              onPress={createAndAdd}
            >
              <Text style={styles.addBtnText}>{tx("Add", "Añadir")}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    paddingBottom: 32,
    maxHeight: "70%",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  title: { fontSize: 18, fontWeight: "700", color: "#22201d" },
  empty: { color: "#746a5e", paddingVertical: 16, textAlign: "center" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e8dfd2",
  },
  rowText: { fontSize: 15, color: "#22201d" },
  createRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  input: {
    color: "#22201d",
    flex: 1,
    borderWidth: 1,
    borderColor: "#d6caba",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addBtn: {
    backgroundColor: "#bf4e2a",
    borderRadius: 8,
    paddingHorizontal: 18,
    justifyContent: "center",
  },
  addBtnOff: { opacity: 0.5 },
  addBtnText: { color: "#fff", fontWeight: "700" },
});
