# Physics Diagnostics & Wheels

Open the **Physics** dropdown in the top-right viewport bar to toggle real-time BeamNG physics visualizations and validate how your JBeam will behave before launching the game.

---

## 1. `pressureWheels` & `Ghost Wheels`

In BeamNG.drive, wheels and tires are procedurally generated from `"pressureWheels"` (and legacy `"hubWheels"`) tables rather than hand-authored node-by-node:

```jsonc
"pressureWheels": [
  ["name", "hubGroup", "group", "node1:", "node2:", "nodeS", "nodeArm:", "wheelDir"],
  // Tire & Rim geometry + pressure
  {"radius": 0.34, "tireWidth": 0.225, "hubRadius": 0.20, "hubWidth": 0.19, "numRays": 16},
  {"pressurePSI": 32, "maxPressurePSI": 50, "tireSpring": 180000, "tireDamp": 220},
  ["FL", "wheel_FL", "tire_FL", "fh1l", "fh5l", 9999, "fh3l", 1]
]
```

### How JBeam.editor Visualizes `pressureWheels`
- **Multi-Part & Multi-Axle Inheritance**: Resolves `variables`, `$components`, and `$=...` Lua expressions (e.g., `simplifiedDuallies`, `$tirepressure_F`, `$trackoffset_F`), sequential `rowState` (`wheelOffset` per row for inner/outer dualies), `disable` conditions, and `slots`/`slots2` `nodeOffset` coordinates.
- **Soft-Body Skeleton**: Generates inner/outer hub nodes (`hin`/`hout`), tire carcass nodes (`tin`/`tout`), spoke beams, rim rings, sidewall beams (`|TIRESIDE`), tread rings (`|PRESSURED`), and pneumatic `PRESSURE` collision quads.
- **Interactive Picking**: Click any wheel in 3D to inspect its `radius`, `hubRadius`, `tireWidth`, `hubWidth`, `numRays`, `pressurePSI`, and jump straight to its definition in code.
- **Ghost Wheels & Tires** *(nested under PressureWheels Skeleton)*: Renders a smooth `LatheGeometry` tire carcass + stepped rim barrel (auto-adapting between 10-lug heavy truck hubs and 6-spoke passenger/sport hubs with inner brake rotors).

---

## 2. Suspension & Chassis Physics (`torsionbars`, `rails`, `slidenodes`)

### Torsion Bars / Swaybars (`"torsionbars"`)
4-node torsional springs (`[id1, id2, id3, id4]`) used for anti-roll bars and torsion-bar suspension:

```jsonc
"torsionbars": [
  ["id1:", "id2:", "id3:", "id4:"],
  {"spring": 1800, "damp": 15, "deform": 25000, "strength": 100000},
  ["arb_FL", "arb_L", "arb_R", "arb_FR"]
]
```
JBeam.editor renders central torsion axis cylinders, torque reaction spirals, and lever arms, plus flags coincident axes or missing nodes in the **Problems Panel**.

### Rails & SlideNodes (`"rails"`, `"slidenodes"`)
Used for MacPherson strut sliders, panhard/Watts linkages, and sliding doors:
- `"rails"` defines a guide line between two or more nodes.
- `"slidenodes"` binds a node (`|ATTACHED`) to slide along that rail.
- JBeam.editor renders guide polylines with end caps and sliding collar spheres.

### Center of Gravity (CoG)
Computes total vehicle mass (`kg`) from `nodeWeight` across active parts and places a **3D CoG marker** at the exact mass centroid so you can verify front/rear weight distribution and CoG height.

---

## 3. Aerodynamics, Reference Frame (`refNodes`), & Cameras

### Aerodynamics & Center of Pressure (CoP)
In BeamNG, `"triangles"` and `"quads"` with `dragCoef` and `liftCoef` generate aerodynamic drag and downforce. JBeam.editor computes:
- Frontal projected area ($A_{\text{frontal}}$ in $\text{m}^2$ along BeamNG $-Y$) and lateral area
- 3D **Center of Pressure (CoP)** marker and stability margin relative to CoG
- **Surface Flow Vectors** *(nested toggle)* showing airflow normals on aerodynamic panels

### Frame Triad (`refNodes`) & Cockpit Cameras (`camerasInternal`)
- **`refNodes`**: Defines the vehicle's official orientation (`ref:`, `back:`, `left:`, `up:`) used by BeamNG for speed, pitch/roll, camera orientation, and AI driving. JBeam.editor renders the triad arrows and validates orthogonality.
- **`camerasInternal`**: Renders driver POV camera frustum pyramids, eye markers, and anchor node tethers (`id1`..`id6`), checking for invalid FOV or missing anchors.

---

## Related Guides
- [JBeam Language & Physics Guide](JBeam-Language-and-Physics-Guide) â€” `nodeWeight`, `beamSpring`, `beamType`, and expressions
- [Mechanical Workspace & Powertrain](Mechanical-Workspace-and-Powertrain) â€” suspension kinematics solver & 2-node hydro/mount placement
