# Physics Diagnostics & Wheels

Open the **Physics** dropdown in the top-right viewport bar to toggle physics visualizations and validate structural behavior before launching BeamNG.drive.

> [!NOTE]
> **Editing vs. Inspection:** The overlays on this page (`pressureWheels`, `Ghost Wheels`, `torsionbars`, `rails`/`slidenodes`, `CoG`, `Aero/CoP`, `refNodes`, `camerasInternal`) are **visualizations and diagnostic inspectors** in the JBeam viewport. To edit `pressureWheels` or `torsionbars` values, click **Jump to Code** in the Inspector (or use the **[Mechanical Workspace](Workspace-Mechanical)** for interactive dyno curves and 2-node hydro/mount placement).

---

## 1. `pressureWheels` & `Ghost Wheels`

BeamNG generates wheels and tires procedurally from `"pressureWheels"` (and legacy `"hubWheels"`) tables:

```jsonc
"pressureWheels": [
  ["name", "hubGroup", "group", "node1:", "node2:", "nodeS", "nodeArm:", "wheelDir"],
  {"radius": 0.34, "tireWidth": 0.225, "hubRadius": 0.20, "hubWidth": 0.19, "numRays": 16},
  {"pressurePSI": 32, "maxPressurePSI": 50, "tireSpring": 180000, "tireDamp": 220},
  ["FL", "wheel_FL", "tire_FL", "fh1l", "fh5l", 9999, "fh3l", 1]
]
```

- **Soft-Body Skeleton**: Resolves `variables`, `$components`, `$=...` expressions, sequential `rowState` (`wheelOffset` for dualies), `disable` conditions, and `slots`/`slots2` `nodeOffset` coordinates to render hub nodes, tread nodes, spokes, sidewall beams (`|TIRESIDE`), tread rings (`|PRESSURED`), and pneumatic quads.
- **Ghost Wheels & Tires** _(nested under PressureWheels Skeleton)_: Renders a smooth `LatheGeometry` tire carcass + stepped rim barrel (auto-adapting between 10-lug heavy truck hubs and 6-spoke passenger/sport hubs).
- **Inspector & Diagnostics**: Click any wheel in 3D to inspect dimensions, PSI, spindle node chips, and **Jump to Code**. The **Problems** panel flags missing spindle nodes, invalid `wheelDir`, and odd `numRays`.

---

## 2. Suspension & Chassis Physics (`torsionbars`, `rails`, `slidenodes`)

- **Torsion Bars / Swaybars (`"torsionbars"`)**: 4-node torsional springs (`[id1, id2, id3, id4]`) rendered with a central shaft, torque reaction spiral, and lever arms. Clicking opens the **TorsionBar Inspector** with **Jump to Code**; diagnostics flag coincident axes or missing nodes.
- **Rails & SlideNodes (`"rails"`, `"slidenodes"`)**: Renders guide polylines with end caps and sliding collar spheres. Clicking a slidenode opens the **SlideNode Inspector**.

---

## 3. Center of Gravity (CoG), Aerodynamics & Reference Frame

- **Center of Gravity (CoG)**: Computes total mass (`kg`) from `nodeWeight` across active parts and places a 3D CoG marker with front/rear and left/right weight distribution percentages.
- **Aerodynamics & Center of Pressure (CoP)**: Estimates frontal/lateral projected area from `triangles`/`quads` with `dragCoef`/`liftCoef`, places a 3D **CoP** marker, and optionally renders **Surface Flow Vectors**.
- **Frame Triad (`refNodes`) & Cockpit Cameras (`camerasInternal`)**: Renders vehicle orientation axes (`ref:`, `back:`, `left:`, `up:`) and driver camera frustums/anchor tethers.

---

## Related Guides

- [Mechanical Workspace](Workspace-Mechanical) — Interactive dyno, gearing, and 2-node hydro/mount placement
- [Systems Workspace](Workspace-Systems) — Interactive `triggers`, lights, `glowMap`, `props`, `camerasInternal`, and `openables`
