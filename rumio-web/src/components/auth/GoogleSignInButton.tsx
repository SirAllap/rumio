"use client";

import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAuth } from "@/lib/auth";

// Minimal shape of the Google Identity Services API we use.
interface GoogleId {
  accounts: {
    id: {
      initialize: (config: {
        client_id: string;
        callback: (res: { credential: string }) => void;
      }) => void;
      renderButton: (
        parent: HTMLElement,
        options: { theme?: string; size?: string; width?: number; text?: string },
      ) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleId;
  }
}

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/**
 * "Sign in with Google" using Google Identity Services. Renders nothing unless
 * NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured, so it's safely off by default.
 * On success it exchanges the Google ID token for a Rumio session via the BFF.
 */
export function GoogleSignInButton({
  onError,
  onSuccess,
}: {
  onError?: (msg: string) => void;
  onSuccess?: () => void;
}) {
  const { socialLogin } = useAuth();
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  const handleCredential = useCallback(
    async (res: { credential: string }) => {
      try {
        await socialLogin("google", res.credential);
        onSuccess?.();
      } catch {
        onError?.("Google sign-in failed. Please try again.");
      }
    },
    [socialLogin, onSuccess, onError],
  );

  // Detect when Google Identity Services is available. Relying on <Script>'s
  // onLoad alone is not enough: next/script loads a given src only once, so on
  // a second mount (client-side nav between /login and /register, or the login
  // modal opening after the script already loaded) onLoad never re-fires and
  // the button would silently never render. Poll window.google as a fallback so
  // the button appears regardless of whether this instance triggered the load.
  useEffect(() => {
    if (typeof window === "undefined" || !CLIENT_ID) return;
    if (window.google?.accounts?.id) {
      setReady(true);
      return;
    }
    const timer = setInterval(() => {
      if (window.google?.accounts?.id) {
        setReady(true);
        clearInterval(timer);
      }
    }, 150);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!ready || !CLIENT_ID || !window.google || !ref.current) return;
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: handleCredential,
    });
    window.google.accounts.id.renderButton(ref.current, {
      theme: "filled_black",
      size: "large",
      width: 320,
      text: "continue_with",
    });
  }, [ready, handleCredential]);

  if (!CLIENT_ID) return null;

  return (
    <>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onLoad={() => setReady(true)}
      />
      <div ref={ref} className="flex min-h-[44px] justify-center" />
    </>
  );
}
