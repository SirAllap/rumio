import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import * as api from "./api";
import { registerDeviceForPush, unregisterDeviceForPush } from "./push";
import { clearApiCache, loadApiCache } from "./apiCache";
import { clearOutings, getOutings } from "./outings";
import { cancelPlanAlerts } from "./planAlerts";
import { cacheUser, clearCachedUser, getCachedUser } from "./session";
import type { User } from "./types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  socialLogin: (provider: "google" | "apple", idToken: string) => Promise<void>;
  register: (data: {
    username: string;
    email: string;
    password: string;
    name?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function warmCache(username: string) {
  const calls: (() => Promise<unknown>)[] = [
    () => api.getUserRoutes(username, 1),
    () => api.getUserStats(username),
    () => api.getUserBadges(username),
    () => api.listMyCollections(),
    () => api.getSaved(1),
  ];
  // One after another: never compete with what the screen on display asks for.
  void calls.reduce<Promise<unknown>>((p, c) => p.then(() => c().catch(() => undefined)), Promise.resolve());
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const hydrate = useCallback(async () => {
    try {
      const me = await api.getMe();
      setUser(me);
      // Persist for offline launches so the app shows you logged in with no signal.
      void cacheUser(me);
      // Register this device for push so the web's "send to phone" can reach
      // it. Best-effort and idempotent — never blocks or fails hydration.
      void registerDeviceForPush();
      // Fill the phone's copy of the screens you use most, so they open at
      // once next time (and with no signal) even if you didn't visit them.
      warmCache(me.username);
    } catch (err) {
      // Only treat a genuine auth failure (401/403) as an invalid session and
      // wipe tokens. A transient network/timeout error at launch (common for
      // an offline-first outdoor app) must NOT log the user out.
      if (err instanceof api.ApiError && (err.status === 401 || err.status === 403)) {
        await api.clearTokens();
        await clearCachedUser();
        for (const o of getOutings()) void cancelPlanAlerts(o.route.id);
    clearOutings();
    clearApiCache();
        setUser(null);
      } else if (api.hasSession()) {
        // Offline / transient: keep the user signed in by restoring the cached
        // profile, so authed screens (profile, downloads) work with no signal.
        const cached = await getCachedUser();
        if (cached) setUser(cached);
      }
    }
  }, []);

  useEffect(() => {
    (async () => {
      await Promise.all([api.loadTokens(), loadApiCache()]);
      // Show the last known profile at once: the free server can take up to a
      // minute to wake, and until /me answered every screen thought you were
      // logged out ("Inicia sesión…" in Community, empty Profile). hydrate()
      // then refreshes it, or logs out if the server rejects the session.
      if (api.hasSession()) {
        const cached = await getCachedUser().catch(() => null);
        if (cached) {
          setUser(cached);
          setLoading(false);
        }
      }
      await hydrate();
      setLoading(false);
    })();
  }, [hydrate]);

  const login = useCallback(
    async (username: string, password: string) => {
      const tokens = await api.login({ username, password });
      await api.setTokens(tokens);
      await hydrate();
    },
    [hydrate]
  );

  const socialLogin = useCallback(
    async (provider: "google" | "apple", idToken: string) => {
      const tokens = await api.socialLogin(provider, idToken);
      await api.setTokens(tokens);
      await hydrate();
    },
    [hydrate]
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

  const logout = useCallback(async () => {
    clearApiCache();
    // Clear local session state immediately (optimistically) so the UI never
    // depends on a possibly-hanging network call. api.logout best-effort
    // blacklists the refresh token server-side and clears stored tokens.
    setUser(null);
    void clearCachedUser();
    // Drop this device's push token first (needs the still-valid access token),
    // then blacklist the refresh token and clear local storage.
    void (async () => {
      await unregisterDeviceForPush();
      await api.logout();
    })();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        socialLogin,
        register,
        logout,
        refreshUser: hydrate,
      }}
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
