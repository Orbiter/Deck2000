"""Generate a nominal Ø18 × 65 mm cell for placement only, positive end at +X."""
from math import cos, sin, tau
from pathlib import Path

TARGET = Path(__file__).resolve().parents[1] / "docs/components/electronics_18650_cell.obj"


def model():
    lines = ["# 18650 battery cell | Deck2000 layout reference in mm"]
    count = 0

    def surface(name, color, profile):
        nonlocal count
        lines.append("o " + name)
        rgb = " ".join(f"{int(color[i:i+2],16)/255:.4f}" for i in (0, 2, 4))
        previous = []
        for x, radius in profile:
            ring = []
            for i in range(64 if radius else 1):
                angle = tau*i/64
                lines.append(f"v {x:.4f} {radius*cos(angle):.5f} {radius*sin(angle):.5f} {rgb}")
                count += 1
                ring.append(count)
            if previous:
                for i in range(64):
                    a, b = previous[i % len(previous)], previous[(i+1) % len(previous)]
                    c, d = ring[(i+1) % len(ring)], ring[i % len(ring)]
                    if a != b:
                        lines.append(f"f {a} {b} {c}")
                    if c != d:
                        lines.append(f"f {a} {c} {d}")
            previous = ring

    surface("negative", "a6b0bd", [(-32.5, 0), (-32.5, 7.3), (-32.38, 7.6)])
    surface("sleeve", "247e86", [(-32.38, 7.6), (-32.38, 8.55), (-32.23, 8.85),
                                (-31.95, 9), (28.2, 9), (28.5, 8.8), (29, 8.8), (29.3, 9), (30.4, 9)])
    surface("rim", "195d6e", [(30.4, 9), (31.7, 9), (32, 8.86), (32.15, 8.55), (32.15, 7)])
    surface("insulator", "f0eee3", [(32.15, 7), (32.2, 6.9), (32.2, 4.7), (32.12, 4.6)])
    surface("positive", "c4cbd2", [(32.12, 4.6), (32.12, 3.8), (32.46, 3.7), (32.5, 3.5), (32.5, 0)])
    return "\n".join(lines)+"\n"


if __name__ == "__main__":
    TARGET.write_text(model(), encoding="utf-8")
