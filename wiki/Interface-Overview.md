# Interface Overview

This guide introduces the **JBeam.editor** window layout, menus, workspace switcher, and multi-monitor options.

---

## 1. Top Titlebar & Menu Bar

The top bar contains six menus:

- **File**: New JBeam File (`Ctrl+N`), New Vehicle Project (`Ctrl+Shift+N`), Open File (`Ctrl+O`), Open Folder (`Ctrl+Shift+O`), Close Folder, Load Visual Mesh `.dae` (`Ctrl+M`), Unload Visual Mesh, Save (`Ctrl+S`), Save As (`Ctrl+Shift+S`), Exit.
- **Edit**: Undo (`Ctrl+Z`), Redo (`Ctrl+Y` / `Ctrl+Shift+Z`), Cut, Copy, Paste, Select All.
- **Selection**: Selection helpers for active elements.
- **View**: Switch workspaces, toggle sidebars/bottom panel, and change 3D viewport source modes.
- **Tools**: **Blueprints**, **OBJ Converter**, **0.40 System Placers**, and **Parts Library...**.
- **Help**: **JBeam.editor Documentation** (in-app manual), **BeamNG Modding Wiki**, **Feedback & Diagnostics Center...**, **Terms of Use...**, and **Privacy Policy...**.

---

## 2. Workspace Switcher

On the right side of the top bar, switch between the four main workspaces (plus **Parts Library** via `Tools → Parts Library...` or `Ctrl+Alt+5`):

| Workspace         |        Shortcut        | Primary Purpose                                                        | Guide                                              |
| :---------------- | :--------------------: | :--------------------------------------------------------------------- | :------------------------------------------------- |
| **JBeam**         |      `Ctrl+Alt+1`      | `.jbeam` code + 3D physics skeleton modeling                           | [Workspace-JBeam](Workspace-JBeam)                 |
| **Assembly**      |      `Ctrl+Alt+2`      | `.pc` vehicle configurator, `slots`/`slots2`, `$variables`, paints     | [Workspace-Assembly](Workspace-Assembly)           |
| **Mechanical**    |      `Ctrl+Alt+3`      | Powertrain graph, interactive dyno, gearing, suspension kinematics     | [Workspace-Mechanical](Workspace-Mechanical)       |
| **Systems**       |      `Ctrl+Alt+4`      | `triggers`, lights, `glowMap`, `props`, `camerasInternal`, `openables` | [Workspace-Systems](Workspace-Systems)             |
| **Parts Library** | `Ctrl+Alt+5` / `Tools` | Browse & tailor donor parts from BeamNG vehicles                       | [Workspace-Parts-Library](Workspace-Parts-Library) |

> [!NOTE]
> The `+` menu next to the workspace switcher also lists **Upcoming Registry Slots** (`Gauges & UI`, `Materials`) marked `Soon` — these are planned placeholders and are not yet implemented.

---

## 3. Main Window Regions (JBeam Workspace)

1. **Primary Sidebar (Left, `Ctrl+B`)**:
   - **Files**: Project file explorer (`ProjectExplorer`) for browsing, filtering, creating, and opening `.jbeam`, `.dae`, `.pc`, and `.json` files.
   - **Meshes**: Collada `.dae` Submesh Explorer (`DaeMeshPanel`) for spawning meshes and scaffolding JBeam.
2. **Center Split Area**:
   - **Monaco Code Editor** (left) and **3D WebGL Viewport** (right), switchable between **Code**, **Split**, and **3D** layouts (`Ctrl+\` cycles layout).
   - **Detach Viewport**: Pops the 3D viewport out into an independent secondary window for multi-monitor setups with live bidirectional sync.
3. **Secondary Sidebar (Right, `Ctrl+J`)**:
   - **Inspector**: Detailed property editor for the selected node, beam, surface, wheel, torsionbar, slidenode, or mechanism.
   - **Structure**: Searchable hierarchy of the active part's `nodes`, `beams`, `triangles`, and `quads` with 3D hover isolation.
4. **Bottom Panel (`Ctrl+\``)**:
   - **Problems**: Real-time JBeam validator diagnostics (`Errors`, `Warnings`, `Notices`).
   - **BeamNG Game Log**: Parsed `beamng.log` viewer.
5. **Status Bar**: Displays active element counts, cursor/selection info, and **SimConnection** status.
