# 3D Modeling & Selection Tools

JBeam.editor provides an interactive **Left Tool Shelf** inside the 3D viewport for direct structural authoring with lossless AST write-back.


---

## 1. Left Tool Shelf

| Tool | Shortcut | Description |
| :--- | :---: | :--- |
| **Select** | <kbd>V</kbd> | Click nodes, beams, triangles, quads, or wheels to inspect/edit them. Hold <kbd>Shift</kbd> to multi-select. |
| **Box Select** | <kbd>B</kbd> | Drag a marquee rectangle in 3D space to select multiple nodes at once. |
| **Add Node** | â€” | Click in the 3D viewport (snapping to grid or `.dae` mesh vertices) to insert a new node with a physics preset. |
| **Add Beam** | â€” | Click two existing nodes sequentially to create a beam (supports cross-part `optional: true` beams in Multi-Part mode). |
| **Add Triangle** | â€” | Click three nodes to create a `triangles` collision/aero face. |
| **Add Quad** | â€” | Click four nodes to create a `quads` face. |
| **Extrude** | <kbd>E</kbd> | Extrude selected node(s) with connecting beams and cross-bracing. |
| **Batch Rename** | â€” | Click nodes sequentially to rename them using a pattern (e.g. `#fl`, `node_#_r`, `cab##`) with cascading reference updates. |
| **Delete** | <kbd>Del</kbd> | Delete selected node(s), beam, triangle, or quad from the AST (with cascading cleanup of attached beams/surfaces). |

### Rapid Modeling Shortcuts
- **Quick Connect (<kbd>F</kbd>)**: Select 2 nodes â†’ creates a beam; select 3 nodes â†’ creates a triangle; select 4 nodes â†’ creates a quad.
- **Beam Subdivision (<kbd>W</kbd>)**: Splits a selected beam into two segments with a midpoint node.
- **Cancel (<kbd>Esc</kbd> or Right-Click)**: Clears pending creation vertices or returns to the Select tool.

---

## 2. Translation Gizmo & Multi-Node Cluster Manipulation

- **Single Node**: Select any node to display the XYZ translation gizmo. Dragging an axis updates `posX`, `posY`, `posZ` (including `"$=..."` expressions and assembly `nodeOffset`/`nodeRotate` inverse transforms) directly in source code without disturbing comments.
- **Multi-Node Cluster**: Hold <kbd>Shift</kbd> (or use **Box Select** <kbd>B</kbd>) to select multiple nodes. A unified centroid gizmo moves the entire cluster while preserving relative spacing.
- **Reset Gizmo**: Press <kbd>Alt + G</kbd> to reset temporary gizmo offsets.

---

## 3. Symmetry Engine (`X-Mirror` & PCA Symmetry Planes)

- **`X-Mirror` Toggle** (top viewport bar): When enabled, creating, moving, renaming, or flipping normals on a right/left node (`*r` / `*l`, `*R` / `*L`, `fr1r` â†” `fr1l`) automatically mirrors the operation to its bilateral partner.
- **PCA Symmetry Plane Detection**: Computes Principal Component Analysis across node coordinates to detect mirror planes and highlight asymmetric nodes.

---

## 4. Connected Topology Focus (Neighborhood X-Ray)

Press <kbd>Alt + F</kbd> with one or more nodes selected to isolate only the selected nodes, their directly connected beams, and immediate neighbor nodes. Unrelated geometry is dimmed and background labels are hidden for clutter-free inspection in dense chassis.

---

## 5. Face Orientation & Flip Normal (Crucial for BeamNG Collision)

In BeamNG.drive, **triangle/quad winding order determines which side is outward** for collision and aerodynamics:
- Outward-facing triangles prevent other vehicles/terrain from snagging inside your bodywork.
- Toggle **Face Orientation** in the **View** menu to color-code front (blue) vs. back (red) faces and display surface normal arrows.
- Click **Flip Normal** in the Inspector to reverse vertex winding in `triangles` / `quads` (with optional `X-Mirror` bilateral flipping).

---

## 6. Blueprint Overlays, OBJ Converter & 0.40 System Placers

- **Blueprint Overlays** (`Tools â†’ Blueprints`): Load Front, Side, Rear, and Top reference images onto 3D viewport planes and calibrate scale with **2-Point Wheelbase Calibration**.
- **Wavefront OBJ â†” JBeam Converter** (`Tools â†’ OBJ Converter`): Import `.obj` meshes as JBeam `nodes` + `beams` + `triangles` with vertex welding, or export JBeam to `.obj`.
- **0.40 System Placers** (`Tools â†’ System Placers`): Scaffold modern BeamNG 0.40 `triggers`, modular bulb slots, and occupant seats directly onto selected nodes.
