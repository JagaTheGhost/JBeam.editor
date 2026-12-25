# Collision Geometry & Normals

This tutorial explains how collision geometry works in **JBeam.editor** and how to inspect, fix, or remove unwanted collision elements.

---

## 1. JBeam Physics Geometry vs. Exterior 3D Model

- **Exterior 3D Model (`.dae`)**: Visual-only mesh created in Blender or another 3D tool. It has **no** collision or physics in BeamNG.drive.
- **JBeam Collision Geometry (`nodes`, `triangles`, `quads`)**:
  - **Nodes** with `"collision": true` collide with the ground and other vehicles.
  - **`triangles` and `quads`** form the solid collision hull (and aerodynamic drag/lift surfaces) between nodes.

---

## 2. Checking and Fixing Face Orientation (Winding Order)

In BeamNG.drive, the vertex order of a triangle or quad determines which side faces **outward**. Inverted (inward-facing) triangles can cause terrain or other vehicles to snag inside your bodywork.

1. Open the **View** menu (or viewport **View** popover) and enable **Face Orientation**.

2. Inspect your vehicle in 3D: outward-facing surfaces render in **blue**, while inward-facing (backface) surfaces render in **red**.
3. Click any red inward-facing triangle or quad with **Select & Move** (`W` or `V`).
4. In the **Inspector** (right sidebar), click **Flip Normal** to reverse its vertex winding in the `.jbeam` file. _(If **X-Mirror** is enabled, the mirrored partner surface is flipped as well.)_

---

## 3. Finding and Removing Unwanted Distant Collision Geometry

Stray or distant collision nodes, beams, or triangles (for example, leftover test nodes or mis-scaled coordinates far from the vehicle) can create invisible collision boxes or destabilize physics.

1. **Frame the Full Structure**: Press `.` (or `Home`) in the 3D viewport to fit the camera to all active geometry. If the camera zooms out much farther than the `.dae` body, stray distant nodes are likely present.
2. **Filter to Collision Elements**:
   - Open **View Modes** → **`Type`** tab.
   - Use **Solo Hull** (or toggle off non-collision elements) to isolate collision nodes and `triangles`/`quads`.
3. **Locate the Stray Elements**:
   - Orbit around the outer boundary or open the **Structure** tab (`Ctrl+J`) and hover over nodes/triangles to highlight them in 3D.
   - Press `Alt+F` _(Experimental)_ on a suspicious node to inspect its connected beams.
4. **Delete Safely**:
   - Select the stray triangle/quad or node (`W`/`V` or Box Select `B`) and press `Delete` (or click **Delete** in the Inspector).
   - **Caution:** Deleting a node cascades and deletes any beams, triangles, and quads attached to it. Use `Ctrl+Z` if you remove something unintentionally.
5. **Verify**: Press `.` / `Home` again to confirm the bounding framing now matches your vehicle, check the **Problems** panel (`Ctrl+\``) for dangling references, and save (`Ctrl+S`).
