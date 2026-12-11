# 3D Viewport & View Modes

The **3D Structure Viewport** (WebGL / Three.js) renders your vehicle's nodes, beams, triangles, quads, Collada `.dae` visual meshes, and live physics overlays.

---

## 1. Camera Navigation & Orientation Gizmo

- **Orbit**: Middle-mouse drag (or Left-drag on empty space when in camera/orbit).
- **Pan**: <kbd>Shift</kbd> + Middle-mouse drag (or Right-drag).
- **Zoom**: Mouse scroll wheel.
- **Blender-Style Orientation Gizmo** (top-right): Click **X / -X / Y / -Y / Z / -Z** axis spheres to snap smoothly to Front (`-Y`), Rear (`+Y`), Left (`+X`), Right (`-X`), Top (`+Z`), or Bottom (`-Z`) orthographic views (or press <kbd>Numpad 1</kbd> / <kbd>3</kbd> / <kbd>7</kbd>, <kbd>5</kbd> for Ortho/Persp, <kbd>9</kbd> to invert).
- **Viewport Overlay Controls**:
  - **Nodes / Beams / Tris** quick toggles in the top-right viewport bar.
  - **Background Themes**: *Editor Gray*, *Theme Charcoal*, *CAD Slate*, and *Pitch Black*.
  - **Grid Snapping vs. DAE Snapping**: Mutually exclusive snapping modes so grid steps and `.dae` vertex magnetism never fight each other.
  - **Detached Secondary Viewport**: Pop the 3D viewport out into a second monitor window while keeping full bidirectional sync with the main editor!


---

## 2. Viewport Source Modes (`Part` Â· `Multi-Part` Â· `Assembly`)

Switch the active viewport scope from the top-left viewport selector:

| Mode | What It Shows | Best Used For |
| :--- | :--- | :--- |
| **Part** | Only the currently active `.jbeam` file | Focused editing of a single part (`suspension_F`, `door_FL`, etc.) |
| **Multi-Part** | All currently open editor tabs combined in one 3D scene | Comparing and connecting adjacent parts (`suspension_F` + `body` + `subframe`) |
| **Assembly** | Full vehicle assembled from `.pc` config & `slots`/`slots2` tree | Full-vehicle inspection, wheel fitment, CoG, aerodynamics, and `.dae` alignment |

### Multi-Part Mode Tools (`CAD Wire` Â· `Joints` Â· `Cross` Â· `Auto-Mount` Â· `Clash Inspector`)
When **Multi-Part** mode is active, additional controls appear in the viewport bar:
- **Background Tab Style (`CAD Wire` / `Joints` / `Cross`)**: Control how non-active open tabs render (wireframe/ghost, joint anchors, or cross-part connections).
- **Auto-Mount / Virtual Cross-Part Beams**: Visualizes cross-part beam connections (`|VIRTUAL` dash-dot lines with `optional: true`) and external reference node diamond cages.
- **Clash Inspector**: Detects overlapping/coincident node IDs across open parts and lets you auto-prefix or inspect them in 3D.



---

## 3. View Modes Floating HUD (`Parts` Â· `Type` Â· `Crash` Â· `Heat` Â· `Variables`)

Click **View Modes** in the top viewport bar to open the floating inspection HUD:


### `Parts` Tab (3-Level Component Family & DAE Hierarchy)
- Groups parts by **File** (in Multi-Part mode), **Component Family** (e.g., `suspension_F`, `strut_F`, `swaybar_F`), **Config/Variant**, and bound **DAE Submeshes**.
- **Eye**: Toggle visibility per family, part, or submesh.
- **Solo (`S`)**: Isolate a single part, family, or flexbody (automatically suppressing unrelated wheel skeletons and unassociated `.dae` meshes).


### `Type` Tab
- Colors and filters **Beams** (`Normal`, `Hydro`, `Aniso`, `External (---)`, `Support`, `Bounded`, `Pressure`), **Nodes** (`Collision`, `Non-Coll`, `Mount`, `External (â—‡)`, `Self-Coll`, `Wheel Hub`, `Fixed`), and **Surfaces** (`Collision Hull`, `Aero Only`, `Pressure`).
- Click any chip to toggle visibility or use quick solo buttons (`Solo Support`, `Solo External`, `Solo Hydro`, `Solo Mounts`, `Solo Hubs`, `Solo Aero`, `Solo Hull`).


### `Crash` Tab
- Decodes `breakGroup` (detachment joints like bumper mounts/door hinges) and `deformGroup` (crumple/glass/light damage zones) with distinct colors, tallies, *All Zones / Break / Deform* filters, and 1-click soloing.


### `Heat` Tab
- **Engineering Heatmaps**: Switch between **Mass** (`nodeWeight` in kg), **Stiffness** (`beamSpring`), **Deform** (`beamDeform`), **Strength** (`beamStrength`), or **Off**, with a live `min` / `mid` / `max` color ramp.


### `Variables` Tab
- Live-tune `$variables` exposed by the active JBeam parts and watch `"$=..."` node positions and offsets update immediately in 3D.

---

## Related Guides
- [Assembly Workspace & Slots](Assembly-Workspace-and-Slots) â€” full `.pc` configuration and slot tree
- [Collada DAE, PBR & Workflows](Collada-DAE-PBR-and-Workflows) â€” `.dae` meshes, `materials.json` PBR, and `.dds` textures
