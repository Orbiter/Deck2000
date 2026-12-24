# CyberRack

Open `docs/index.html#view=models&model=cyberrack` to inspect the model.

## Frame

- The rack body is 220 mm wide, 150 mm deep and 80 mm high. The front
  opening is 200 × 60 mm. Handles extend 25 mm forward. The feet extend
  8 mm below the frame and the stacking sockets extend 6 mm above it.
- Both sides follow the same depth sequence of 10 + 60 + 10 + 60 + 10 mm.
  Posts centered at Y = 5, 75 and 145 mm form two 60 × 60 mm bays per side.
- The front lower rail uses two 100 mm struts meeting at X = 110 mm.
  The splice sits underneath with its raised lip inside, behind Y = 10 mm.
  Keep the front mounting plane at Y = 0 clear for faceplates. The splice
  holes align at X = 90, 100, 120 and 130 mm, all at Y = 5 mm. The other
  three crossbars use continuous 200 mm struts.
- Downward-facing feet and upward-facing sockets share the same stacking
  axes at X = 12 and 208 mm, Y = 12 and 138 mm.

## Example equipment

The unmodified [grid blade](../../parts/blade_raster_060_150.obj) stands
vertically at X = 165 mm. Its 10 mm grid requires an adapter to match the
[58 × 49 mm Raspberry Pi 4 Model B mounting pattern](https://pip-assets.raspberrypi.com/categories/545-raspberry-pi-4-model-b/documents/RP-008343-DS-1-raspberry-pi-4-mechanical-drawing.pdf).
No board, adapter or mounting hardware is included.

A nominal 60 × 60 × 10 mm fan helper fills the left rear bay. The 10 mm
thickness and outward airflow are assumptions. This is a layout example
with no allowance for manufacturing tolerances. Check clearance and fan
retention before fabrication. See the [fan notes](../../components/fan_060_060_10.LICENSE.txt).
