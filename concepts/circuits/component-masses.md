# Component masses

The [mass inputs](../../docs/masses.json) record what went on the scale.
Parts, Construction and Electronics use their existing catalog IDs. A filename,
translated title or robot instance name can change without changing the weight.
The [page generator](../../tools/masses.cjs) publishes these records with the
offline library, so opening the site directly needs no JSON request.

## Recording a result

Use one entry in `items` for one complete component. Record a positive number
in grams at the precision reported, including fractional grams when available.

```json
"electronics_mb102_breadboard": { "grams": 33.5, "status": "measured" }
```

| Status | Meaning |
| --- | --- |
| `measured` | Someone weighed a sample of this exact part or set. Other prints and production batches can differ. |
| `estimated` | The value comes from a calculation, nominal specification or other approximation. |
| No record | Use a volume estimate for a printable part. Leave other unknown weights blank. |

Record battery holders and shields empty. The single-cell V3 weighs 21.9 g,
the dual-cell V8 weighs 36.6 g, the quad-cell V9 weighs 66.8 g and the 3S
holder weighs 21.7 g. Count each installed 18650 cell separately using the
44.7 g sample weight. DUO and RAT-01 Mini use the V3.

For a part with a printable fit model, set `"printed": false` when you
weigh the actual hardware. For example, the 30 × 70 mm prototyping PCB
weighs 6 g bare. The catalog and simulator use this measurement, while
the print density calculation skips it.

Use the optional `note` field to show what was on the scale alongside the
mass. The SG90 measurement is approximately 10 g including its cable. Its
double horn weighs another 0.4 g including one screw. Count that screw once,
with the horn. The 4 g Pico 2 and its optional headers are separate.
The 29.4 g N20 measurement applies to the standard gear motor without an
encoder. The encoder and lead screw variants remain unweighed.

The latest GY-521 MPU6050 measurement of **1.75 g** replaces the earlier
2.45 g reading. DUO models the eight-pin header separately. The difference
between the readings does not establish the header's weight.

Keep ambiguous identifications in `unmatched` until a specific catalog ID is
confirmed. Move the measurement to `items` once identified.

## Estimating the weight of a print

The [calculation](../../tools/print_masses.cjs) uses the enclosed volume of
each binary STL in `docs/parts/`. It sums signed tetrahedral volumes in mm³
and divides by 1,000 to obtain cm³. Holes and cavities reduce the volume.
Zero-area triangles contribute nothing. Open edges, unbalanced face winding
or a nonpositive total stop the calculation. The [checks](../../tools/check_masses.cjs)
independently integrate each OBJ and compare the two volumes. The resulting
[CSV](../../docs/parts/masses.csv) has one row per printable part.

An **effective print density** describes how much the finished print weighs
per cm³ of model volume. It includes the effect of infill and solid walls.
Changing the filament, infill, wall count or part shape can change the
result. Treat the two decimal places in the estimates as rounding for the
catalog. Actual print variation can be much larger.

1. Divide each individually measured print's grams by its model volume.
   Hardware, electronics, combined weighings and estimates stay out of the fit.
2. Find the median of those densities and the median absolute deviation
   from it. Keep samples within three median absolute deviations for
   calibration. All individual weighings retain their original values.
3. Divide the retained total mass by the retained total volume. Multiply
   each unweighed part's volume by this density before rounding to 0.01 g.
   Recalculate from the input measurements whenever a mesh or weight changes.

Four rack frames, the 120 mm handle and three Front strut A prints
weigh 338.4 g for 328.562 cm³ of modeled material. The 80, 100 and 200 mm
struts all have a 10 × 10 mm section and weigh 6.8, 9 and 17.6 g respectively.
Together the eight measurements give **1.02994 g/cm³**.

The 65 × 99 × 3 mm electronics grid inlay weighs **23.84 g**. Its modeled
volume of 17.927 cm³ gives 1.330 g/cm³, outside the calibration range.
The catalog and simulator use the measured weight for that inlay.
The N20 face mount and TT saddle yielded 1.967 and 2.085 g/cm³ respectively.
They remain measured at 3.35 g and 2.69 g. A repeat weighing of each single
piece would help explain the difference. Estimates for other small mounts
are particularly uncertain until more samples are available.

## Weighed together

Use one `combinations` entry for parts placed on the scale together. Each
occurrence in `members` represents one physical piece. Order has no effect.
The printed wheel measurement covers one N20 center and one chevron tire.
Both pages show **15 g · measured together**. For this set,
`allocateByVolume: true` divides the total in proportion to the two model
volumes. The center is **5.49 g estimated** and the tire is **9.51 g estimated**.
Different materials and print settings can change their individual shares.
If a later weighing supplies one piece's weight in `items`, the remaining
piece receives only the balance as an estimate.

Reserve this option for a measured set of distinct printed pieces whose
individual shares can reasonably be approximated by volume. Other sets
keep their combined record with no redistribution.

For future assembly totals, match actual installed sets before adding loose
pieces. Count each instance once. Four complete sets of these wheels contribute
60 g. An unmatched spare center contributes its individual estimate.
Report the known subtotal and missing pieces. If candidate
sets overlap ambiguously, require an explicit grouping. Keep estimated inputs
visible and reserve “measured assembly” for an actual whole-assembly weighing.

## Using the data in simulation

The [servo solver](../../CIRCUITS.md#servo-dynamics) combines the body masses
saved in each circuit with [generated local centers and inertia tensors](../../tools/simulation/build_shapes.cjs).
Enter a camera or other missing mass in the circuit's joint editor.
That change affects the selected body in the personal circuit only.
Unknown moving masses are listed below the preview and omitted from loads.

The [DUO compiler](../../tools/simulation/build_leg.cjs) converts grams to
kilograms. It uses individual records for matching base parts. A calibrated
rigid body retains its center of mass and inertia tensor. A conflicting mass
stops the build for review. Otherwise the compiler distributes the mass over
the printed solid or a uniform box for a helper. Unweighed prints use the
same estimates as the parts grid. Other unweighed components still use
the fixture's documented estimates.
The density distribution, center of mass and inertia remain approximations.

Separate masses or a calibrated rigid body will be needed to simulate the
rotation of a combined wheel accurately. Weighing the fully assembled robot
will provide an independent check for omitted leads, fasteners and payloads.

Follow the [refresh and verification steps](../../README.md#component-weights)
after changing the catalog.
