import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  changePassword,
  deleteAccount,
  errorMessage,
  exportMyData,
  resendVerification,
  updateAvatar,
  updateMe,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  choosePhoto,
  explainPermission,
  photoFormData,
  PhotoPermissionError,
} from "@/lib/photos";
import { WEB_URL } from "@/lib/config";
import { t, useLang } from "@/lib/i18n";
import { getThemePref, setThemePref, type ThemePref } from "@/lib/darkMode";
import { getPrefs, updatePrefs } from "@/lib/prefs";
import { getDevPremium, setDevPremium } from "@/lib/premium";

export default function SettingsScreen() {
  const { user, refreshUser, logout } = useAuth();
  const router = useRouter();
  const [devPremium, setDevPremiumState] = useState(getDevPremium());
  useLang();
  const [prefs, setPrefsState] = useState(getPrefs());
  const choose = (patch: Partial<typeof prefs>) => setPrefsState(updatePrefs(patch));
  const [theme, setThemeState] = useState<ThemePref>(getThemePref());
  const [name, setName] = useState(user?.name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [exporting, setExporting] = useState(false);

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

  async function resendVerify() {
    setResending(true);
    try {
      await resendVerification();
      Alert.alert("Sent", "Verification email sent. Check your inbox.");
    } catch {
      Alert.alert("Error", "Could not send the email. Please try again later.");
    } finally {
      setResending(false);
    }
  }

  async function downloadData() {
    setExporting(true);
    try {
      const data = await exportMyData();
      const file = new File(Paths.cache, "rumio-data-export.json");
      file.create({ overwrite: true });
      file.write(JSON.stringify(data, null, 2));
      await Share.share(
        Platform.OS === "ios"
          ? { url: file.uri }
          : { message: file.uri, title: "rumio-data-export.json" },
      );
    } catch (e) {
      Alert.alert("Error", errorMessage(e, "Could not export your data."));
    } finally {
      setExporting(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      "Delete account?",
      "This permanently anonymizes your account and signs you out. Your username, email and profile are erased and cannot be recovered. Routes and comments you shared remain but are no longer linked to you.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAccount();
              await logout();
              router.replace("/login");
            } catch (e) {
              Alert.alert("Error", errorMessage(e, "Could not delete your account."));
            }
          },
        },
      ],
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
      {user.email_verified === false && (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>Verify your email</Text>
          <Text style={styles.bannerBody}>
            Verifying keeps your account recoverable if you forget your password.
          </Text>
          <Pressable
            style={styles.bannerBtn}
            onPress={resendVerify}
            disabled={resending}
          >
            <Text style={styles.bannerBtnText}>
              {resending ? "Sending…" : "Resend verification email"}
            </Text>
          </Pressable>
        </View>
      )}
      <Text style={styles.section}>{t("set.language")}</Text>
      <View style={styles.chipRow}>
        {([
          ["auto", t("set.langAuto")],
          ["es", "Español"],
          ["en", "English"],
        ] as const).map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => choose({ language: value })}
            style={[styles.chip, prefs.language === value && styles.chipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: prefs.language === value }}
          >
            <Text style={[styles.chipText, prefs.language === value && styles.chipTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={[styles.section, { marginTop: 18 }]}>{t("set.theme")}</Text>
      <View style={styles.chipRow}>
        {([
          ["auto", t("set.themeAuto")],
          ["light", t("set.themeLight")],
          ["dark", t("set.themeDark")],
        ] as const).map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => {
              setThemePref(value);
              setThemeState(value);
            }}
            style={[styles.chip, theme === value && styles.chipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: theme === value }}
          >
            <Text style={[styles.chipText, theme === value && styles.chipTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.toggleHint}>{t("set.themeHint")}</Text>

      <Text style={[styles.section, { marginTop: 18 }]}>{t("set.units")}</Text>
      <View style={styles.chipRow}>
        {([
          ["metric", t("set.metric")],
          ["imperial", t("set.imperial")],
        ] as const).map(([value, label]) => (
          <Pressable
            key={value}
            onPress={() => choose({ units: value })}
            style={[styles.chip, prefs.units === value && styles.chipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: prefs.units === value }}
          >
            <Text style={[styles.chipText, prefs.units === value && styles.chipTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={[styles.toggleRow, { marginTop: 14 }]}>
        <View style={styles.toggleText}>
          <Text style={styles.toggleLabel}>{t("set.voice")}</Text>
          <Text style={styles.toggleHint}>{t("set.voiceHint")}</Text>
        </View>
        <Switch
          value={prefs.voice}
          onValueChange={(v) => choose({ voice: v })}
          trackColor={{ true: "#15803d" }}
        />
      </View>

      <Text style={[styles.section, { marginTop: 22 }]}>Profile</Text>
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

      <Text style={[styles.section, { marginTop: 28 }]}>Offline</Text>
      <Pressable style={styles.linkRow} onPress={() => router.push("/offline")}>
        <Text style={styles.linkRowText}>Downloaded routes</Text>
        <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
      </Pressable>

      <Text style={[styles.section, { marginTop: 28 }]}>Legal</Text>
      <Pressable
        style={styles.linkRow}
        onPress={() => Linking.openURL(`${WEB_URL}/privacy`)}
      >
        <Text style={styles.linkRowText}>Privacy Policy</Text>
        <Ionicons name="open-outline" size={18} color="#9ca3af" />
      </Pressable>
      <Pressable
        style={styles.linkRow}
        onPress={() => Linking.openURL(`${WEB_URL}/terms`)}
      >
        <Text style={styles.linkRowText}>Terms of Service</Text>
        <Ionicons name="open-outline" size={18} color="#9ca3af" />
      </Pressable>

      <Text style={[styles.section, { marginTop: 28 }]}>Account</Text>
      <Pressable style={styles.linkRow} onPress={downloadData} disabled={exporting}>
        <Text style={styles.linkRowText}>
          {exporting ? "Preparing…" : "Download my data"}
        </Text>
        <Ionicons name="download-outline" size={18} color="#9ca3af" />
      </Pressable>
      <Pressable style={styles.linkRow} onPress={confirmDelete}>
        <Text style={[styles.linkRowText, { color: "#dc2626" }]}>
          Delete account
        </Text>
        <Ionicons name="trash-outline" size={18} color="#dc2626" />
      </Pressable>

      {__DEV__ && (
        <>
          <Text style={[styles.section, { marginTop: 28 }]}>Developer</Text>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.toggleLabel}>Premium preview</Text>
              <Text style={styles.toggleHint}>
                Unlock premium features locally (dev builds only — the server
                still enforces premium).
              </Text>
            </View>
            <Switch
              value={devPremium}
              onValueChange={(v) => {
                setDevPremium(v);
                setDevPremiumState(v);
              }}
              trackColor={{ true: "#15803d" }}
            />
          </View>
          <Text style={styles.toggleHint}>
            Account premium: {user.is_premium ? "yes" : "no"}
          </Text>
        </>
      )}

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
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d1d5db",
  },
  chipActive: { backgroundColor: "#dcfce7", borderColor: "#15803d" },
  chipText: { color: "#4b5563", fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: "#15803d", fontWeight: "800" },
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
  banner: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fcd34d",
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
    gap: 6,
  },
  bannerTitle: { fontSize: 15, fontWeight: "800", color: "#92400e" },
  bannerBody: { fontSize: 13, color: "#92400e" },
  bannerBtn: {
    marginTop: 4,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#b45309",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bannerBtnText: { color: "#b45309", fontWeight: "700" },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  toggleText: { flex: 1 },
  toggleLabel: { fontSize: 15, fontWeight: "700", color: "#111827" },
  toggleHint: { fontSize: 12, color: "#6b7280", marginTop: 2 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e5e7eb",
  },
  linkRowText: { fontSize: 15, color: "#111827" },
});
