"use client";

import { useState } from "react";

import {
  PasswordStrength,
  meetsPasswordRequirements,
} from "@/components/auth/PasswordStrength";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useAuth } from "@/lib/auth";
import { formatApiError } from "@/lib/utils";

type Mode = "login" | "register";

/**
 * Compact email + Google auth form shared by the login modal and the standalone
 * auth pages. Calls `onSuccess` once the user is authenticated so the caller can
 * close a modal / resume a gated action.
 */
export function AuthForm({
  onSuccess,
  initialMode = "login",
}: {
  onSuccess?: () => void;
  initialMode?: Mode;
}) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState("");
  const passwordOk = mode === "login" || meetsPasswordRequirements(password);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(e.currentTarget);
    try {
      if (mode === "login") {
        await login(
          form.get("username") as string,
          form.get("password") as string,
        );
      } else {
        await register({
          username: form.get("username") as string,
          email: form.get("email") as string,
          password: form.get("password") as string,
          name: (form.get("name") as string) || undefined,
        });
      }
      onSuccess?.();
    } catch (err) {
      setError(
        mode === "login"
          ? "Invalid username or password."
          : formatApiError(err, "Registration failed."),
      );
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <GoogleSignInButton onError={setError} onSuccess={onSuccess} />

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or {mode === "login" ? "log in" : "sign up"} with email
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={submit} className="space-y-3">
        <div>
          <Label htmlFor="af-username">
            {mode === "login" ? "Username or email" : "Username"}
          </Label>
          <Input
            id="af-username"
            name="username"
            required
            autoComplete="username"
          />
        </div>

        {mode === "register" && (
          <div>
            <Label htmlFor="af-email">Email</Label>
            <Input
              id="af-email"
              name="email"
              type="email"
              required
              autoComplete="email"
            />
          </div>
        )}

        <div>
          <Label htmlFor="af-password">Password</Label>
          <PasswordInput
            id="af-password"
            name="password"
            required
            minLength={mode === "register" ? 8 : undefined}
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby={
              mode === "register" ? "af-password-req" : undefined
            }
          />
          {mode === "register" && (
            <div id="af-password-req">
              <PasswordStrength password={password} />
            </div>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button
          type="submit"
          className="w-full"
          disabled={pending || !passwordOk}
        >
          {pending
            ? mode === "login"
              ? "Logging in…"
              : "Creating account…"
            : mode === "login"
              ? "Log in"
              : "Sign up"}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {mode === "login" ? "No account yet?" : "Already have an account?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError(null);
            setPassword("");
          }}
          className="font-medium text-primary underline"
        >
          {mode === "login" ? "Sign up" : "Log in"}
        </button>
      </p>
    </div>
  );
}
