"""Generate Rumio brand assets (favicon, PWA icons, OG image, mobile icons).

The mark: a white winding route/trail line with start + end dots on the Rumio
green field — echoing the green route polylines used for route thumbnails.
"""
import os
from PIL import Image, ImageDraw, ImageFont

GREEN = (21, 128, 61)        # #15803d  (theme color)
GREEN_DARK = (15, 92, 44)
WHITE = (255, 255, 255)
ACCENT = (134, 239, 172)     # light green for the start dot ring

FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"


def _route_points(size, pad):
    """A gentle winding path across the canvas (S-curve), in pixel coords."""
    w = size - 2 * pad
    # Normalized waypoints (0..1) forming a trail shape.
    norm = [
        (0.10, 0.74),
        (0.34, 0.80),
        (0.46, 0.50),
        (0.60, 0.26),
        (0.86, 0.30),
    ]
    return [(pad + x * w, pad + y * w) for x, y in norm]


def draw_mark(size, *, rounded=True, bg=True, glyph_scale=1.0):
    """Render the Rumio mark at `size` px. glyph_scale shrinks the glyph for
    maskable icons (safe zone)."""
    # Supersample for smooth edges.
    ss = 4
    S = size * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if bg:
        radius = int(S * 0.22) if rounded else 0
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=radius, fill=GREEN)

    # Center + scale the glyph (for maskable safe zone).
    pad = S * (0.30 - 0.10 * (glyph_scale - 1)) if glyph_scale != 1 else S * 0.26
    pts = _route_points(S, pad)
    if glyph_scale != 1.0:
        cx = cy = S / 2
        pts = [(cx + (x - cx) * glyph_scale, cy + (y - cy) * glyph_scale) for x, y in pts]

    line_w = int(S * 0.075)
    # White route line with round joints.
    d.line(pts, fill=WHITE, width=line_w, joint="curve")
    for p in pts:
        r = line_w / 2
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=WHITE)

    # Start dot (filled) and end pin (ring) to read as a route.
    sx, sy = pts[0]
    ex, ey = pts[-1]
    rr = int(S * 0.058)
    d.ellipse([sx - rr, sy - rr, sx + rr, sy + rr], fill=ACCENT)
    d.ellipse([sx - rr * 0.5, sy - rr * 0.5, sx + rr * 0.5, sy + rr * 0.5], fill=GREEN)
    # End marker: solid dot
    d.ellipse([ex - rr, ey - rr, ex + rr, ey + rr], fill=WHITE)
    d.ellipse([ex - rr * 0.5, ey - rr * 0.5, ex + rr * 0.5, ey + rr * 0.5], fill=GREEN)

    return img.resize((size, size), Image.LANCZOS)


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print("wrote", path, img.size)


WEB = "/home/user/rumio/rumio-web"
MOBILE = "/home/user/rumio/rumio-mobile"

# --- Web favicon (multi-size ICO) ---
fav = draw_mark(64)
os.makedirs(f"{WEB}/src/app", exist_ok=True)
fav.save(f"{WEB}/src/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
print("wrote favicon.ico")

# --- Web Next.js auto icons ---
save(draw_mark(512), f"{WEB}/src/app/icon.png")
save(draw_mark(180), f"{WEB}/src/app/apple-icon.png")

# --- Web PWA manifest icons ---
save(draw_mark(192), f"{WEB}/public/icons/icon-192.png")
save(draw_mark(512), f"{WEB}/public/icons/icon-512.png")
# Maskable: full-bleed green background, glyph kept inside the safe zone.
save(draw_mark(512, rounded=False, glyph_scale=0.82), f"{WEB}/public/icons/maskable-512.png")

# --- Web Open Graph image (1200x630) ---
def make_og():
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), GREEN)
    d = ImageDraw.Draw(img)
    # darker band behind text bottom for depth
    d.rectangle([0, 0, W, H], fill=GREEN)
    # Mark on the left
    mark = draw_mark(300, rounded=True)
    img.paste(mark, (90, (H - 300) // 2), mark)
    # Wordmark + tagline
    title_font = ImageFont.truetype(FONT, 130)
    tx = 440
    d.text((tx, 215), "Rumio", font=title_font, fill=WHITE)
    # Auto-fit the tagline so it never clips the right edge.
    tagline = "Discover & share outdoor GPS routes"
    margin = 70
    tsize = 44
    while tsize > 24:
        tag_font = ImageFont.truetype(FONT, tsize)
        if d.textlength(tagline, font=tag_font) <= W - tx - margin:
            break
        tsize -= 2
    d.text((tx + 4, 372), tagline, font=tag_font, fill=ACCENT)
    return img

save(make_og(), f"{WEB}/src/app/opengraph-image.png")
# Twitter image (same asset)
save(make_og(), f"{WEB}/src/app/twitter-image.png")

# --- Mobile assets ---
save(draw_mark(1024, rounded=False), f"{MOBILE}/assets/images/icon.png")
save(draw_mark(48), f"{MOBILE}/assets/images/favicon.png")
# Android adaptive icons (1024). Foreground = glyph only on transparent;
# background = solid green; monochrome = white glyph on transparent.
def glyph_only(size, color=WHITE, scale=0.62):
    ss = 4
    S = size * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = S * 0.30
    pts = _route_points(S, pad)
    cx = cy = S / 2
    pts = [(cx + (x - cx) * scale, cy + (y - cy) * scale) for x, y in pts]
    line_w = int(S * 0.075)
    d.line(pts, fill=color, width=line_w, joint="curve")
    for p in pts:
        r = line_w / 2
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)
    return img.resize((size, size), Image.LANCZOS)

save(glyph_only(1024), f"{MOBILE}/assets/images/android-icon-foreground.png")
bg = Image.new("RGBA", (1024, 1024), GREEN + (255,))
save(bg, f"{MOBILE}/assets/images/android-icon-background.png")
save(glyph_only(1024, color=WHITE), f"{MOBILE}/assets/images/android-icon-monochrome.png")
# Splash icon: glyph on transparent (Expo tints/places it on the splash bg).
save(glyph_only(1024, color=GREEN, scale=0.7), f"{MOBILE}/assets/images/splash-icon.png")

print("DONE")
