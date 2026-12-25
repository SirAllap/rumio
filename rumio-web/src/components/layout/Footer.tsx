import Link from "next/link";

import { LEGAL } from "@/lib/legal";

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer data-global-chrome className="mt-12 border-t pb-20 pt-8 md:pb-8">
      <div className="container flex flex-col items-center gap-3 text-sm text-muted-foreground sm:flex-row sm:justify-between">
        <p>
          © {year} {LEGAL.appName}
        </p>
        <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
          <a
            href={`mailto:${LEGAL.supportEmail}`}
            className="hover:text-foreground"
          >
            Contact
          </a>
        </nav>
      </div>
    </footer>
  );
}
