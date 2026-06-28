"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deleteRoute, getRoute, updateRoute } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTIVITY_LABELS } from "@/lib/utils";

export default function EditRoutePage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({
    title: "",
    description: "",
    activity_type: "hiking",
    is_public: true,
  });
  const [owner, setOwner] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getRoute(id)
      .then((r) => {
        setForm({
          title: r.title,
          description: r.description ?? "",
          activity_type: r.activity_type,
          is_public: r.is_public,
        });
        setOwner(r.user);
      })
      .catch(() => setError("Route not found."))
      .finally(() => setReady(true));
  }, [id]);

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=/routes/${id}/edit`);
  }, [loading, user, id, router]);

  if (loading || !ready || !user) return null;

  if (owner && user.username !== owner) {
    return <p className="container py-12 text-muted-foreground">You can only edit your own routes.</p>;
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      await updateRoute(id, form);
      router.push(`/routes/${id}`);
    } catch {
      setError("Could not save changes.");
      setPending(false);
    }
  }

  async function remove() {
    if (!confirm("Delete this route? This cannot be undone.")) return;
    setPending(true);
    try {
      await deleteRoute(id);
      router.push("/");
    } catch {
      setError("Could not delete the route.");
      setPending(false);
    }
  }

  return (
    <div className="container max-w-2xl py-8">
      <Link
        href={`/routes/${id}`}
        className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground"
      >
        ← Back to route
      </Link>

      <Card>
        <CardHeader>
          <CardTitle>Edit route</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="activity">Activity</Label>
            <select
              id="activity"
              value={form.activity_type}
              onChange={(e) => setForm({ ...form, activity_type: e.target.value })}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {Object.entries(ACTIVITY_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_public}
              onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
            />
            Public route
          </label>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </CardContent>
      </Card>

      <div className="mt-6 rounded-lg border border-destructive/40 p-4">
        <p className="mb-1 text-sm font-semibold text-destructive">Danger zone</p>
        <p className="mb-3 text-xs text-muted-foreground">
          Permanently delete this route and all associated data. This cannot be undone.
        </p>
        <Button variant="destructive" onClick={remove} disabled={pending} size="sm">
          Delete route
        </Button>
      </div>
    </div>
  );
}
