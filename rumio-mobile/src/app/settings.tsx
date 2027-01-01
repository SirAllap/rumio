import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import Constants from "expo-constants";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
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
import { BUILD } from "@/lib/appUpdate";
import { useAuth } from "@/lib/auth";
import {
  choosePhoto,
  explainPermission,
  photoFormData,
  PhotoPermissionError,
} from "@/lib/photos";
import { API_URL, WEB_URL } from "@/lib/config";
import { t, useLang, tx } from "@/lib/i18n";
import { useDark } from "@/lib/darkFlag";
import { isAdminUser } from "@/lib/premium";
import { getPrefs, updatePrefs, type MaxDrive } from "@/lib/prefs";
import { getDevPremium, setDevPremium } from "@/lib/premium";

export default function SettingsScreen() {
  const { user, refreshUser, logout } = useAuth();
  const router = useRouter();
  const [devPremium, setDevPremiumState] = useState(getDevPremium());
  useLang();
  const [prefs, setPrefsState] = useState(getPrefs());
  const choose = (patch: Partial<typeof prefs>) => setPrefsState(updatePrefs(patch));
  // Back from "Tus perros": show the names just edited.
  useFocusEffect(useCallback(() => setPrefsState(getPrefs()), []));
  useDark();
  const [name, setName] = useState(user?.name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [openProfile, setOpenProfile] = useState(false);
  const [openPw, setOpenPw] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [exporting, setExporting] = useState(false);

  if (!user) {
    return (
      <View style={styles.center}>
        <Text>{tx("Log in to edit your profile.", "Inicia sesión para editar tu perfil.")}</Text>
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
      else Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not update your photo.", "No se pudo cambiar tu foto.")));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function resendVerify() {
    setResending(true);
    try {
      await resendVerification();
      Alert.alert(tx("Sent", "Enviado"), tx("Verification email sent. Check your inbox.", "Te hemos enviado el correo de verificación. Revisa tu bandeja de entrada."));
    } catch {
      Alert.alert(tx("Error", "Error"), tx("Could not send the email. Please try again later.", "No se pudo enviar el correo. Inténtalo más tarde."));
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
      Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not export your data.", "No se pudieron exportar tus datos.")));
    } finally {
      setExporting(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      tx("Delete account?", "¿Borrar la cuenta?"),
      tx("This permanently anonymizes your account and signs you out. Your username, email and profile are erased and cannot be recovered. Routes and comments you shared remain but are no longer linked to you.", "Tu cuenta se anonimiza para siempre y se cierra la sesión. Tu usuario, correo y perfil se borran y no se pueden recuperar. Las rutas y comentarios que compartiste se quedan, pero ya no van unidos a ti."),
      [
        { text: tx("Cancel", "Cancelar"), style: "cancel" },
        {
          text: tx("Delete", "Borrar"),
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAccount();
              await logout();
              router.replace("/login");
            } catch (e) {
              Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not delete your account.", "No se pudo borrar tu cuenta.")));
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
      Alert.alert(tx("Saved", "Guardado"), tx("Your profile was updated.", "Tu perfil se ha actualizado."));
    } catch {
      Alert.alert(tx("Error", "Error"), tx("Could not save your profile.", "No se pudo guardar tu perfil."));
    } finally {
      setBusy(false);
    }
  }

  async function savePassword() {
    if (newPw.length < 8) {
      Alert.alert(tx("Too short", "Demasiado corta"), tx("New password must be at least 8 characters.", "La contraseña nueva debe tener al menos 8 caracteres."));
      return;
    }
    setBusy(true);
    try {
      await changePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      Alert.alert(tx("Done", "Hecho"), tx("Password changed.", "Contraseña cambiada."));
    } catch {
      Alert.alert(tx("Error", "Error"), tx("Current password is incorrect.", "La contraseña actual no es correcta."));
    } finally {
      setBusy(false);
    }
  }

  const admin = isAdminUser(user);

  function confirmLogout() {
    Alert.alert(t("set.logoutConfirm"), undefined, [
      { text: t("r.cancel"), style: "cancel" },
      {
        text: t("set.logout"),
        style: "destructive",
        onPress: async () => {
          await logout();
          router.replace("/login");
        },
      },
    ]);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {user.email_verified === false && (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>{t("set.verifyTitle")}</Text>
          <Text style={styles.bannerBody}>{t("set.verifyBody")}</Text>
          <Pressable accessibilityRole="button" style={styles.bannerBtn} onPress={resendVerify} disabled={resending}>
            <Text style={styles.bannerBtnText}>
              {resending ? t("set.sending") : t("set.verifyBtn")}
            </Text>
          </Pressable>
        </View>
      )}

      <Block title={t("set.account")}>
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
          <View style={{ flex: 1 }}>
            <Text style={styles.userName}>{user.name || user.username}</Text>
            <Text style={styles.userSub}>@{user.username}</Text>
          </View>
          <Pressable
            style={styles.changePhoto}
            onPress={changeAvatar}
            disabled={avatarBusy}
            accessibilityRole="button"
            accessibilityLabel={t("set.changePhoto")}
          >
            {avatarBusy ? (
              <ActivityIndicator size="small" color="#bf4e2a" />
            ) : (
              <Text style={styles.changePhotoText}>{t("set.changePhoto")}</Text>
            )}
          </Pressable>
        </View>

        <LinkRow
          label={t("set.editProfile")}
          icon={openProfile ? "chevron-up" : "chevron-down"}
          onPress={() => setOpenProfile((v) => !v)}
        />
        {openProfile && (
          <View style={styles.form}>
            <Text style={styles.label}>{t("set.name")}</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} />
            <Text style={styles.label}>{t("set.bio")}</Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={bio}
              onChangeText={setBio}
              multiline
            />
            <Pressable accessibilityRole="button" style={styles.btn} onPress={saveProfile} disabled={busy}>
              <Text style={styles.btnText}>{t("set.saveProfile")}</Text>
            </Pressable>
          </View>
        )}

        <LinkRow
          label={t("set.changePw")}
          icon={openPw ? "chevron-up" : "chevron-down"}
          onPress={() => setOpenPw((v) => !v)}
        />
        {openPw && (
          <View style={styles.form}>
            <Text style={styles.label}>{t("set.currentPw")}</Text>
            <TextInput style={styles.input} value={oldPw} onChangeText={setOldPw} secureTextEntry />
            <Text style={styles.label}>{t("set.newPw")}</Text>
            <TextInput style={styles.input} value={newPw} onChangeText={setNewPw} secureTextEntry />
            <Pressable accessibilityRole="button" style={styles.btn} onPress={savePassword} disabled={busy}>
              <Text style={styles.btnText}>{t("set.changePw")}</Text>
            </Pressable>
          </View>
        )}
      </Block>

      <Block title={t("set.appearance")}>
        <Text style={styles.label}>{t("set.theme")}</Text>
        <Chips
          value={prefs.theme}
          onChange={(v) => choose({ theme: v })}
          options={[
            ["auto", t("set.themeAuto")],
            ["light", t("set.themeLight")],
            ["dark", t("set.themeDark")],
          ]}
        />
        <Text style={styles.label}>{t("set.language")}</Text>
        <Chips
          value={prefs.language}
          onChange={(v) => choose({ language: v })}
          options={[
            ["auto", t("set.langAuto")],
            ["es", "Español"],
            ["en", "English"],
          ]}
        />
        <Text style={styles.label}>{t("set.units")}</Text>
        <Chips
          value={prefs.units}
          onChange={(v) => choose({ units: v })}
          options={[
            ["metric", t("set.metric")],
            ["imperial", t("set.imperial")],
          ]}
        />
        <Text style={styles.label}>{tx("Map layer", "Capa del mapa")}</Text>
        <Chips
          value={prefs.mapLayer}
          onChange={(v) => choose({ mapLayer: v })}
          options={[
            ["standard", tx("Map", "Mapa")],
            ["terrain", tx("Terrain", "Relieve")],
            ["satellite", tx("Satellite", "Satélite")],
          ]}
        />
        <Text style={styles.diag}>
          {tx(
            "Downloaded maps for no-signal areas show on “Map”.",
            "Los mapas descargados para zonas sin cobertura se ven en «Mapa»."
          )}
        </Text>
      </Block>

      <Block title={tx("Who you go with", "Con quién sales")}>
        <Text style={styles.label}>{tx("People (you included)", "Personas (contándote a ti)")}</Text>
        <Chips
          value={String(Math.min(prefs.people, 4)) as "1" | "2" | "3" | "4"}
          onChange={(v) => choose({ people: Number(v) })}
          options={[
            ["1", tx("Just me", "Solo yo")],
            ["2", "2"],
            ["3", "3"],
            ["4", "4+"],
          ]}
        />
        <Text style={styles.label}>{tx("Dogs", "Perros")}</Text>
        <Pressable
          style={styles.linkRow}
          onPress={() => router.push("/dogs")}
          accessibilityRole="button"
          accessibilityLabel={tx("Your dogs", "Tus perros")}
        >
          <Text style={styles.linkRowText}>
            {prefs.dogsInfo.length
              ? `🐾 ${prefs.dogsInfo.map((d, i) => d.name.trim() || tx(`Dog ${i + 1}`, `Perro ${i + 1}`)).join(", ")}`
              : tx("🐾 No dogs — add yours", "🐾 Sin perros — añade los tuyos")}
          </Text>
          <Ionicons name="chevron-forward" size={18} color="#a39787" />
        </Pressable>
        <Text style={styles.toggleHint}>
          {tx(
            "With your dogs' details: heat warnings for each one, water to carry, alerts on the trail (cattle grids, cliffs, roads), the season's risks, vets nearby and first aid.",
            "Con la ficha de tus perros: avisos de calor para cada uno, agua que llevar, alertas en el camino (pasos canadienses, cortados, carreteras), riesgos de temporada, veterinarios cerca y primeros auxilios.",
          )}
        </Text>
        <Text style={styles.label}>{tx("Directions by car with", "Para llegar en coche, abrir")}</Text>
        <Chips
          value={prefs.navApp}
          onChange={(v) => choose({ navApp: v })}
          options={[
            ["google", "Google Maps"],
            ["waze", "Waze"],
            ["ask", tx("Ask each time", "Preguntar")],
          ]}
        />
        <Text style={styles.toggleHint}>
          {tx(
            "Used by every \"How to get there\" button. \"Ask each time\" shows the phone's list of maps apps.",
            "Lo usan todos los botones de \"Cómo llegar\". \"Preguntar\" te enseña la lista de apps de mapas del móvil.",
          )}
        </Text>
        <Text style={styles.label}>{tx("How far you usually drive for a day out", "Hasta dónde soléis ir en el día")}</Text>
        <Chips
          value={String(prefs.maxDriveMin) as "60" | "90" | "120" | "180"}
          onChange={(v) => choose({ maxDriveMin: Number(v) as MaxDrive })}
          options={[
            ["60", tx("1 h by car", "1 h de coche")],
            ["90", "1 h 30"],
            ["120", "2 h"],
            ["180", "3 h"],
          ]}
        />
        <Text style={styles.toggleHint}>
          {tx(
            "Explore and the weekend plan only recommend routes within this drive, and only when the drive is worth the walk.",
            "Explorar y el plan del finde solo te recomiendan rutas a menos de ese tiempo en coche, y solo si el viaje compensa lo que vas a andar.",
          )}
        </Text>
      </Block>

      <Block title={t("set.navAlerts")}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleText}>
            <Text style={styles.toggleLabel}>{t("set.voice")}</Text>
            <Text style={styles.toggleHint}>{t("set.voiceHint")}</Text>
          </View>
          <Switch
            value={prefs.voice}
            onValueChange={(v) => choose({ voice: v })}
            accessibilityLabel={t("set.voice")}
            trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff"
          />
        </View>
        <Text style={styles.label}>{tx("My walking pace", "Mi ritmo al andar")}</Text>
        <Chips
          value={prefs.pace}
          onChange={(v) => choose({ pace: v })}
          options={[
            ["relaxed", tx("Relaxed", "Tranquilo")],
            ["normal", tx("Normal", "Normal")],
            ["fast", tx("Fast", "Rápido")],
          ]}
        />
        <Text style={styles.toggleHint}>
          {tx(
            "Used for route times: 3.5 / 4.2 / 5 km/h on the flat, plus climbs, descents and 20 % for breaks.",
            "Se usa para los tiempos: 3,5 / 4,2 / 5 km/h en llano, más subidas, bajadas y un 20 % de paradas.",
          )}
        </Text>
        <Text style={styles.label}>{t("set.offRoute")}</Text>
        <Chips
          value={String(prefs.offRouteM) as "30" | "50" | "100"}
          onChange={(v) => choose({ offRouteM: Number(v) as 30 | 50 | 100 })}
          options={[
            ["30", "30 m"],
            ["50", "50 m"],
            ["100", "100 m"],
          ]}
        />
        <Text style={styles.label}>{t("set.startRadius")}</Text>
        <Chips
          value={String(prefs.startRadiusM) as "50" | "100" | "200"}
          onChange={(v) => choose({ startRadiusM: Number(v) as 50 | 100 | 200 })}
          options={[
            ["50", "50 m"],
            ["100", "100 m"],
            ["200", "200 m"],
          ]}
        />
        <Toggle
          label={tx("Announce points of interest ahead", "Avisar de puntos de interés cercanos")}
          value={prefs.poiAlerts}
          onChange={(v) => choose({ poiAlerts: v })}
        />
        <Toggle
          label={t("set.sunsetAlert")}
          value={prefs.sunsetAlert}
          onChange={(v) => choose({ sunsetAlert: v })}
        />
        <Toggle
          label={t("set.stillAlert")}
          value={prefs.stillAlert}
          onChange={(v) => choose({ stillAlert: v })}
        />
        <Toggle
          label={t("set.rotateMap")}
          value={prefs.rotateMap}
          onChange={(v) => choose({ rotateMap: v })}
        />
        <Toggle
          label={t("set.recordFollow")}
          hint={t("set.recordFollowHint")}
          value={prefs.recordWhileFollowing}
          onChange={(v) => choose({ recordWhileFollowing: v })}
        />
        <Text style={styles.toggleHint}>{t("set.vibration")}</Text>
      </Block>

      <Block title={t("set.data")}>
        <LinkRow label={t("set.downloads")} icon="chevron-forward" onPress={() => router.push("/offline")} />
        <LinkRow
          label={exporting ? t("set.exporting") : t("set.export")}
          icon="download-outline"
          onPress={downloadData}
          disabled={exporting}
        />
      </Block>

      <Block title={t("set.help")}>
        <LinkRow label={t("set.privacy")} icon="open-outline" onPress={() => Linking.openURL(`${WEB_URL}/privacy`)} />
        <LinkRow label={t("set.terms")} icon="open-outline" onPress={() => Linking.openURL(`${WEB_URL}/terms`)} />
        <View style={styles.linkRow}>
          <Text style={styles.linkRowText}>{t("set.version")}</Text>
          <Text style={styles.toggleHint}>{Constants.expoConfig?.version ?? "1.0.0"}{BUILD ? ` (${BUILD})` : ""}</Text>
        </View>
      </Block>

      {admin && (
        <Block title={t("set.admin")}>
          <LinkRow label={t("set.moderation")} icon="open-outline" onPress={() => Linking.openURL(`${WEB_URL}/moderation`)} />
          <LinkRow label={t("set.adminPanel")} icon="open-outline" onPress={() => Linking.openURL(`${API_URL}/admin/`)} />
        </Block>
      )}

      <Pressable style={styles.logoutBtn} onPress={confirmLogout} accessibilityRole="button">
        <Ionicons name="log-out-outline" size={18} color="#bf4e2a" />
        <Text style={styles.logoutText}>{t("set.logout")}</Text>
      </Pressable>

      <Block title={t("set.danger")} danger>
        <LinkRow label={t("set.deleteAccount")} icon="trash-outline" onPress={confirmDelete} danger />
      </Block>

      {__DEV__ && (
        <Block title={tx("Developer", "Desarrollo")}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.toggleLabel}>{tx("Premium preview", "Vista previa Premium")}</Text>
              <Text style={styles.toggleHint}>
                Unlock premium features locally (dev builds only — the server
                still enforces premium).
              </Text>
            </View>
            <Switch
              accessibilityLabel={tx("Premium preview", "Vista previa Premium")}
              value={devPremium}
              onValueChange={(v) => {
                setDevPremium(v);
                setDevPremiumState(v);
              }}
              trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff"
            />
          </View>
          <Text style={styles.toggleHint}>
            Account premium: {user.is_premium ? "yes" : "no"}
          </Text>
        </Block>
      )}

      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
        <Text style={styles.backText}>{t("set.done")}</Text>
      </Pressable>
    </ScrollView>
  );
}

/** A titled card that groups related settings. */
function Block({
  title,
  danger,
  children,
}: {
  title: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.block, danger && styles.blockDanger]}>
      <Text style={[styles.blockTitle, danger && styles.blockTitleDanger]}>{title}</Text>
      {children}
    </View>
  );
}

