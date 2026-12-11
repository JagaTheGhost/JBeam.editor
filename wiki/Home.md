# Welcome to the JBeam.editor Wiki

[![Get it from Microsoft](https://get.microsoft.com/images/en-us%20dark.svg)](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct)
[![GitHub Release](https://img.shields.io/github/v/release/JagaTheGhost/JBeam.editor?color=orange&label=Portable%20Release)](https://github.com/JagaTheGhost/JBeam.editor/releases)

**JBeam.editor** is an all-in-one desktop studio for **BeamNG.drive** modders, vehicle creators, and physics tuners.  
Edit `.jbeam` code side-by-side with a live 3D WebGL viewport, configure full `.pc` vehicle assemblies, tune engine dyno curves and suspension kinematics, and wire lights, triggers, and openables — **without ever losing your comments or formatting**.

> [!TIP]
> **New to BeamNG modding?** Start with **[Getting Started](Getting-Started)** and the **[JBeam Language & Physics Guide](JBeam-Language-and-Physics-Guide)** — every guide teaches both **how BeamNG.drive works** and **how to build it visually in JBeam.editor**.

---

## Why Modders Use JBeam.editor

| Feature | What It Means For You |
| :--- | :--- |
| **Lossless AST Editing** | Dragging nodes, adding beams, or tuning torque curves patches *only* the exact tokens in your `.jbeam` — all `//` and `/* ... */` comments stay intact. |
| **4 Specialized Workspaces** | Switch seamlessly between **JBeam Modeling**, **Assembly**, **Mechanical**, and **Systems** studios. |
| **Live BeamNG Diagnostics** | Catch broken node refs, modifier leaks, instability risks, and `pressureWheels` issues before launching the game. |
| **Collada `.dae` & PBR** | Inspect `.dae` meshes with `materials.json` PBR & `.dds` textures, snap nodes to vertices, and scaffold JBeam straight from submeshes. |
| **Live SimConnection** | Connect to a running BeamNG.drive instance to highlight nodes and hot-reload vehicles (<kbd>Ctrl+R</kbd>). |

---

## Explore the Documentation

### 1. Fundamentals & BeamNG Modding
| Guide | What You Will Learn |
| :--- | :--- |
| **[Getting Started](Getting-Started)** | Microsoft Store & Portable install, BeamNG mod folder layout (`vehicles/<id>/`, `info.json`), New Vehicle Wizard, and linking BeamNG `common` parts |
| **[JBeam Language & Physics Guide](JBeam-Language-and-Physics-Guide)** | SJSON syntax, `TableSchema` modifier inheritance, `nodeWeight`, `beamSpring`/`beamDamp`/`beamDeform`/`beamStrength`, all `beamType`s, `$variables`, `$components`, and `"$=..."` Lua expressions |

### 2. The Four Workspaces
| Workspace | Shortcut | What It Covers |
| :--- | :---: | :--- |
| **[File Explorer & Code Editor](File-Explorer-and-Code-Editor)** | <kbd>Ctrl+Alt+1</kbd> | Project tree, file badges, `Pin` mode, Monaco SJSON editor, hover docs, `F2` cascading rename, and multi-file undo/redo |
| **[3D Viewport & View Modes](3D-Viewport-and-View-Modes)** | <kbd>Ctrl+Alt+1</kbd> | `Part` / `Multi-Part` / `Assembly` modes, `View Modes` HUD (`Parts`, `Type`, `Crash`, `Heat`, `Variables`), and Detached Viewport |
| **[3D Modeling & Selection Tools](3D-Modeling-and-Selection-Tools)** | <kbd>Ctrl+Alt+1</kbd> | Left Tool Shelf (`Add Node`, `Add Beam`, `Add Tri`, `Add Quad`, `Extrude`, `Batch Rename`), cluster gizmos, `X-Mirror`, `Alt+F` Focus, Blueprints, OBJ Converter |
| **[Assembly Workspace & Slots](Assembly-Workspace-and-Slots)** | <kbd>Ctrl+Alt+2</kbd> | `slots` vs. `slots2`, `coreSlot`, `allowTypes`/`denyTypes`, `nodeOffset`/`nodeRotate`, `.pc` config authoring, multi-config diffing, paints, and BeamNG `common` parts |
| **[Mechanical Workspace & Powertrain](Mechanical-Workspace-and-Powertrain)** | <kbd>Ctrl+Alt+3</kbd> | Powertrain device graph, interactive torque/HP dyno, gearbox ratios & sawtooth diagram, suspension kinematics solver, hydros & mounts |
| **[Systems, Lighting & Openables](Systems-Lighting-and-Openables)** | <kbd>Ctrl+Alt+4</kbd> | Interactive `triggers`/`triggers2`, `spotLights`/`pointLights`, `glowMap`, animated `props`, cockpit `camerasInternal`, `refNodes`, and door/hood openables |

### 3. Physics, 3D Meshes & Diagnostics
| Guide | What You Will Learn |
| :--- | :--- |
| **[Physics Diagnostics & Wheels](Physics-Diagnostics-and-Wheels)** | `pressureWheels` & `hubWheels`, `Ghost Wheels`, `torsionbars`, `rails`/`slidenodes`, Center of Gravity (CoG), Aerodynamics & CoP |
| **[Collada DAE, PBR & Workflows](Collada-DAE-PBR-and-Workflows)** | `.dae` `Y_UP`/`Z_UP` conversion, `flexbodies` group binding, `materials.json` PBR & `.dds` textures, DAE/OBJ scaffolding, and live SimConnection testing |
| **[Inspector, Structure & Diagnostics](Inspector-Structure-and-Diagnostics)** | Element Inspector, Structure Tree hover isolation, Problems severity filters, and BeamNG Game Log viewer |
| **[Keyboard Shortcuts](Keyboard-Shortcuts)** | Complete cheat sheet for editor, viewport, selection, workspace, and simulation shortcuts |

---

## How JBeam.editor Works Under the Hood

```mermaid
flowchart LR
  A["Your .jbeam / .pc / .dae Files"] --> B["Lossless SJSON AST"]
  B --> C["Monaco Code Editor"]
  B --> D["3D Viewport & Workspaces"]
  C -- "Live Re-parse" --> D
  D -- "Targeted Range Patch (Comments Preserved)" --> B
```

### BeamNG.drive Right-Handed Coordinate System
JBeam.editor aligns its 3D grid, orientation gizmo, and Collada `.dae` importer to BeamNG.drive's official vehicle axes:
- **X-Axis**: Lateral (`+X` = Vehicle Left / Driver's side, `-X` = Vehicle Right / Passenger's side)
- **Y-Axis**: Longitudinal (`-Y` = Front, `+Y` = Rear)
- **Z-Axis**: Vertical (`+Z` = Up, `-Z` = Down)
- **Units**: Meters (`m`), Kilograms (`kg`), Newtons (`N`), Newtons per meter (`N/m`).
