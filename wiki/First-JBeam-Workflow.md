# Your First JBeam Workflow

This tutorial walks through a complete beginner workflow: opening a vehicle mod, inspecting and moving a node in 3D, checking diagnostics, saving, and reloading in BeamNG.drive.

> [!NOTE]
> **Prerequisites:** Complete [Getting Started](Getting-Started) and have an unpacked BeamNG vehicle mod folder (for example, `mods/unpacked/my_mod/vehicles/my_car/`).

---

## Step 1: Open Your Vehicle Folder

1. Open **File → Open Folder...** (`Ctrl+Shift+O`).
2. Select your vehicle's folder (`vehicles/<vehicle_id>/`).
3. **What you should see:** The **Files** sidebar populates with your `.jbeam`, `.dae`, and `.pc` files, and the 3D viewport loads your vehicle's structure.

---

## Step 2: Open a `.jbeam` Part and Inspect It in 3D

1. In the **Files** sidebar, click a part file such as `my_car_frame.jbeam` or `my_car_bumper_F.jbeam`.
2. The file opens in the **Monaco Code Editor**, and the 3D viewport renders its nodes (spheres), beams (lines), and collision/aero triangles.
3. In the **3D Viewport**, click any node sphere with the **Select & Move** tool (`W` or `V`).
4. **What you should see:**
   - A 3-axis translation gizmo (`X`, `Y`, `Z`) appears on the selected node.
   - The **Inspector** (right sidebar) shows the node's ID, coordinates (`posX`, `posY`, `posZ`), `nodeWeight`, `group`, and connected beams.
   - The Monaco editor highlights the corresponding row in `"nodes"`.

---

## Step 3: Make a Lossless Edit

1. Drag one axis arrow on the 3D gizmo (or edit `posX` / `posY` / `posZ` in the **Inspector**).
2. **What you should see:** Only that node's numeric coordinate in the `.jbeam` file updates—your `//` comments, indentation, and table headers remain untouched.
3. If you want to undo, press `Ctrl+Z`.

---

## Step 4: Check the Problems Panel

1. Press `Ctrl+\`` (or click the **Problems** tab at the bottom) to open the diagnostics panel.
2. Verify there are no red **Errors** (such as missing node references or SJSON syntax errors).
3. If a warning or error appears, click the row to jump straight to that line in Monaco.

---

## Step 5: Save and Test in BeamNG.drive

1. Press `Ctrl+S` to save the modified `.jbeam` file.
2. Launch **BeamNG.drive** and spawn your vehicle (for example on **Gridmap**).
3. When **SimConnection** is connected, press `Ctrl+R` in JBeam.editor (or `Ctrl+R` inside BeamNG.drive) to hot-reload the vehicle with your updated `.jbeam`.

---

## Next Steps

- [JBeam Language & Physics Guide](JBeam-Language-and-Physics-Guide) — Understand `nodeWeight`, `beamSpring`, and `TableSchema`
- [Working with Nodes, Beams & Triangles](Working-with-Nodes-Beams-Triangles) — Add new geometry and connect parts