function LinkRow({
  label,
  icon,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable style={styles.linkRow} onPress={onPress} disabled={disabled} accessibilityRole="button">
      <Text style={[styles.linkRowText, danger && { color: "#dc2626" }]}>{label}</Text>
      <Ionicons name={icon} size={18} color={danger ? "#dc2626" : "#a39787"} />
    </Pressable>
  );
}

function Toggle({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleText}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {hint ? <Text style={styles.toggleHint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff"
        accessibilityLabel={label}
      />
    </View>
  );
}

function Chips<V extends string>({
  value,
  onChange,
  options,
}: {
  value: V;
  onChange: (v: V) => void;
  options: readonly (readonly [V, string])[];
}) {
  return (
    <View style={styles.chipRow}>
      {options.map(([v, label]) => (
        <Pressable
          key={v}
          onPress={() => onChange(v)}
          style={[styles.chip, value === v && styles.chipActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: value === v }}
        >
          <Text style={[styles.chipText, value === v && styles.chipTextActive]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f6f1e9" },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  block: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    padding: 14,
    gap: 6,
  },
  blockDanger: { borderColor: "#fecaca" },
  blockTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#746a5e",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  blockTitleDanger: { color: "#dc2626" },
  form: { paddingBottom: 8, gap: 2 },
  userName: { fontSize: 16, fontWeight: "800", color: "#22201d" },
  userSub: { fontSize: 13, color: "#746a5e" },
  diag: { fontSize: 11, color: "#746a5e", marginTop: 4 },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderColor: "#bf4e2a",
    borderRadius: 12,
    paddingVertical: 13,
    backgroundColor: "#fff",
  },
  logoutText: { color: "#bf4e2a", fontWeight: "800", fontSize: 15 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  section: { fontSize: 18, fontWeight: "800", color: "#22201d", marginBottom: 8 },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 6 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#f8e4d9",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: { width: "100%", height: "100%" },
  avatarText: { fontSize: 28, fontWeight: "800", color: "#bf4e2a" },
  changePhoto: {
    borderWidth: 1,
    borderColor: "#bf4e2a",
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minWidth: 130,
    alignItems: "center",
  },
  changePhotoText: { color: "#bf4e2a", fontWeight: "600" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6caba",
  },
  chipActive: { backgroundColor: "#22201d", borderColor: "#22201d" },
  chipText: { color: "#5f574d", fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: "#f6f1e9", fontWeight: "800" },
  label: { fontSize: 13, color: "#746a5e", marginTop: 10, marginBottom: 4 },
  input: {
    color: "#22201d",
    height: 44,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  multiline: { height: 88, paddingTop: 10, textAlignVertical: "top" },
  btn: {
    marginTop: 14,
    backgroundColor: "#bf4e2a",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700" },
  back: { marginTop: 24, alignItems: "center" },
  backText: { color: "#bf4e2a", fontWeight: "600" },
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
  toggleLabel: { fontSize: 15, fontWeight: "700", color: "#22201d" },
  toggleHint: { fontSize: 12, color: "#746a5e", marginTop: 2 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e8dfd2",
  },
  linkRowText: { fontSize: 15, color: "#22201d" },
});
