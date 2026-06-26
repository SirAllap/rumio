import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { changePassword, updateMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SettingsScreen() {
  const { user, refreshUser } = useAuth();
  const router = useRouter();
  const [name, setName] = useState(user?.name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <View style={styles.center}>
        <Text>Log in to edit your profile.</Text>
      </View>
    );
  }

  async function saveProfile() {
    setBusy(true);
    try {
      await updateMe({ name, bio });
      await refreshUser();
      Alert.alert("Saved", "Your profile was updated.");
    } catch {
      Alert.alert("Error", "Could not save your profile.");
    } finally {
      setBusy(false);
    }
  }

  async function savePassword() {
    if (newPw.length < 8) {
      Alert.alert("Too short", "New password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      Alert.alert("Done", "Password changed.");
    } catch {
      Alert.alert("Error", "Current password is incorrect.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.section}>Profile</Text>
      <Text style={styles.label}>Name</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} />
      <Text style={styles.label}>Bio</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        value={bio}
        onChangeText={setBio}
        multiline
      />
      <Pressable style={styles.btn} onPress={saveProfile} disabled={busy}>
        <Text style={styles.btnText}>Save profile</Text>
      </Pressable>

      <Text style={[styles.section, { marginTop: 28 }]}>Change password</Text>
      <Text style={styles.label}>Current password</Text>
      <TextInput style={styles.input} value={oldPw} onChangeText={setOldPw} secureTextEntry />
      <Text style={styles.label}>New password</Text>
      <TextInput style={styles.input} value={newPw} onChangeText={setNewPw} secureTextEntry />
      <Pressable style={styles.btn} onPress={savePassword} disabled={busy}>
        <Text style={styles.btnText}>Change password</Text>
      </Pressable>

      <Pressable onPress={() => router.back()} style={styles.back}>
        <Text style={styles.backText}>Done</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  section: { fontSize: 18, fontWeight: "800", color: "#111827", marginBottom: 8 },
  label: { fontSize: 13, color: "#6b7280", marginTop: 10, marginBottom: 4 },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  multiline: { height: 88, paddingTop: 10, textAlignVertical: "top" },
  btn: {
    marginTop: 14,
    backgroundColor: "#15803d",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700" },
  back: { marginTop: 24, alignItems: "center" },
  backText: { color: "#15803d", fontWeight: "600" },
});
