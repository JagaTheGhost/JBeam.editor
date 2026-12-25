# 3D Viewport & View Modes

The **3D Structure Viewport** (Three.js / WebGL) renders your vehicle's nodes, beams, triangles, quads, Collada `.dae` visual meshes, and live physics overlays.

---

## 1. Camera Navigation & Orientation Gizmo

- **Orbit**: Middle-mouse drag (or Left-drag on empty space in Select mode).
- **Pan**: `Shift` + Middle-mouse drag (or Right-drag).
- **Zoom**: Mouse scroll wheel.
- **Fit to Structure**: Press `.` or `Home` to frame the active structure in the camera.
- **Blender-Style Orientation Gizmo** (top-right): Click **X / -X / Y / -Y / Z / -Z** axis spheres to snap to Front (`-Y`), Rear (`+Y`), Left (`+X`), Right (`-X`), Top (`+Z`), or Bottom (`-Z`) views, and use the viewport **Perspective / Orthographic** toggle in the UI. _(Note: Numpad camera shortcuts are not bound in the current release.)_
- **Background Themes**: Switch between _Editor Gray_, _Theme Charcoal_, _CAD Slate_, and _Pitch Black_.
- **Snapping (`G`)**: Grid snapping and DAE vertex snapping are mutually exclusive; press `G` to cycle grid snap steps (when Grid Snap is active) or toggle DAE vertex snapping.
- **Detached Secondary Viewport**: Click **Detach Viewport** to pop the 3D viewport into a second monitor window with bidirectional selection and edit sync.

---

## 2. Viewport Source Modes (`Part` · `Multi-Part` · `Assembly`)

| Mode           | What It Shows                                               | Best Used For                                                           |
| :------------- | :---------------------------------------------------------- | :---------------------------------------------------------------------- |
| **Part**       | Only the currently active `.jbeam` file                     | Focused editing of a single part                                        |
| **Multi-Part** | All currently open editor tabs combined                     | Comparing and connecting adjacent parts                                 |
| **Assembly**   | Full vehicle assembled from `.pc` config & `slots`/`slots2` | Full-vehicle inspection, wheel fitment, CoG, aero, and `.dae` alignment |

In **Multi-Part** mode, additional toolbar controls allow switching background tab rendering (**`CAD Wire`**, **`Joints`**, **`Cross`**), toggling **Auto-Mount** virtual cross-part beams, and inspecting overlapping node IDs with **Clash Inspector**.

---

## 3. View Modes Floating HUD (`Parts` · `Type` · `Crash` · `Heat` · `Variables`)

Click **View Modes** in the top viewport bar to open the floating inspection HUD:

- **`Parts` Tab (Part & Multi-Part Isolation)**: Groups parts by File (in Multi-Part mode), Component Family, Variant, and bound DAE Submeshes. Use the **Eye** icon to toggle visibility or **Solo (`S`)** to isolate a single file group, family, part, or flexbody.
- **`Type` Tab**: Color-codes and filters Beams (`Normal`, `Hydro`, `Aniso`, `External`, `Support`, `Bounded`, `Pressure`), Nodes (`Collision`, `Non-Coll`, `Mount`, `External`, `Self-Coll`, `Wheel Hub`, `Fixed`), and Surfaces (`Collision Hull`, `Aero Only`, `Pressure`), with quick solo buttons.
- **`Crash` Tab**: Decodes `breakGroup` (detachment joints) and `deformGroup` (damage/glass zones) with _All Zones / Break / Deform_ filters and 1-click soloing.
- **`Heat` Tab**: Color ramps for **Mass** (`nodeWeight`), **Stiffness** (`beamSpring`), **Deform** (`beamDeform`), and **Strength** (`beamStrength`).
- **`Variables` Tab**: Live-tune `$variables` exposed by active parts and preview `"$=..."` node positions and `nodeOffset` expressions immediately in 3D.

---

## Related Guides

- [3D Modeling & Selection Tools](3D-Modeling-and-Selection-Tools)
- [Collision Geometry & Normals](Collision-Geometry-and-Normals)
- [Collada DAE, PBR & Workflows](Collada-DAE-PBR-and-Workflows)
