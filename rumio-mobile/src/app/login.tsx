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

import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { Button, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { colors, radius, spacing, typography } from "@/lib/theme";

export default function LoginScreen() {
  const { login } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Login can be reached with no back target (deep link, or a
  // router.replace("/login") from a gated screen). Fall back to a safe route so
  // a successful sign-in always lands the user in the app.
  function afterLogin() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }

  async function submit() {
    setError(null);
    setPending(true);
    try {
      await login(username.trim(), password);
      afterLogin();
    } catch {
      setError(tx("Invalid username or password.", "Usuario o contraseña incorrectos."));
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
        {/* Branded hero */}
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
            <Ionicons name="trail-sign" size={30} color={colors.white} />
          </View>
          <Text style={styles.brand}>Rumio</Text>
          <Text style={styles.tagline}>{tx("Find your next trail.", "Encuentra tu próxima ruta.")}</Text>
        </View>

        {/* Form sheet */}
        <View style={styles.sheet}>
          <Text style={styles.title}>{tx("Welcome back", "Hola de nuevo")}</Text>
          <Text style={styles.subtitle}>{tx("Log in to pick up where you left off.", "Inicia sesión para seguir donde lo dejaste.")}</Text>

          <Input
            placeholder={tx("Username or email", "Usuario o correo")}
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={setUsername}
            returnKeyType="next"
          />
          <Input
            placeholder={tx("Password", "Contraseña")}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            returnKeyType="go"
            onSubmitEditing={submit}
          />

          {error && <Text style={styles.error}>{error}</Text>}

          <Button title={tx("Log in", "Entrar")} onPress={submit} loading={pending} size="lg" fullWidth />

          <Link href="/forgot-password" style={styles.forgot}>
            {tx("Forgot your password?", "¿Has olvidado la contraseña?")}
          </Link>

          <View style={styles.divider}>
            <View style={styles.line} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.line} />
          </View>

          <GoogleSignInButton onError={setError} onSuccess={afterLogin} />

          <View style={styles.footer}>
            <Text style={styles.footerText}>{tx("No account? ", "¿No tienes cuenta? ")}</Text>
            <Link href="/register" style={styles.footerLink}>
              {tx("Sign up — it's free", "Regístrate gratis")}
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
  brandMark: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  brand: { fontSize: 30, fontWeight: "800", color: colors.white, letterSpacing: 0.5 },
  tagline: { fontSize: 15, color: colors.primarySurface, marginTop: spacing.xs },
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
  forgot: {
    color: colors.primary,
    fontWeight: "600",
    fontSize: 14,
    textAlign: "center",
  },
  divider: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.textFaint, fontSize: 13 },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: spacing.sm },
  footerText: { color: colors.textMuted, fontSize: 14 },
  footerLink: { color: colors.primary, fontWeight: "700", fontSize: 14 },
});
