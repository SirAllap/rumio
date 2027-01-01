import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { tx } from "@/lib/i18n";
import { Link, useRouter } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GOOGLE_ENABLED, GoogleSignInButton } from "@/components/GoogleSignInButton";
import { Button, Input } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { colors, radius, spacing, typography } from "@/lib/theme";

const LOGO = require("../../assets/images/icon.png");

export default function RegisterScreen() {
  const { register } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [form, setForm] = useState({ username: "", name: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    setError(null);
    setPending(true);
    try {
      await register({
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        name: form.name.trim() || undefined,
      });
      router.replace("/(tabs)/profile");
    } catch (e) {
      setError(errorMessage(e, tx("Registration failed.", "No se pudo crear la cuenta.")));
    } finally {
      setPending(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Branded hero with the launch-promo hook */}
        <View style={[styles.hero, { paddingTop: insets.top + spacing.lg }]}>
          {router.canGoBack() && (
            <Pressable
              onPress={() => router.back()}
              style={styles.back}
              accessibilityRole="button"
              accessibilityLabel={tx("Go back", "Volver")}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={24} color={colors.white} />
            </Pressable>
          )}
          <View style={styles.brandMark}>
            <Image source={LOGO} style={styles.logo} contentFit="contain" />
          </View>
          <Text style={styles.brand}>{tx("Join Rumio", "Únete a Rumio")}</Text>
          <View style={styles.promoPill}>
            <Ionicons name="sparkles" size={14} color={colors.primary} />
            <Text style={styles.promoText}>{tx("6 months of Premium included — free", "6 meses de Premium incluidos, gratis")}</Text>
          </View>
        </View>

        {/* Form sheet */}
        <View style={styles.sheet}>
          <Text style={styles.title}>{tx("Create your free account", "Crea tu cuenta gratis")}</Text>
          <Text style={styles.subtitle}>
            {tx("Premium unlocks automatically — no card, no payment.", "Premium se activa solo: sin tarjeta y sin pagar nada.")}
          </Text>

          <Input
            placeholder={tx("Username", "Usuario")}
            autoCapitalize="none"
            autoCorrect={false}
            value={form.username}
            onChangeText={set("username")}
          />
          <Input
            placeholder={tx("Name (optional)", "Nombre (opcional)")}
            value={form.name}
            onChangeText={set("name")}
          />
          <Input
            placeholder={tx("Email", "Correo")}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={form.email}
            onChangeText={set("email")}
          />
          <Input
            placeholder={tx("Password (min 8 characters)", "Contraseña (mín. 8 caracteres)")}
            secureTextEntry
            value={form.password}
            onChangeText={set("password")}
            onSubmitEditing={submit}
            returnKeyType="go"
          />

          {error && <Text style={styles.error}>{error}</Text>}

          <Button title={tx("Sign up", "Crear cuenta")} onPress={submit} loading={pending} size="lg" fullWidth />

          {GOOGLE_ENABLED ? (
            <View style={styles.divider}>
              <View style={styles.line} />
              <Text style={styles.dividerText}>{tx("or", "o")}</Text>
              <View style={styles.line} />
            </View>
          ) : null}

          <GoogleSignInButton
            onError={setError}
            onSuccess={() => router.replace("/(tabs)/profile")}
          />

          <View style={styles.footer}>
            <Text style={styles.footerText}>{tx("Already have an account? ", "¿Ya tienes cuenta? ")}</Text>
            <Link href="/login" style={styles.footerLink}>
              {tx("Log in", "Entrar")}
            </Link>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.primary },
  scroll: { flexGrow: 1, backgroundColor: colors.surface },
  hero: {
    backgroundColor: colors.primary,
    alignItems: "center",
    paddingBottom: spacing.xxl + spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  back: { position: "absolute", left: spacing.lg, top: spacing.lg, zIndex: 1 },
  brandMark: { width: 72, height: 72, borderRadius: 18, overflow: "hidden" },
  logo: { width: 72, height: 72 },
  brand: { fontSize: 28, fontWeight: "800", color: colors.white, letterSpacing: 0.5 },
  promoPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    marginTop: spacing.md,
  },
  promoText: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  sheet: {
    flex: 1,
    backgroundColor: colors.surface,
    marginTop: -spacing.xxl,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    paddingTop: spacing.xxl,
    gap: spacing.lg,
  },
  title: { ...typography.h1, fontSize: 24 },
  subtitle: { ...typography.body, color: colors.textMuted, marginTop: -spacing.sm },
  error: { color: colors.danger, fontSize: 13 },
  divider: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.textFaint, fontSize: 13 },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: spacing.sm },
  footerText: { color: colors.textMuted, fontSize: 14 },
  footerLink: { color: colors.primary, fontWeight: "700", fontSize: 14 },
});
