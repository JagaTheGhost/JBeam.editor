# 3D Modeling & Selection Tools

JBeam.editor's **Left Tool Shelf** inside the 3D viewport provides direct structural authoring with lossless AST write-back.

---

## 1. Left Tool Shelf

| Tool               |  Shortcut  | Description                                                                                                              |
| :----------------- | :--------: | :----------------------------------------------------------------------------------------------------------------------- |
| **Select & Move**  | `W` or `V` | Click nodes, beams, triangles, quads, or wheels to inspect/move them. Hold `Shift` to multi-select.                      |
| **Box Select**     |    `B`     | Drag a marquee rectangle in 3D to select multiple nodes (`Shift+Drag` also works in Select mode).                        |
| **Add Node**       |    `N`     | Click in 3D (snapping to grid or `.dae` vertices) to insert a node.                                                      |
| **Add Beam**       |    `C`     | Click two existing nodes to create a beam (supports cross-part beams in Multi-Part mode).                                |
| **Add Triangle**   |    `T`     | Click three nodes to create a `triangles` collision/aero face.                                                           |
| **Add Quad**       |    `Q`     | Click four nodes to create a `quads` face.                                                                               |
| **Batch Renamer**  |    `R`     | Click nodes sequentially in 3D to rename them using a pattern (e.g., `#fl`, `node_#_r`, `cab##`) with cascading updates. |
| **Topology Focus** |  `Alt+F`   | _(Experimental)_ Isolates selected nodes, directly connected beams, and immediate neighbor nodes.                        |
| **Extrude**        |    `E`     | Extrudes selected node(s) with connecting beams and cross-bracing.                                                       |
| **Quick Connect**  |    `F`     | 2 nodes → beam, 3 nodes → triangle, 4 nodes → quad.                                                                      |
| **Subdivide**      |     —      | Splits a selected beam into segments with midpoint node(s).                                                              |
| **Delete**         |  `Delete`  | Deletes selected node(s), beam, triangle, or quad from the AST.                                                          |

Press `Esc` (or right-click) to cancel an active creation tool.

---

## 2. Translation Gizmo & Symmetry

- **Single & Cluster Gizmos**: Dragging the XYZ gizmo updates `posX`, `posY`, `posZ` (including `"$=..."` expressions and assembly `nodeOffset`/`nodeRotate` inverse transforms) directly in `.jbeam`.
- **`X-Mirror` Toggle**: When enabled in the top viewport bar, creating, moving, renaming, or flipping normals on a left/right node (`*r` ↔ `*l`, `*R` ↔ `*L`) automatically mirrors the operation to its bilateral partner.
- **PCA Symmetry Plane Detection** _(Experimental)_: Computes Principal Component Analysis across node coordinates to detect mirror planes and highlight asymmetric nodes.

---

## 3. Blueprints, OBJ Converter & 0.40 System Placers

- **Blueprints** (`Tools → Blueprints`): Load Front, Side, Rear, and Top reference images onto 3D planes and calibrate scale with **2-Point Wheelbase Calibration**.
- **OBJ Converter** (`Tools → OBJ Converter`): Import `.obj` meshes as JBeam `nodes` + `beams` + `triangles` with vertex welding, or export JBeam to `.obj`.
- **0.40 System Placers** (`Tools → 0.40 System Placers`): Scaffold BeamNG `triggers`, modular bulb slots, and occupant seats onto selected nodes.
