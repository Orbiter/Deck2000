# CyberPi4

Open `docs/index.html#view=models&model=cyberpi4` to inspect the assembly.
This is a reconstruction from two images. The original manufacturing drawings
and the electronics were unavailable.

## Reference dimensions

- The body is 100 mm wide, 120 mm deep and 120 mm tall. Two 10 mm side
  frames flank 80 mm crossbars. The top is open.
- The two 120 × 120 × 25 mm fan helpers share a 105 mm mounting pitch with
  the side frames and outer grilles. Both fans are oriented for left-to-right
  airflow. This direction is an assumption.
- The 85 × 105 × 3 mm floor extends 2.5 mm into each surrounding groove.
  The panel midplane is at Z = 5 mm. The posts shift its bounding box center
  to Z = 10 mm.
- Including the handles, rear rim and grilles, the assembly spans X = −35 to
  135, Y = −28 to 123.6 and Z = 0 to 120 mm.

## Estimated features

The front uses four horizontal openings on the left, three vertical openings
on the right and a lower slot. The top and bottom right openings have recessed
seats. The rear panel has three additional holes. The floor has four 10 mm
posts with 3.2 mm bores on an assumed 45 × 45 mm pattern. These are visual
estimates. Check panel thickness, opening sizes, hole positions, fastener
clearances and the actual board footprint before making parts. The post
pattern is not a verified Raspberry Pi mounting pattern.

The panel generator uses the original faceplate and floor meshes. To adjust
the dimensions, edit `tools/cyberpi4_panels.py`, run it with NumPy and
manifold3d 4 installed, then run `python3 tools/update_models.py`. These
packages are only used to regenerate the optional panel geometry.

## Fan credit

[120x25 Cooling Fan, DC Axial](https://communitycad.dev/models/120x25-cooling-fan-dc-axial-852)
by CommunityCAD Standard Parts, published by CommunityCAD Standard Parts,
IronPixel Labs LLC, https://communitycad.dev. Copyright 2026 IronPixel Labs LLC.
Uploaded by Milo. Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The original simplified STEP model was triangulated in millimeters using
occt-import-js. The OBJ retains the source axes. The viewer applies the
orange display color. See the [original license](../../helpers/fan_120_120_25.LICENSE.txt).
