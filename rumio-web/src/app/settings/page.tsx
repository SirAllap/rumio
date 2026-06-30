"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  changePassword,
  deleteAccount,
  exportMyData,
  resendVerification,
  updateMe,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, formatApiError } from "@/lib/utils";

interface Msg {
  text: string;
  ok: boolean;
}

export default function SettingsPage() {
  const { user, loading, refreshUser, logout } = useAuth();
  const router = useRouter();

  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [profileMsg, setProfileMsg] = useState<Msg | null>(null);
  const [pwMsg, setPwMsg] = useState<Msg | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [accountMsg, setAccountMsg] = useState<Msg | null>(null);
  // Seed the form from `user` exactly once (per user id) so a later auth
  // refresh that produces a new `user` reference doesn't clobber in-progress
  // edits (#142).
  const seededFor = useRef<number | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/settings");
    if (user && seededFor.current !== user.id) {
      seededFor.current = user.id;
      setName(user.name ?? "");
      setBio(user.bio ?? "");
    }
  }, [loading, user, router]);

  if (loading || !user) return null;

  async function saveProfile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const formEl = e.currentTarget;
      const form = new FormData();
      form.set("name", name);
      form.set("bio", bio);
      const avatar = (formEl.elements.namedItem("avatar") as HTMLInputElement)?.files?.[0];
      if (avatar) form.set("avatar", avatar);
      await updateMe(form);
      await refreshUser();
      setProfileMsg({ text: "Profile saved.", ok: true });
    } catch (err) {
      setProfileMsg({ text: formatApiError(err, "Could not save profile."), ok: false });
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPwMsg(null);
    setSavingPw(true);
    const formEl = e.currentTarget;
    const oldP = (formEl.elements.namedItem("old") as HTMLInputElement).value;
    const newP = (formEl.elements.namedItem("new") as HTMLInputElement).value;
    const confirmP = (formEl.elements.namedItem("confirm") as HTMLInputElement).value;
    if (newP !== confirmP) {
      setPwMsg({ text: "New passwords do not match.", ok: false });
      setSavingPw(false);
      return;
    }
    try {
      await changePassword(oldP, newP);
      setPwMsg({ text: "Password changed.", ok: true });
      formEl.reset();
    } catch (err) {
      setPwMsg({ text: formatApiError(err, "Could not change password."), ok: false });
    } finally {
      setSavingPw(false);
    }
  }

  async function resend() {
    setResending(true);
    setVerifyMsg(null);
    try {
      await resendVerification();
      setVerifyMsg("Verification email sent. Check your inbox.");
    } catch {
      setVerifyMsg("Could not send the email. Please try again later.");
    } finally {
      setResending(false);
    }
  }

  async function downloadData() {
    setExporting(true);
    setAccountMsg(null);
    try {
      const data = await exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "rumio-data-export.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setAccountMsg({ text: formatApiError(err, "Could not export your data."), ok: false });
    } finally {
      setExporting(false);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    setAccountMsg(null);
    try {
      await deleteAccount();
      await logout();
      router.replace("/");
    } catch (err) {
      setAccountMsg({ text: formatApiError(err, "Could not delete your account."), ok: false });
      setDeleting(false);
    }
  }

  return (
    <div className="container max-w-2xl space-y-6 py-8">
      {user.email_verified === false && (
        <Card className="border-amber-500/50">
          <CardHeader>
            <CardTitle>Verify your email</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Your email address isn&apos;t verified yet. Verifying keeps your
              account recoverable if you ever forget your password.
            </p>
            {verifyMsg && <p className="text-sm text-muted-foreground">{verifyMsg}</p>}
            <Button variant="outline" onClick={resend} disabled={resending}>
              {resending ? "Sending…" : "Resend verification email"}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Edit profile</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveProfile} className="space-y-4">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="bio">Bio</Label>
              <Textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="avatar">Avatar</Label>
              <Input id="avatar" name="avatar" type="file" accept="image/*" />
            </div>
            {profileMsg && (
              <p className={cn("text-sm", profileMsg.ok ? "text-green-600 dark:text-green-400" : "text-destructive")}>
                {profileMsg.text}
              </p>
            )}
            <Button type="submit" disabled={savingProfile}>
              {savingProfile ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={savePassword} className="space-y-4">
            <div>
              <Label htmlFor="old">Current password</Label>
              <PasswordInput id="old" name="old" required autoComplete="current-password" />
            </div>
            <div>
              <Label htmlFor="new">New password</Label>
              <PasswordInput id="new" name="new" required minLength={8} autoComplete="new-password" />
            </div>
            <div>
              <Label htmlFor="confirm">Confirm new password</Label>
              <PasswordInput id="confirm" name="confirm" required minLength={8} autoComplete="new-password" />
            </div>
            {pwMsg && (
              <p className={cn("text-sm", pwMsg.ok ? "text-green-600 dark:text-green-400" : "text-destructive")}>
                {pwMsg.text}
              </p>
            )}
            <Button type="submit" disabled={savingPw}>
              {savingPw ? "Saving…" : "Change password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Legal</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col divide-y">
          <Link
            href="/privacy"
            className="flex items-center justify-between py-3 text-sm hover:text-primary"
          >
            Privacy Policy
            <span aria-hidden="true">›</span>
          </Link>
          <Link
            href="/terms"
            className="flex items-center justify-between py-3 text-sm hover:text-primary"
          >
            Terms of Service
            <span aria-hidden="true">›</span>
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your data</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Download a copy of your account data — profile, routes, completions,
            comments and lists — as a JSON file.
          </p>
          <Button variant="outline" onClick={downloadData} disabled={exporting}>
            {exporting ? "Preparing…" : "Download my data"}
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Delete account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            This permanently anonymizes your account and signs you out
            everywhere. Your username, email and profile are erased and cannot be
            recovered. Routes and comments you shared remain but are no longer
            linked to you. Type <strong>DELETE</strong> to confirm.
          </p>
          <Input
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder="DELETE"
            aria-label="Type DELETE to confirm"
          />
          {accountMsg && (
            <p className={cn("text-sm", accountMsg.ok ? "text-green-600 dark:text-green-400" : "text-destructive")}>
              {accountMsg.text}
            </p>
          )}
          <Button
            variant="destructive"
            onClick={confirmDelete}
            disabled={deleting || deleteConfirm !== "DELETE"}
          >
            {deleting ? "Deleting…" : "Delete my account"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
