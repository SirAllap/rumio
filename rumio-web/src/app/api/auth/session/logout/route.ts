import { NextRequest, NextResponse } from "next/server";

import { API_URL, REFRESH_COOKIE, clearCookie } from "../_shared";

// Blacklist the session server-side and clear the cookie. We mint a fresh
// access token from the refresh cookie first so logout works regardless of the
// browser's (in-memory, possibly expired) access token. Rotation means the
// refresh call blacklists the presented token and returns a new one, which the
// logout call then blacklists too — leaving the whole chain dead.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const rt = request.cookies.get(REFRESH_COOKIE)?.value;
  if (rt) {
    try {
      const r = await fetch(`${API_URL}/api/auth/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: rt }),
      });
      if (r.ok) {
        const { access, refresh } = await r.json();
        await fetch(`${API_URL}/api/auth/logout/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${access}`,
          },
          body: JSON.stringify({ refresh: refresh ?? rt }),
        });
      }
    } catch {
      /* best effort — we still clear the cookie below */
    }
  }
  const res = new NextResponse(null, { status: 204 });
  res.cookies.delete(clearCookie);
  return res;
}
