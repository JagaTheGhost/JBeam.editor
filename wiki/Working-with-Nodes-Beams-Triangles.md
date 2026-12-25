# Working with Nodes, Beams & Triangles

This guide covers the core structural editing operations in the **JBeam** workspace (`Ctrl+Alt+1`).

---

## 1. Selection & Multi-Selection

- **Single Select (`W` or `V`)**: Click any node, beam, triangle, quad, or wheel in the 3D viewport to inspect it.
- **Multi-Select**:
  - Hold `Shift` and click multiple nodes to build a cluster selection.
  - Press `B` (Box Select) or `Shift+Drag` in **Select & Move** mode to drag a marquee rectangle over multiple nodes.
- **Centroid Gizmo**: When multiple nodes are selected, a unified translation gizmo appears at their geometric center so you can move the cluster together while preserving relative spacing.

---

## 2. Creating Geometry

| Action            | Shortcut | How to Use                                                                                                                                                  |
| :---------------- | :------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Add Node**      |   `N`    | Click in the 3D viewport (snapping to grid or `.dae` vertices via `G`) to insert a node with your default `nodeWeight`.                                     |
| **Add Beam**      |   `C`    | Click two existing nodes sequentially to connect them with a beam. In **Multi-Part** mode, connecting nodes from different parts creates a cross-part beam. |
| **Add Triangle**  |   `T`    | Click three existing nodes in order to create a `triangles` collision/aero face.                                                                            |
| **Add Quad**      |   `Q`    | Click four existing nodes in order to create a `quads` face.                                                                                                |
| **Quick Connect** |   `F`    | Select 2 nodes → creates a beam; select 3 nodes → creates a triangle; select 4 nodes → creates a quad.                                                      |
| **Extrude**       |   `E`    | Select one or more nodes and press `E` (or click **Extrude** on the Left Tool Shelf) to extrude new nodes with connecting beams and cross-bracing.          |

Press `Esc` (or right-click) to cancel an active creation tool.

---

## 3. Modifying & Cleaning Up Geometry

- **Subdivide Beam**: Select a single beam and click **Subdivide** in the Left Tool Shelf or **Inspector** (configure the number of cuts and optional node name). _Note: Subdivide does not have a keyboard shortcut._
- **Batch Rename (`R`)**: Press `R`, enter a naming pattern (for example `#fl`, `node_#_r`, `cab##`) in the Inspector, and click nodes sequentially in 3D to rename them with cascading reference updates.
- **Delete (`Delete`)**: Deletes selected node(s), beam, triangle, or quad from the `.jbeam` AST.

> [!WARNING]
> **Cascading Node Deletion:** Deleting a node also removes any beams, triangles, and quads attached to that node. Keep backups of your vehicle files and use `Ctrl+Z` if you delete an element by mistake.

---

## Related Guides

- [3D Modeling & Selection Tools](3D-Modeling-and-Selection-Tools) — `X-Mirror`, `Alt+F` Topology Focus, Blueprints, OBJ Converter
- [Collision Geometry & Normals](Collision-Geometry-and-Normals) — Triangle winding order, Face Orientation, and removing unwanted collision geometry
