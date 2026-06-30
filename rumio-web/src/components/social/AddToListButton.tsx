"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ListPlus } from "lucide-react";

import { useLoginGate } from "@/components/auth/LoginGate";
import { Button } from "@/components/ui/button";
import {
  addRouteToCollection,
  createCollection,
  getCollection,
  listMyCollections,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Collection } from "@/lib/types";

export function AddToListButton({ routeId }: { routeId: number }) {
  const { user } = useAuth();
  const { requireAuth } = useLoginGate();
  const [open, setOpen] = useState(false);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [added, setAdded] = useState<Set<number>>(new Set());
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  async function toggle() {
    if (!user && !(await requireAuth("Log in to organise routes into lists."))) return;
    const next = !open;
    setOpen(next);
    if (next) {
      try {
        const data = await listMyCollections();
        setCollections(data.results);
        // Seed `added` from existing membership so lists already containing
        // this route render as checked/disabled (#152). We look up each
        // list's detail (no membership flag is exposed on the list payload).
        const memberships = await Promise.all(
          data.results.map(async (c) => {
            try {
              const detail = await getCollection(c.id);
              return detail.routes.some((r) => r.id === routeId) ? c.id : null;
            } catch {
              return null;
            }
          })
        );
        const present = memberships.filter((id): id is number => id !== null);
        if (present.length) {
          setAdded((s) => {
            const nextSet = new Set(s);
            present.forEach((id) => nextSet.add(id));
            return nextSet;
          });
        }
      } catch {
        /* ignore */
      }
    }
  }

  async function addTo(collectionId: number) {
    setBusy(true);
    try {
      await addRouteToCollection(collectionId, routeId);
      setAdded((s) => new Set(s).add(collectionId));
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  async function createAndAdd() {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const created = await createCollection({ name });
      await addRouteToCollection(created.id, routeId);
      setCollections((c) => [created, ...c]);
      setAdded((s) => new Set(s).add(created.id));
      setNewName("");
    } catch {
      /* ignore */
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" onClick={toggle}>
        <ListPlus className="h-4 w-4" /> Add to list
      </Button>

      {open && (
        <div className="absolute z-20 mt-2 w-64 rounded-md border bg-background p-2 shadow-lg">
          <div className="max-h-56 overflow-y-auto">
            {collections.length === 0 ? (
              <p className="px-2 py-3 text-sm text-muted-foreground">
                No lists yet — create one below.
              </p>
            ) : (
              collections.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={busy || added.has(c.id)}
                  onClick={() => addTo(c.id)}
                  className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-accent disabled:opacity-60"
                >
                  <span>{c.name}</span>
                  {added.has(c.id) && (
                    <Check className="h-4 w-4 text-primary" />
                  )}
                </button>
              ))
            )}
          </div>
          <div className="mt-2 flex gap-1 border-t pt-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New list name"
              className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
              onKeyDown={(e) => e.key === "Enter" && createAndAdd()}
            />
            <Button
              size="sm"
              onClick={createAndAdd}
              disabled={busy || !newName.trim()}
            >
              Add
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
