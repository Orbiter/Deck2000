"""Rebuild only the three reference meshes. Requires manifold3d 4 and NumPy."""

from variant_mesh import DOCS, Manifold, blank, save_obj

OUTPUT = DOCS / "models" / "cyberpi4" / "variants"


def save(name, solid, description):
    save_obj(OUTPUT / (name + ".obj"), solid, description + " Estimated from the reference image.")


def build():
    OUTPUT.mkdir(exist_ok=True, parents=True)
    face = blank("plate_face-a_rim-b_120_100")
    front = face
    # Lower left coordinates and sizes in mm as viewed from the front.
    windows = [(13, 11, 74, 13), (73, 62, 10, 23)]
    windows.extend((13, 29 + 22 * i, 54, 17) for i in range(4))
    # Two right-hand apertures have a shallow, wider seat on the front.
    for x, y, w, h in [(69.5, 29, 17, 28), (71, 90, 15, 22)]:
        front -= Manifold.cube((w, h, 2)).translate((x, y, 2))
        windows.append((x + 2, y + 2, w - 4, h - 4))
    for x, y, w, h in windows:
        front -= Manifold.cube((w, h, 6)).translate((x, y, -1))
    save("front-panel", front, "Rim B faceplate with eight equipment openings.")

    rear = face
    for height in (25, 45, 85):
        rear -= Manifold.cylinder(6, 1.8, quality=24).translate((50, height, -1))
    save("rear-panel", rear, "Rim B faceplate with three additional mounting holes.")

    tray = blank("plate_105_085_03")
    for x in (20, 65):
        for y in (30, 75):
            tray += Manifold.cylinder(11, 4, quality=32).translate((x, y, 2))
            tray -= Manifold.cylinder(15, 1.6, quality=24).translate((x, y, -1))
    save("mounting-tray", tray, "Grooved-frame floor with four 10 mm tall posts.")


if __name__ == "__main__":
    build()
