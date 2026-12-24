#!/usr/bin/env python3
"""Generates crisp pixel-art grass-and-diamond block PNG icons for PWA & Android builds."""
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def write_png(path, w, h, pixels):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        row_start = y * w * 4
        raw.extend(pixels[row_start : row_start + w * 4])

    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def render_icon(size, pad_frac=0.0):
    px = bytearray(size * size * 4)
    grid = 16
    pad = int(size * pad_frac)
    inner = size - pad * 2

    def color_at(gx, gy):
        if gx < 0 or gy < 0 or gx >= grid or gy >= grid:
            return (26, 24, 22, 255)
        # Frame border
        if gx == 0 or gy == 0 or gx == grid - 1 or gy == grid - 1:
            return (28, 22, 18, 255)
        # Sky / grass top band
        if gy <= 4:
            if gy == 1:
                return (134, 209, 86, 255)
            return (95, 161, 58, 255)
        if gy == 5 and (gx % 3 == 0 or gx in (4, 11)):
            return (78, 138, 45, 255)
        # Diamond core inset
        if 6 <= gx <= 9 and 8 <= gy <= 11:
            if (gx in (6, 9) and gy in (8, 11)):
                return (34, 178, 189, 255)
            return (64, 232, 240, 255)
        # Soil texture
        if (gx * 7 + gy * 13) % 5 == 0:
            return (112, 78, 52, 255)
        if (gx * 3 + gy * 11) % 7 == 0:
            return (150, 108, 74, 255)
        return (132, 93, 64, 255)

    for y in range(size):
        for x in range(size):
            idx = (y * size + x) * 4
            if x < pad or x >= size - pad or y < pad or y >= size - pad:
                c = (26, 24, 22, 255)
            else:
                gx = int(((x - pad) / max(1, inner)) * grid)
                gy = int(((y - pad) / max(1, inner)) * grid)
                c = color_at(gx, gy)
            px[idx : idx + 4] = bytes(c)
    return px


def main():
    write_png(os.path.join(ROOT, "public", "icons", "icon-192.png"), 192, 192, render_icon(192, 0.0))
    write_png(os.path.join(ROOT, "public", "icons", "icon-512.png"), 512, 512, render_icon(512, 0.0))
    write_png(os.path.join(ROOT, "public", "icons", "icon-maskable-512.png"), 512, 512, render_icon(512, 0.14))
    write_png(os.path.join(ROOT, "public", "apple-touch-icon.png"), 180, 180, render_icon(180, 0.06))
    print("Generated PWA & Android launcher PNG icons")


if __name__ == "__main__":
    main()
