# JBeam Workspace

**Version:** `v0.6` | **Shortcut:** `Ctrl+Alt+1`

---

## 1. Purpose

The **JBeam** workspace is the primary modeling and source-editing studio for `.jbeam` files. It pairs a Monaco SJSON code editor with a real-time 3D Three.js viewport and lossless AST synchronization.

![JBeam workspace showing Multi-Part 3D viewport, Files explorer, Left Tool Shelf, and Structure tree](assets/screenshots/jbeam-workspace-3d-multi-part.jpg)

## 2. How to Access

- Default workspace on startup.
- Click **JBeam** in the top workspace switcher or press `Ctrl+Alt+1`.

## 3. Interface Layout

- **Left Sidebar (`Ctrl+B`)**: **Files** (`ProjectExplorer`) and **Meshes** (`DaeMeshPanel`).
- **Center Area**: **Monaco Code Editor** and **3D Viewport** (switchable between `Code`, `Split`, and `3D` layouts via `Ctrl+\`, or pop out 3D with **Detach Viewport**).
- **Right Sidebar (`Ctrl+J`)**: **Inspector** (`ElementInspector`) and **Structure** (`StructureTree`).
- **Bottom Panel (`Ctrl+\``)**: **Problems** (`JBeam Diagnostics`and`BeamNG Game Log`).

## 4. Main Tools & Panels

- **Left Tool Shelf**: Select & Move (`W`/`V`), Box Select (`B`), `X-Mirror`, Add Node (`N`), Add Beam (`C`), Add Triangle (`T`), Add Quad (`Q`), Batch Renamer (`R`), Topology Focus (`Alt+F`, _Experimental_), Extrude (`E`), Quick Connect (`F`), Subdivide, and Delete (`Delete`).
- **Viewport Controls**: `Part` / `Multi-Part` / `Assembly` source modes, `View Modes` HUD (`Parts`, `Type`, `Crash`, `Heat`, `Variables`), `Physics` overlays, and `G` snapping.

## 5. Typical Workflows

1. Open a vehicle folder (`Ctrl+Shift+O`) and select a `.jbeam` file in **Files**.
2. Toggle **View Modes** or **Meshes** to align your skeleton with `.dae` submeshes.
3. Add, move, extrude, or connect nodes/beams/triangles in 3D, or edit SJSON directly in Monaco.
4. Check **Problems** (`Ctrl+\``), save (`Ctrl+S`), and reload in BeamNG.drive (`Ctrl+R`).

## 6. Relevant Shortcuts

- `Ctrl+Alt+1` (Switch to JBeam) · `Ctrl+S` (Save) · `Ctrl+Z` / `Ctrl+Y` (Undo/Redo) · `F2` (Cascading Rename) · `W`/`V`, `B`, `N`, `C`, `T`, `Q`, `R`, `E`, `F`, `G`, `Alt+F`, `.`/`Home`, `Delete`.

## 7. Prerequisites & Limitations

- Opening individual `.jbeam` files works without a folder, but `Assembly`, `Meshes`, and cross-part resolution require opening a vehicle folder.
- Clicking in the 3D viewport requires pointer interaction; screen-reader spatial narration for WebGL canvas picking is not available.

## 8. Related Guides

- [File Explorer & Code Editor](File-Explorer-and-Code-Editor)
- [Working with Nodes, Beams & Triangles](Working-with-Nodes-Beams-Triangles)
- [3D Viewport & View Modes](3D-Viewport-and-View-Modes)
