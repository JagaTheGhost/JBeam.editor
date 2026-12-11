# Inspector, Structure Tree & Diagnostics

## 1. Right Sidebar: `Inspector` & `Structure`

### Element Inspector (`Inspector` Tab)
Selecting any **Node**, **Beam**, **Triangle/Quad**, **TorsionBar**, **SlideNode**, or **PressureWheel** in the 3D viewport opens its detailed card in the **Inspector**:
- **Nodes**: Edit coordinates (`posX`, `posY`, `posZ`), `nodeWeight` (kg), `frictionCoef`, `nodeMaterial`, `collision`, `selfCollision`, `group`, and navigate directly to connected beams/surfaces.
- **Beams**: Edit `beamSpring`, `beamDamp`, `beamDeform`, `beamStrength` (with one-click **`FLT_MAX`** toggle), `beamType`, `breakGroup`, `deformGroup`, or apply quick stiffness presets and subdivide beams.
- **Multi-Node Batch Edit**: When multiple nodes are selected, batch-update `nodeWeight`, `group`, or run the **Batch Renamer**.
- **Surfaces (`triangles` / `quads`)**: Edit `dragCoef`, `liftCoef`, `groundModel`, and **Flip Normal** winding.
- **Physics Sanity Warnings**: Warns if `beamSpring` is dangerously high relative to `nodeWeight` or if `beamDamp` may cause physics instability in BeamNG's 2000 Hz solver.
- **Jump to Code**: Click **Jump to Code** on any element to navigate straight to its exact line in Monaco.

### Structure Tree (`Structure` Tab)
Displays a searchable hierarchy of the active part's **Nodes**, **Beams**, **Triangles**, and **Quads**:
- **Single-Click Collapse**: Click any section header (`NODES`, `BEAMS`, `TRIS`, `QUADS`) once to expand or collapse it.
- **3D Hover Isolation & Dimming**: Hovering over any node, beam, triangle, or quad row in the Structure Tree highlights that element in the 3D viewport and dims the rest of the vehicle for focused inspection.

---

## 2. Bottom Panel: `Problems` & `BeamNG Game Log`

### JBeam Diagnostics (`Problems` Tab)
Validates your open JBeam documents in real time for:
- **Syntax & Table Errors**: SJSON syntax errors, unclosed braces, and mismatched table header columns.
- **Broken References**: Missing node references in `beams`, `triangles`, `quads`, `torsionbars`, `rails`, `slidenodes`, `refNodes`, `camerasInternal`, and `pressureWheels`.
- **Modifier Leaks**: Unclosed inline modifier objects (e.g., `breakGroup` or `deformGroup` left active across unrelated sections).
- **Structural Warnings**: Duplicate node IDs, degenerate surfaces, single-beam `breakGroup` warnings, and `flexbodies` `deformGroup` mismatches.
- **Severity Filters**: Toggle **Errors**, **Warnings**, and **Notices** independently, and click any problem row to jump directly to its line in Monaco.

### BeamNG Game Log
Switch to the **BeamNG Game Log** sub-tab inside the bottom panel to parse and inspect `beamng.log` entries alongside your JBeam diagnostics.

---

## 3. Live Simulation Connection (`SimConnection`)

Connect JBeam.editor directly to a running **BeamNG.drive** instance via the toolbar or bottom status bar:
- **Instant Vehicle Reload (<kbd>Ctrl + R</kbd>)**: Trigger an immediate vehicle reload in BeamNG.drive after saving edits.
- **Bidirectional Node Selection**: Selecting nodes in JBeam.editor highlights them on the live vehicle in-game.
- **Live Deformation Mirroring**: Inspect real-time node deformation and stress states from the game inside JBeam.editor.
