import { useRouter } from "expo-router";
import { useState } from "react";

import { planOuting } from "@/lib/outings";
import type { RouteListItem } from "@/lib/types";

import { PlanSheet } from "./PlanSheet";

/** "Planear" from anywhere: opens the sheet and then the outing it made. */
export function usePlanner() {
  const router = useRouter();
  const [open, setOpen] = useState<{ route: RouteListItem; day?: string } | null>(null);
  return {
    plan: (route: RouteListItem, day?: string) => setOpen({ route, day }),
    sheet: open ? (
      <PlanSheet
        route={open.route}
        day={open.day}
        onClose={() => setOpen(null)}
        onSave={(c) => {
          const o = planOuting(open.route, c.date, c.time, c.outAndBack, c.remind);
          setOpen(null);
          router.push(`/outing/${o.id}`);
        }}
      />
    ) : null,
  };
}
