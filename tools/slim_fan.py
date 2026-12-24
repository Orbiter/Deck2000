"""Rebuild the slim fan reference mesh with manifold3d 4 and NumPy."""

from math import cos, radians, sin

from manifold3d import CrossSection

from variant_mesh import DOCS, Manifold, save_obj


def slim_fan():
    # Nominal 6010 envelope. Rounded frame, hub and illustrative swept rotor.
    frame = CrossSection.square((54, 54), center=True).offset(3, quality=32)
    fan = Manifold.extrude(frame, 10)
    fan -= Manifold.cylinder(12, 28, quality=80).translate((0, 0, -1))
    for x in (-25, 25):
        for y in (-25, 25):
            fan -= Manifold.cylinder(12, 2.15, quality=32).translate((x, y, -1))

    fan += Manifold.cylinder(9.5, 10, quality=64)
    arm = Manifold.cube((25, 2, 1.4)).translate((6, -1, 0))
    for angle in range(0, 360, 90):
        fan += arm.rotate((0, 0, angle + 45))

    def point(radius, angle):
        return (radius * cos(radians(angle)), radius * sin(radians(angle)))

    leading = [point(9 + i, 0.08 * i * i) for i in range(19)]
    trailing = [point(9 + i, 0.08 * i * i + 25 - i * .4) for i in range(18, -1, -1)]
    profile = CrossSection(leading + trailing)
    vane = Manifold.extrude(profile, 7, n_divisions=3, twist_degrees=16)
    for angle in range(0, 360, 40):
        fan += vane.rotate((0, 0, angle)).translate((0, 0, 2))
    return fan


if __name__ == "__main__":
    save_obj(DOCS / "components" / "fan_060_060_10.obj", slim_fan(),
             "60 x 60 x 10 mm axial fan reference. 50 mm mounting pitch. Illustrative rotor.")
