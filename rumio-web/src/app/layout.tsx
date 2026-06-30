import type { Metadata } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";
import "./globals.css";

import { BottomNav } from "@/components/layout/BottomNav";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { LoginGateProvider } from "@/components/auth/LoginGate";
import { AuthProvider } from "@/lib/auth";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: "Arial",
  fallback: ["system-ui", "arial", "sans-serif"],
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
  ),
  title: {
    default:
      "Rumio — Discover, Plan & Share Hiking, Cycling & Running Routes",
    template: "%s · Rumio",
  },
  description:
    "Explore trails on one interactive map. Rumio shows distance, elevation and difficulty for every hike, ride or run — plus live weather and reviews. Free, no account needed.",
  // Default canonical to the site root; per-page generateMetadata overrides
  // this with the specific canonical path (#143).
  alternates: { canonical: "/" },
};

export default async function RootLayout(
  {
    children,
  }: Readonly<{
    children: React.ReactNode;
  }>
) {
  // Forward the per-request nonce (set by middleware) so the theme script
  // passes the nonce-based CSP without needing 'unsafe-inline'.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* External (self-hosted) so the CSP can forbid inline scripts.
            Intentionally synchronous: it must run before first paint to apply
            the persisted/system theme and avoid a flash of the wrong theme. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" nonce={nonce} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <AuthProvider>
          <LoginGateProvider>
            <ServiceWorkerRegister />
            <Navbar />
            {/* Pad the bottom on mobile so content clears the fixed tab bar.
                overflow-x-clip is a safety net: a stray too-wide child (e.g. a
                horizontally-scrolling strip) can never stretch the page past the
                viewport and break the layout. `clip` (not `hidden`) avoids
                creating a scroll container, so sticky/fixed children still work. */}
            <main className="min-h-[calc(100vh-3.5rem)] overflow-x-clip">
              {children}
            </main>
            <Footer />
            <BottomNav />
          </LoginGateProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
