import { useRouter } from "expo-router";
import { useState } from "react";

import { remindAtOnce } from "@/lib/outingAlerts";
import { getOutings, planOuting, upcoming } from "@/lib/outings";
import type { RouteListItem } from "@/lib/types";

import { PlanSheet } from "./PlanSheet";

/** "Planear" from anywhere: opens the sheet and then the outing it made. Already planned: opens that one. */
export function usePlanner() {
  const router = useRouter();
  const [open, setOpen] = useState<{ route: RouteListItem; day?: string } | null>(null);
  return {
    plan: (route: RouteListItem, day?: string) => {
      const planned = upcoming(getOutings(), new Date()).find((o) => o.route.id === route.id);
      if (planned) router.push(`/outing/${planned.id}`);
      else setOpen({ route, day });
    },
    sheet: open ? (
      <PlanSheet
        route={open.route}
        day={open.day}
        onClose={() => setOpen(null)}
        onSave={(c) => {
          const o = planOuting(open.route, c.date, c.time, c.outAndBack, c.remind);
          void remindAtOnce(o);
          setOpen(null);
          router.push(`/outing/${o.id}`);
        }}
      />
    ) : null,
  };
}
