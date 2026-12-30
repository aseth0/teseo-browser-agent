# Generates the extension's PNG icons (an orange rounded square with a white pointer that trails a thread
# in a loop: the cursor on a page, and the thread Teseo left behind him) with no dependencies: shapes drawn
# on a 128-unit grid, each pixel sampled several times for smooth edges.
#   python3 scripts/make-icons.py public/icon
import os, struct, sys, zlib

ORANGE = (194, 65, 12)
WHITE = (255, 255, 255)

def cubic(p0, p1, p2, p3, steps=32):
    """A cubic curve as points (p0 left out)."""
    return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d for a, b, c, d in zip(p0, p1, p2, p3))
            for t in (i / steps for i in range(1, steps + 1))]

# The pointer: its tip up and to the left, its corners rounded by a stroke along its edges.
POINTER = [(54, 20), (104, 54), (80, 61), (70, 84)]
# The thread, from under the pointer: down, around in a loop, and out to the corner.
THREAD = [(72, 76), *cubic((72, 76), (72, 122), (14, 112), (30, 86)), *cubic((30, 86), (42, 66), (66, 98), (20, 110))]
# At 16 px the loop would close into a blot: one wave instead.
THREAD_SMALL = [(72, 76), *cubic((72, 76), (66, 118), (44, 82), (20, 106))]

def inside_polygon(x, y, poly):
    hit = False
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            hit = not hit
    return hit

def near_segment(x, y, a, b, r):
    (ax, ay), (bx, by) = a, b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= r * r

def inside_rounded_square(x, y, lo=4, hi=124, r=28):
    cx, cy = min(max(x, lo + r), hi - r), min(max(y, lo + r), hi - r)
    return lo <= x <= hi and lo <= y <= hi and (x - cx) ** 2 + (y - cy) ** 2 <= r * r

def color_at(x, y, size):
    if not inside_rounded_square(x, y):
        return None
    thread, r = (THREAD_SMALL, 6) if size <= 16 else (THREAD, 4.5)
    strokes = [(a, b, 3) for a, b in zip(POINTER, POINTER[1:] + POINTER[:1])] + [(a, b, r) for a, b in zip(thread, thread[1:])]
    if inside_polygon(x, y, POINTER) or any(near_segment(x, y, a, b, r) for a, b, r in strokes):
        return WHITE
    return ORANGE

def png(size, samples=6):
    rows = []
    scale = 128 / size
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            r = g = b = a = 0
            for sy in range(samples):
                for sx in range(samples):
                    c = color_at((px + (sx + 0.5) / samples) * scale, (py + (sy + 0.5) / samples) * scale, size)
                    if c:
                        r, g, b, a = r + c[0], g + c[1], b + c[2], a + 1
            n = samples * samples
            row += bytes((r // a, g // a, b // a, round(255 * a / n)) if a else (0, 0, 0, 0))
        rows.append(bytes(row))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows), 9)) + chunk(b'IEND', b''))

out = sys.argv[1]
for s in (16, 32, 48, 128):
    with open(os.path.join(out, f'{s}.png'), 'wb') as f:
        f.write(png(s))
