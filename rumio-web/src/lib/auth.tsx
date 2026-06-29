"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import * as api from "./api";
import { onTokenChange, tokenStore } from "./api";
import type { User } from "./types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (data: {
    username: string;
    email: string;
    password: string;
    name?: string;
  }) => Promise<void>;
  socialLogin: (provider: "google" | "apple", idToken: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    // No in-memory access token and no prior session → definitely logged out.
    // When a session cookie likely exists (hasSession) but the access token was
    // lost on reload, getMe's 401 triggers a silent cookie-backed refresh.
    if (!tokenStore.access && !tokenStore.hasSession()) {
      setUser(null);
      return;
    }
    try {
      setUser(await api.getMe());
    } catch {
      tokenStore.clear();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  // Propagate logout / token rotation across tabs: when another tab clears or
  // rotates the tokens, re-resolve our auth state here too (#98).
  useEffect(() => onTokenChange(() => void refreshUser()), [refreshUser]);

  const login = useCallback(
    async (username: string, password: string) => {
      // api.login sets the in-memory access token and the session flag; the
      // refresh token is in an httpOnly cookie set by the BFF.
      await api.login({ username, password });
      await refreshUser();
    },
    [refreshUser]
  );

  const register = useCallback(
    async (data: {
      username: string;
      email: string;
      password: string;
      name?: string;
    }) => {
      await api.register(data);
      await login(data.username, data.password);
    },
    [login]
  );

  const socialLogin = useCallback(
    async (provider: "google" | "apple", idToken: string) => {
      await api.socialLogin(provider, idToken);
      await refreshUser();
    },
    [refreshUser]
  );

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, socialLogin, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
