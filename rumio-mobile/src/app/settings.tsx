import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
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

import { changePassword, errorMessage, updateAvatar, updateMe } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  choosePhoto,
  explainPermission,
  photoFormData,
  PhotoPermissionError,
} from "@/lib/photos";

export default function SettingsScreen() {
  const { user, refreshUser } = useAuth();
  const router = useRouter();
  const [name, setName] = useState(user?.name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  if (!user) {
    return (
      <View style={styles.center}>
        <Text>Log in to edit your profile.</Text>
      </View>
    );
  }

  async function changeAvatar() {
    try {
      const picked = await choosePhoto();
      if (!picked) return;
      setAvatarBusy(true);
      await updateAvatar(() => photoFormData(picked, "avatar"));
      await refreshUser();
    } catch (e) {
      if (e instanceof PhotoPermissionError) explainPermission(e);
      else Alert.alert("Error", errorMessage(e, "Could not update your photo."));
    } finally {
      setAvatarBusy(false);
    }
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
      <View style={styles.avatarRow}>
        <View style={styles.avatar}>
          {user.avatar ? (
            <Image source={{ uri: user.avatar }} style={styles.avatarImg} contentFit="cover" />
          ) : (
            <Text style={styles.avatarText}>
              {(user.name || user.username).charAt(0).toUpperCase()}
            </Text>
          )}
        </View>
        <Pressable
          style={styles.changePhoto}
          onPress={changeAvatar}
          disabled={avatarBusy}
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
        >
          {avatarBusy ? (
            <ActivityIndicator size="small" color="#15803d" />
          ) : (
            <Text style={styles.changePhotoText}>Change photo</Text>
          )}
        </Pressable>
      </View>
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
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 6 },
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
  changePhoto: {
    borderWidth: 1,
    borderColor: "#15803d",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minWidth: 130,
    alignItems: "center",
  },
  changePhotoText: { color: "#15803d", fontWeight: "600" },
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
