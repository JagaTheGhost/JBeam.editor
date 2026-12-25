# Keyboard Shortcuts

All shortcuts listed below are verified against the current **JBeam.editor** source handlers.

---

## Global & File Operations

| Shortcut                        | Action                     |
| :------------------------------ | :------------------------- |
| `Ctrl + N`                      | New JBeam file             |
| `Ctrl + Shift + N`              | New Vehicle Project wizard |
| `Ctrl + O`                      | Open JBeam file            |
| `Ctrl + Shift + O`              | Open Vehicle folder        |
| `Ctrl + M`                      | Load Visual Mesh (`.dae`)  |
| `Ctrl + S`                      | Save active file           |
| `Ctrl + Shift + S`              | Save As...                 |
| `Ctrl + W`                      | Close active tab           |
| `Ctrl + ,`                      | Open Settings              |
| `Ctrl + Z`                      | Multi-file Undo            |
| `Ctrl + Y` / `Ctrl + Shift + Z` | Multi-file Redo            |

---

## Workspaces & Layout

| Shortcut         | Action                                               |
| :--------------- | :--------------------------------------------------- |
| `Ctrl + Alt + 1` | Switch to **JBeam** workspace                        |
| `Ctrl + Alt + 2` | Switch to **Assembly** workspace                     |
| `Ctrl + Alt + 3` | Switch to **Mechanical** workspace                   |
| `Ctrl + Alt + 4` | Switch to **Systems** workspace                      |
| `Ctrl + Alt + 5` | Switch to **Parts Library** workspace _(inline)_     |
| `Ctrl + B`       | Toggle Left Sidebar (`Files` / `Meshes`)             |
| `Ctrl + J`       | Toggle Right Sidebar (`Inspector` / `Structure`)     |
| `Ctrl + \``      | Toggle Bottom Panel (`Problems` / `BeamNG Game Log`) |
| `Ctrl + \`       | Cycle layout (`Split` / `Code` / `3D`)               |

---

## Monaco Code Editor

| Shortcut   | Action                                                    |
| :--------- | :-------------------------------------------------------- |
| `F2`       | Cascading Node Rename (with optional `X-Mirror` symmetry) |
| `Ctrl + F` | Find / Replace in active file                             |

---

## 3D Viewport & Modeling (`JBeam` Workspace)

| Shortcut        | Action                                                                    |
| :-------------- | :------------------------------------------------------------------------ |
| `W` or `V`      | **Select & Move** tool                                                    |
| `B`             | **Box / Marquee Select** tool (`Shift + Drag` also works in Select mode)  |
| `Shift + Click` | Multi-select nodes                                                        |
| `N`             | **Add Node** tool                                                         |
| `C`             | **Add Beam** tool                                                         |
| `T`             | **Add Triangle** tool                                                     |
| `Q`             | **Add Quad** tool                                                         |
| `R`             | **Batch Renamer** tool                                                    |
| `E`             | **Extrude** selected node(s)                                              |
| `F`             | **Quick Connect** selected nodes (2 → beam, 3 → triangle, 4 → quad)       |
| `G`             | Cycle Grid Snap step (if Grid Snap active) or toggle DAE Vertex Snap      |
| `Alt + F`       | _(Experimental)_ Toggle **Connected Topology Focus** (Neighborhood X-Ray) |
| `.` or `Home`   | Fit camera to active structure                                            |
| `Delete`        | Delete selected node(s), beam, triangle, or quad                          |
| `Esc`           | Cancel active creation tool / clear pending nodes                         |

---

## Simulation

| Shortcut   | Action                                                               |
| :--------- | :------------------------------------------------------------------- |
| `Ctrl + R` | Reload active vehicle in BeamNG.drive (when SimConnection is active) |
