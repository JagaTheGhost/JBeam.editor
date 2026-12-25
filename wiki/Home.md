# Welcome to the JBeam.editor Wiki

[![Get it from Microsoft](https://get.microsoft.com/images/en-us%20dark.svg)](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct)
[![GitHub Release](https://img.shields.io/github/v/release/JagaTheGhost/JBeam.editor?color=orange&label=Portable%20Release)](https://github.com/JagaTheGhost/JBeam.editor/releases)

**JBeam.editor** (`v0.6`) is a local-first desktop IDE for **BeamNG.drive** vehicle modders and physics tuners. It pairs a VS Code–powered **Monaco `.jbeam` source editor** with an interactive **3D WebGL physics viewport**, **lossless AST editing**, vehicle assembly tools, powertrain/suspension tuning, and live BeamNG integration.

> [!IMPORTANT]
> **Not a 3D Mesh Modeler:** JBeam.editor is **not** a Blender replacement. Use Blender/Maya to create visual `.dae` meshes, and use JBeam.editor to build and tune `.jbeam` physics skeletons, `slots`/`slots2`, powertrains, systems, and `flexbodies` bindings.

---

## Documentation Map (9 Sections)

### 1. Getting Started

- **[Getting Started](Getting-Started)** — Installation (`v0.6` Store/Portable & source), BeamNG mod layout, New Vehicle Wizard, `common` parts
- **[Interface Overview](Interface-Overview)** — Top menus, workspace switcher, sidebars (`Ctrl+B` / `Ctrl+J`), bottom panel (`Ctrl+\``), Detached Viewport
- **[First JBeam Workflow](First-JBeam-Workflow)** — Step-by-step beginner tutorial from opening a mod to testing in BeamNG.drive

### 2. Editor Fundamentals

- **[JBeam Language & Physics Guide](JBeam-Language-and-Physics-Guide)** — SJSON, `TableSchema`, `nodeWeight`, `beamSpring`, `beamType`, `$variables`, Lua math
- **[File Explorer & Code Editor](File-Explorer-and-Code-Editor)** — `Files` panel, Monaco grammar, hover docs, `F2` cascading rename, multi-file Undo/Redo
- **[Working with Nodes, Beams & Triangles](Working-with-Nodes-Beams-Triangles)** — Adding, connecting (`F`), extruding (`E`), subdividing, batch-renaming (`R`), deleting
- **[Inspector, Structure Tree & Diagnostics](Inspector-Structure-and-Diagnostics)** — Element Inspector, Structure Tree hover isolation, Problems panel, Game Log

### 3. 3D Viewport

- **[3D Viewport & View Modes](3D-Viewport-and-View-Modes)** — Navigation, orientation gizmo, `Part` / `Multi-Part` / `Assembly` modes, `View Modes` HUD, Part Isolation
- **[3D Modeling & Selection Tools](3D-Modeling-and-Selection-Tools)** — Left Tool Shelf, centroid gizmos, `X-Mirror`, PCA symmetry, `Alt+F` Focus, Blueprints, OBJ Converter
- **[Collision Geometry & Normals](Collision-Geometry-and-Normals)** — Practical tutorial on `triangles`/`quads`, Face Orientation, Flip Normal, and removing unwanted collision geometry
- **[Collada DAE, PBR & Workflows](Collada-DAE-PBR-and-Workflows)** — `.dae` `Y_UP`/`Z_UP`, `Meshes` explorer, `flexbodies`, DAE vertex snapping (`G`), `materials.json` PBR & `.dds`

### 4. Mechanical Systems

- **[Physics Diagnostics & Wheels](Physics-Diagnostics-and-Wheels)** — `pressureWheels`, `Ghost Wheels`, `torsionbars`, `rails`/`slidenodes`, CoG, Aero/CoP, `refNodes`, `camerasInternal`

### 5. Workspaces

- **[JBeam Workspace](Workspace-JBeam)** (`Ctrl+Alt+1`) — Code + 3D structural modeling
- **[Assembly Workspace](Workspace-Assembly)** (`Ctrl+Alt+2`) — `.pc` configs, `slots`/`slots2`, `$variables`, paints, diffing
- **[Mechanical Workspace](Workspace-Mechanical)** (`Ctrl+Alt+3`) — Powertrain graph, interactive dyno, gearing, suspension kinematics
- **[Systems Workspace](Workspace-Systems)** (`Ctrl+Alt+4`) — `triggers`, lights, `glowMap`, `props`, `camerasInternal`, `openables`
- **[Parts Library Workspace](Workspace-Parts-Library)** (`Tools → Parts Library...` / `Ctrl+Alt+5`) — Donor vehicle browser & part tailoring

### 6. BeamNG Integration

- **[BeamNG Integration & SimConnection](BeamNG-Integration-and-SimConnection)** — BeamNG paths, Gridmap testing, `SimConnection` (`Ctrl+R`), `jbeamStudioBridge` Lua extension

### 7. Customization

- **[Settings, Themes & Layout](Settings-Themes-and-Layout)** — All 7 Settings categories, viewport themes, panel persistence
- **[Keyboard Shortcuts](Keyboard-Shortcuts)** — Complete verified shortcut reference

### 8. Troubleshooting

- **[Troubleshooting & FAQ](Troubleshooting-and-FAQ)** — Symptom-based solutions and Feedback & Diagnostics Center reporting

### 9. Community & Contribution

- **[Community & Contribution](Community-and-Contribution)** — Issue reporting, Discord/Reddit, development setup, and contribution rules

---

## BeamNG.drive Coordinate System

JBeam.editor aligns its 3D grid, orientation gizmo, and Collada `.dae` importer to BeamNG.drive's right-handed vehicle coordinate system:

- **X-Axis**: Lateral (`+X` = Vehicle Left / Driver side, `-X` = Vehicle Right / Passenger side)
- **Y-Axis**: Longitudinal (`-Y` = Front, `+Y` = Rear)
- **Z-Axis**: Vertical (`+Z` = Up, `-Z` = Down)
- **Units**: Meters (`m`), Kilograms (`kg`), Newtons (`N`), Newtons per meter (`N/m`).
