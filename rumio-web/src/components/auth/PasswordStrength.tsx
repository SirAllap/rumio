"use client";

import { Check, Circle } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Password strength meter + requirements checklist for the signup form.
 *
 * The checklist reflects what the backend actually enforces
 * (AUTH_PASSWORD_VALIDATORS + the serializer): at least 8 characters and not
 * an all-numeric password. The strength bar is advisory — it additionally
 * rewards length and a mix of character classes so users are nudged toward a
 * stronger password without being blocked on rules the server doesn't apply.
 */

export interface PasswordCheck {
  label: string;
  met: boolean;
}

/** Hard requirements, mirrored from the Django validators. */
export function passwordRequirements(pw: string): PasswordCheck[] {
  return [
    { label: "At least 8 characters", met: pw.length >= 8 },
    { label: "Contains a letter (not only numbers)", met: /[a-zA-Z]/.test(pw) },
  ];
}

/** True when every hard requirement is satisfied. */
export function meetsPasswordRequirements(pw: string): boolean {
  return passwordRequirements(pw).every((r) => r.met);
}

const LEVELS = [
  { label: "Too short", color: "bg-destructive", width: "w-1/4" },
  { label: "Weak", color: "bg-destructive", width: "w-2/4" },
  { label: "Good", color: "bg-yellow-500", width: "w-3/4" },
  { label: "Strong", color: "bg-primary", width: "w-full" },
];

/** Advisory 0–3 score from length and character-class variety. */
function strengthScore(pw: string): number {
  if (pw.length < 8) return 0;
  let score = 1;
  if (pw.length >= 12) score++;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((re) =>
    re.test(pw),
  ).length;
  if (classes >= 3) score++;
  return Math.min(score, 3);
}

export function PasswordStrength({ password }: { password: string }) {
  const checks = passwordRequirements(password);
  const level = LEVELS[strengthScore(password)];

  // Nothing typed yet → only show the requirements so the field isn't noisy.
  const showBar = password.length > 0;

  return (
    <div className="mt-2 space-y-2">
      {showBar && (
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full transition-all", level.color, level.width)}
            />
          </div>
          <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">
            {level.label}
          </span>
        </div>
      )}
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {checks.map((c) => (
          <li
            key={c.label}
            className={cn(
              "flex items-center gap-1.5 text-xs",
              c.met ? "text-primary" : "text-muted-foreground",
            )}
          >
            {c.met ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Circle className="h-3.5 w-3.5" />
            )}
            {c.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
