"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

import { AuthForm } from "@/components/auth/AuthForm";
import { Dialog } from "@/components/ui/dialog";
import { useAuth } from "@/lib/auth";

interface LoginGateValue {
  /**
   * Ensures the user is authenticated before a gated action runs. If already
   * logged in, resolves `true` immediately. Otherwise it pops the login modal
   * and resolves `true` once they sign in (so the caller can resume the
   * action) or `false` if they dismiss it.
   *
   *   if (!(await requireAuth("Log in to like routes"))) return;
   */
  requireAuth: (feature?: string) => Promise<boolean>;
}

const LoginGateContext = createContext<LoginGateValue | null>(null);

const DEFAULT_DESCRIPTION =
  "Log in or create a free account to continue. It only takes a few seconds.";

export function LoginGateProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [feature, setFeature] = useState<string | null>(null);
  // Resolver for the in-flight requireAuth() promise.
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
  }, []);

  const requireAuth = useCallback(
    (msg?: string) => {
      if (user) return Promise.resolve(true);
      setFeature(msg ?? null);
      setOpen(true);
      return new Promise<boolean>((resolve) => {
        // Resolve any prior unsettled gate as dismissed before replacing it.
        resolver.current?.(false);
        resolver.current = resolve;
      });
    },
    [user],
  );

  return (
    <LoginGateContext.Provider value={{ requireAuth }}>
      {children}
      <Dialog
        open={open}
        onClose={() => settle(false)}
        title="Welcome to Rumio"
        description={feature ?? DEFAULT_DESCRIPTION}
      >
        <AuthForm onSuccess={() => settle(true)} />
      </Dialog>
    </LoginGateContext.Provider>
  );
}

export function useLoginGate() {
  const ctx = useContext(LoginGateContext);
  if (!ctx)
    throw new Error("useLoginGate must be used within a LoginGateProvider");
  return ctx;
}
