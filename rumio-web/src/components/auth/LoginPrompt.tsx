"use client";

import { useLoginGate } from "@/components/auth/LoginGate";

/**
 * Inline "Log in to …" prompt that opens the login modal instead of navigating
 * away, so the user keeps their place on the page.
 *
 *   <LoginPrompt feature="Log in to leave a comment.">to leave a comment.</LoginPrompt>
 */
export function LoginPrompt({
  feature,
  children,
}: {
  feature?: string;
  children: React.ReactNode;
}) {
  const { requireAuth } = useLoginGate();
  return (
    <p className="text-sm text-muted-foreground">
      <button
        type="button"
        onClick={() => void requireAuth(feature)}
        className="font-medium text-primary underline"
      >
        Log in
      </button>{" "}
      {children}
    </p>
  );
}
