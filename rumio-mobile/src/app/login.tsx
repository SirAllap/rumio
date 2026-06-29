import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button, Input } from "@/components/ui";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { useAuth } from "@/lib/auth";
import { colors, spacing } from "@/lib/theme";

export default function LoginScreen() {
  const { login } = useAuth();
  const router = useRouter();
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
      setError("Invalid username or password.");
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={styles.container}>
      <Input
        placeholder="Username or email"
        autoCapitalize="none"
        value={username}
        onChangeText={setUsername}
      />
      <Input
        placeholder="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Button title="Log in" onPress={submit} loading={pending} size="lg" fullWidth />
      <GoogleSignInButton onError={setError} onSuccess={afterLogin} />
      <Link href="/forgot-password" style={styles.link}>
        Forgot your password?
      </Link>
      <Link href="/register" style={styles.link}>
        No account? Sign up
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: spacing.lg, backgroundColor: colors.surface },
  error: { color: colors.danger },
  link: { color: colors.primary, textAlign: "center", marginTop: spacing.md, fontWeight: "600" },
});
