"""Draws the PNG icons of web/icons/ from the same geometry as web/icons/favicon.svg (the app icon of the design
system: the plum rounded square with the calendar glyph). Run once after a change of the glyph and commit the PNGs:

    python tools/icons.py        # needs Pillow

Apple and the maskable icon get a full square (iOS and Android cut their own corners)."""
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "web", "icons")
PLUM, WHITE = (126, 6, 129, 255), (255, 255, 255, 255)
SS = 8  # supersampling, then a smooth downscale


def draw(size, rounded=True, scale=1.0):
    big = size * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = big / 48
    if rounded:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=14 * u, fill=PLUM)
    else:
        d.rectangle((0, 0, big - 1, big - 1), fill=PLUM)
    c = big / 2

    def p(x, y):  # glyph coordinates (48 grid) scaled around the centre
        return (c + (x - 24) * u * scale, c + (y - 24) * u * scale)

    w = 3.2 * u * scale
    x0, y0 = p(11, 13)
    x1, y1 = p(37, 37)
    d.rounded_rectangle((x0, y0, x1, y1), radius=4.5 * u * scale, outline=WHITE, width=round(w))
    for a, b in (((11, 21), (37, 21)), ((18, 9.5), (18, 16.5)), ((30, 9.5), (30, 16.5))):
        d.line((p(*a), p(*b)), fill=WHITE, width=round(w))
    for a in ((18, 9.5), (18, 16.5), (30, 9.5), (30, 16.5)):
        x, y = p(*a)
        d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=WHITE)
    r = 2.1 * u * scale
    for x, y in ((18, 27), (24, 27), (30, 27), (18, 32.5), (24, 32.5)):
        cx, cy = p(x, y)
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


def main():
    draw(64).save(os.path.join(OUT, "favicon-64.png"))
    draw(192).save(os.path.join(OUT, "icon-192.png"))
    draw(512).save(os.path.join(OUT, "icon-512.png"))
    draw(180, rounded=False, scale=0.86).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
    draw(512, rounded=False, scale=0.72).save(os.path.join(OUT, "icon-maskable-512.png"))


if __name__ == "__main__":
    main()
