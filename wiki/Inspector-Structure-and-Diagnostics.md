# Inspector, Structure Tree & Diagnostics

## 1. Right Sidebar: `Inspector` & `Structure` (`Ctrl+J`)

### Element Inspector (`Inspector` Tab)

Selecting an element in the 3D viewport opens its dedicated card in the **Inspector**:

- **Nodes**: Edit coordinates (`posX`, `posY`, `posZ`), `nodeWeight` (kg), `frictionCoef`, `nodeMaterial`, `collision`, `selfCollision`, `group`, and navigate to connected beams/surfaces.
- **Beams**: Edit `beamSpring`, `beamDamp`, `beamDeform`, `beamStrength` (with one-click **`FLT_MAX`** toggle), `beamType`, `breakGroup`, `deformGroup`, apply stiffness presets, or subdivide the beam.
- **Multi-Node Batch Edit**: Batch-update `nodeWeight`, `group`, or configure **Batch Renamer** patterns.
- **Surfaces (`triangles` / `quads`)**: Inspect `dragCoef`, `liftCoef`, `groundModel`, click **Flip Normal** to reverse vertex winding, or delete the surface.
- **Physics Entities**: Dedicated read/inspect cards for `pressureWheels`, `torsionbars`, `slidenodes`, and mechanisms (`thrusters`, `couplers`, `props`, `spotlights`) with **Jump to Code**.
- **Physics Sanity Warnings**: Warns when `beamSpring` or `beamDamp` is dangerously high relative to connected `nodeWeight` values.

### Structure Tree (`Structure` Tab)

Displays a searchable hierarchy of the active part's **Nodes**, **Beams**, **Triangles**, and **Quads**:

- Click any section header (`NODES`, `BEAMS`, `TRIS`, `QUADS`) once to expand or collapse it.
- Hovering over a row highlights that element in 3D and dims the rest of the vehicle for focused inspection.

---

## 2. Bottom Panel: `Problems` & `BeamNG Game Log` (`Ctrl+\``)

### JBeam Diagnostics (`Problems` Tab)

Validates open JBeam documents in real time for:

- **Syntax Errors**: SJSON syntax errors, unclosed braces, and malformed rows.
- **Broken References**: Missing node IDs in `beams`, `triangles`, `quads`, `torsionbars`, `rails`, `slidenodes`, `refNodes`, `camerasInternal`, and `pressureWheels`.
- **Structural Warnings**: Duplicate node IDs, self-referencing beams (`id1 == id2`), `flexbodies` group/mesh mismatches, and `pressureWheels` configuration issues (`wheelDir`, `numRays`).
- **Severity Filters**: Toggle **Errors**, **Warnings**, and **Notices** independently, and click any item to jump to its line in Monaco.

### BeamNG Game Log

Switch to the **BeamNG Game Log** sub-tab to inspect `beamng.log` entries alongside your JBeam diagnostics.
