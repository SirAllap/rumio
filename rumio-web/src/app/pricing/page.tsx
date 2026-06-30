import type { Metadata } from "next";
import Link from "next/link";
import { Check, Navigation, CloudDownload, Radio, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  APP_STORE_URL,
  FREE_FEATURES,
  PLAY_STORE_URL,
  PREMIUM_FEATURES,
  PREMIUM_INCLUDES,
  PREMIUM_PLANS,
  TRIAL_LABEL,
  TRIAL_MONTHS,
} from "@/lib/premium";

export const metadata: Metadata = {
  title: "Premium & Pricing",
  description: `Rumio is free to plan and explore on the web. Unlock navigation, offline maps and live tracking with Rumio Premium on mobile — ${TRIAL_LABEL} to try.`,
  alternates: { canonical: "/pricing" },
};

const PREMIUM_ICONS = [Navigation, CloudDownload, Radio];

export default function PricingPage() {
  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="bg-gradient-to-br from-primary to-primary/75 text-primary-foreground">
        <div className="container max-w-3xl py-16 text-center sm:py-20">
          <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-5xl">
            Free to plan. Premium to go further.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-balance text-lg text-primary-foreground/80">
            Everything you need to discover, plan and share routes is free —
            forever, on the web and mobile. Rumio Premium adds the tools that
            shine once you&apos;re on the trail, and it&apos;s {TRIAL_LABEL} to
            try.
          </p>
        </div>
      </section>

      {/* Free vs Premium */}
      <section className="container max-w-5xl py-16">
        <div className="grid gap-6 md:grid-cols-2">
          {/* Free */}
          <Card className="flex flex-col">
            <CardHeader>
              <CardTitle className="text-xl">Free</CardTitle>
              <p className="text-3xl font-extrabold">
                €0
                <span className="ml-1 text-base font-normal text-muted-foreground">
                  / forever
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                The full planner and community, on web and mobile. No card
                required.
              </p>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col">
              <ul className="flex-1 space-y-3">
                {FREE_FEATURES.map((item) => (
                  <li key={item} className="flex gap-2 text-sm">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link href="/register" className="mt-6">
                <Button variant="outline" className="w-full">
                  Create free account
                </Button>
              </Link>
            </CardContent>
          </Card>

          {/* Premium */}
          <Card className="flex flex-col border-primary shadow-md ring-1 ring-primary/20">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-xl">Premium</CardTitle>
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  {TRIAL_LABEL}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                {PREMIUM_PLANS.map((plan) => (
                  <p key={plan.id} className="text-sm">
                    <span className="text-2xl font-extrabold">{plan.price}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      / {plan.label.toLowerCase()}
                    </span>
                    {plan.badge && (
                      <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">
                        {plan.badge}
                      </span>
                    )}
                  </p>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">
                Available in the Rumio mobile app. Start with {TRIAL_LABEL}.
              </p>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col">
              <ul className="flex-1 space-y-3">
                {PREMIUM_INCLUDES.map((item) => (
                  <li key={item} className="flex gap-2 text-sm">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                <a
                  href={APP_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1"
                >
                  <Button className="w-full">
                    <Smartphone className="h-4 w-4" /> iOS
                  </Button>
                </a>
                <a
                  href={PLAY_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1"
                >
                  <Button className="w-full">
                    <Smartphone className="h-4 w-4" /> Android
                  </Button>
                </a>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Premium feature detail */}
      <section className="border-y bg-muted/30 py-16">
        <div className="container max-w-4xl">
          <h2 className="text-center text-3xl font-bold tracking-tight">
            What Premium unlocks
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
            Built for when you&apos;re out there — navigation, offline access and
            peace of mind for the people following along.
          </p>
          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            {PREMIUM_FEATURES.map((feature, i) => {
              const Icon = PREMIUM_ICONS[i] ?? Smartphone;
              return (
                <div key={feature.title} className="text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                    <Icon className="h-6 w-6 text-primary" />
                  </div>
                  <h3 className="mb-1 font-semibold">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground">{feature.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Fine print */}
      <section className="container max-w-3xl py-12">
        <p className="text-center text-xs text-muted-foreground">
          Premium is a recurring subscription, billed through your app store
          after the {TRIAL_MONTHS}-month free trial unless you cancel at least 24
          hours before it ends. Cancel anytime from your app store account or in
          the app under Profile → Settings. Prices shown in EUR; local taxes may
          apply.
        </p>
      </section>
    </div>
  );
}
