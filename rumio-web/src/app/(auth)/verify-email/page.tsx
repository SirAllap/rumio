"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { verifyEmail } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type State = "pending" | "ok" | "error";

function VerifyInner() {
  const params = useSearchParams();
  const { refreshUser } = useAuth();
  const [state, setState] = useState<State>("pending");

  useEffect(() => {
    const uid = params.get("uid");
    const token = params.get("token");
    if (!uid || !token) {
      setState("error");
      return;
    }
    verifyEmail(uid, token)
      .then(() => {
        setState("ok");
        // Refresh the cached profile so any "verify your email" banner clears.
        void refreshUser();
      })
      .catch(() => setState("error"));
  }, [params, refreshUser]);

  if (state === "pending") {
    return <p className="text-sm text-muted-foreground">Verifying your email…</p>;
  }
  if (state === "ok") {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Your email address is verified. Thanks!
        </p>
        <Link href="/" className="text-sm text-primary underline">
          Go to Rumio
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-destructive">
        This verification link is invalid or has expired.
      </p>
      <p className="text-sm text-muted-foreground">
        Log in and request a new verification email from your account.
      </p>
      <Link href="/login" className="text-sm text-primary underline">
        Log in
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="container flex max-w-md flex-col py-12">
      <Card>
        <CardHeader>
          <CardTitle>Email verification</CardTitle>
        </CardHeader>
        <CardContent>
          <Suspense>
            <VerifyInner />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}
