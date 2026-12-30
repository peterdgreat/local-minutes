#!/usr/bin/env python3
"""Generate the Local Minutes app icons without external dependencies."""
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
OUT.mkdir(exist_ok=True)

GREEN = (15, 92, 75)
CREAM = (255, 253, 248)


def write_png(path, width, height, rgba):
    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba[y * stride:(y + 1) * stride])
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


def render(size, *, maskable=False, transparent_round=False, supersample=3):
    """Draw a rounded square with five waveform bars, supersampled for smooth edges."""
    big = size * supersample
    pixels = bytearray(big * big * 4)

    def blend(x, y, rgb, alpha):
        if x < 0 or y < 0 or x >= big or y >= big or alpha <= 0:
            return
        idx = (y * big + x) * 4
        a = min(1.0, alpha)
        pixels[idx] = int(rgb[0] * a + pixels[idx] * (1 - a))
        pixels[idx + 1] = int(rgb[1] * a + pixels[idx + 1] * (1 - a))
        pixels[idx + 2] = int(rgb[2] * a + pixels[idx + 2] * (1 - a))
        pixels[idx + 3] = int(255 * a + pixels[idx + 3] * (1 - a))

    def inside_rounded_rect(x, y, left, top, right, bottom, radius):
        if x < left or x > right or y < top or y > bottom:
            return False
        cx = min(max(x, left + radius), right - radius)
        cy = min(max(y, top + radius), bottom - radius)
        dx = x - cx
        dy = y - cy
        return dx * dx + dy * dy <= radius * radius

    # Background
    radius = big * (0.22 if transparent_round else 0)
    bg_left, bg_top, bg_right, bg_bottom = (-1, -1, big, big) if not transparent_round else (0, 0, big - 1, big - 1)
    for y in range(big):
        for x in range(big):
            if transparent_round:
                ok = inside_rounded_rect(x, y, bg_left, bg_top, bg_right, bg_bottom, radius)
            else:
                ok = True
            if ok:
                idx = (y * big + x) * 4
                pixels[idx:idx + 4] = bytes((GREEN[0], GREEN[1], GREEN[2], 255))

    # Waveform bars
    scale = 0.82 if maskable else 1.0
    bar_width = big * 0.085 * (0.9 if maskable else 1.0)
    bars = [
        (0.30, 0.24),
        (0.40, 0.44),
        (0.50, 0.60),
        (0.60, 0.38),
        (0.70, 0.22),
    ]
    center_y = big / 2
    center_x = big / 2
    for pos, height_frac in bars:
        cx = center_x + (pos - 0.5) * big * scale
        half_w = bar_width / 2
        half_h = (height_frac * big * scale) / 2
        top = center_y - half_h
        bottom = center_y + half_h
        left = cx - half_w
        right = cx + half_w
        r = half_w
        for y in range(int(top) - 1, int(bottom) + 2):
            if y < 0 or y >= big:
                continue
            for x in range(int(left) - 1, int(right) + 2):
                if x < 0 or x >= big:
                    continue
                if inside_rounded_rect(x, y, left, top, right, bottom, r):
                    blend(x, y, CREAM, 1.0)

    # Downsample
    out = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            r = g = b = a = 0.0
            for sy in range(supersample):
                for sx in range(supersample):
                    idx = ((y * supersample + sy) * big + (x * supersample + sx)) * 4
                    pa = pixels[idx + 3] / 255.0
                    r += pixels[idx] * pa
                    g += pixels[idx + 1] * pa
                    b += pixels[idx + 2] * pa
                    a += pa
            n = supersample * supersample
            if a > 0:
                r /= a
                g /= a
                b /= a
            oidx = (y * size + x) * 4
            out[oidx] = int(min(255, r))
            out[oidx + 1] = int(min(255, g))
            out[oidx + 2] = int(min(255, b))
            out[oidx + 3] = int(min(255, 255 * a / n))
    return out


def build():
    specs = [
        ("icon-192.png", 192, dict(transparent_round=True)),
        ("icon-512.png", 512, dict(transparent_round=True)),
        ("icon-maskable-512.png", 512, dict(maskable=True)),
        ("apple-touch-icon.png", 180, dict()),
    ]
    for name, size, kwargs in specs:
        rgba = render(size, **kwargs)
        write_png(OUT / name, size, size, rgba)
        print(f"wrote icons/{name} ({size}x{size})")


if __name__ == "__main__":
    build()
