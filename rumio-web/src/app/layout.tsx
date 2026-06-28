import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

import { BottomNav } from "@/components/layout/BottomNav";
import { Navbar } from "@/components/layout/Navbar";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { AuthProvider } from "@/lib/auth";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
  ),
  title: {
    default: "Rumio — Discover and share outdoor GPS routes",
    template: "%s · Rumio",
  },
  description:
    "Rumio is a free platform to discover, plan and share hiking, cycling and trail running routes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('rumio-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme:dark)').matches)){document.documentElement.classList.add('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <AuthProvider>
          <ServiceWorkerRegister />
          <Navbar />
          {/* Pad the bottom on mobile so content clears the fixed tab bar.
              overflow-x-clip is a safety net: a stray too-wide child (e.g. a
              horizontally-scrolling strip) can never stretch the page past the
              viewport and break the layout. `clip` (not `hidden`) avoids
              creating a scroll container, so sticky/fixed children still work. */}
          <main className="min-h-[calc(100vh-3.5rem)] overflow-x-clip pb-16 md:pb-0">
            {children}
          </main>
          <BottomNav />
        </AuthProvider>
      </body>
    </html>
  );
}
