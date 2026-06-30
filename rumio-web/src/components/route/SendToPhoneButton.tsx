"use client";

import { useState } from "react";
import { Check, Smartphone } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { Button } from "@/components/ui/button";
import { ApiError, sendRouteToPhone } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/**
 * Pushes the route to the signed-in user's phone(s) so they can open it in the
 * Rumio mobile app (navigation, offline maps). Shows a brief inline message —
 * the app has no toast system — and surfaces the API's hint when no phone is
 * linked yet.
 */
export function SendToPhoneButton({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const { requireAuth } = useLoginGate();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function send() {
    if (!user && !(await requireAuth("Log in to send routes to your phone."))) return;
    setBusy(true);
    setMessage(null);
    try {
      await sendRouteToPhone(routeId);
      setSent(true);
      setMessage("Sent to your phone — open the Rumio app.");
      setTimeout(() => setSent(false), 2000);
    } catch (err) {
      const detail =
        err instanceof ApiError &&
        err.data &&
        typeof err.data === "object" &&
        "detail" in err.data
          ? String((err.data as { detail: unknown }).detail)
          : "Couldn't send to your phone. Please try again.";
      setMessage(detail);
    } finally {
      setBusy(false);
      // Auto-dismiss the message so it doesn't linger in the action bar.
      setTimeout(() => setMessage(null), 6000);
    }
  }

  return (
    <div className="relative">
      <Button
        variant="outline"
        onClick={send}
        disabled={busy}
        aria-label="Send this route to your phone"
      >
        {sent ? (
          <Check className="h-4 w-4" />
        ) : (
          <Smartphone className="h-4 w-4" />
        )}
        {sent ? "Sent!" : busy ? "Sending…" : "Send to phone"}
      </Button>
      {message && !sent && (
        <p
          role="status"
          className="absolute left-0 top-full z-10 mt-1 w-64 rounded-md border bg-popover p-2 text-xs text-popover-foreground shadow-md"
        >
          {message}
        </p>
      )}
    </div>
  );
}
