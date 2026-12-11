# Getting Started

This guide covers installing **JBeam.editor**, understanding BeamNG.drive's vehicle mod folder layout, opening an existing mod, or scaffolding a brand-new vehicle project.

---

## 1. Installation & Launch

### Option A: Microsoft Store (Windows â€” Recommended)
Install **JBeam.editor** directly from the [Microsoft Store](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct) for automatic Windows-managed updates.

### Option B: Portable Release (Windows ZIP)
Download the latest portable ZIP archive from [GitHub Releases](https://github.com/JagaTheGhost/JBeam.editor/releases), extract it to a folder of your choice, and launch `JBeam.editor.exe`. Subsequent updates are handled directly via the built-in self-updater.

### Option C: Development Mode
```bash
git clone https://github.com/JagaTheGhost/JBeam.editor.git
cd JBeam.editor/jbeam-studio
npm install
npm start
```

---

## 2. BeamNG.drive Vehicle Mod Folder Structure

In BeamNG.drive, a vehicle mod lives inside `vehicles/<vehicle_id>/` (either in your BeamNG userfolder `mods/unpacked/<mod_name>/vehicles/<vehicle_id>/` or inside a `.zip` mod). A complete vehicle folder typically contains:

```text
vehicles/my_car/
â”œâ”€â”€ info.json                 # Vehicle metadata (Name, Brand, Type, Country, Year)
â”œâ”€â”€ my_car.jbeam              # Root part ("slotType": "main") & top-level slots
â”œâ”€â”€ my_car_frame.jbeam        # Chassis / unibody nodes, beams, triangles
â”œâ”€â”€ my_car_suspension_F.jbeam # Front suspension, torsionbars, rails, hydros
â”œâ”€â”€ my_car_engine.jbeam       # Powertrain, torque curve, gearbox, differentials
â”œâ”€â”€ my_car_doors.jbeam        # Doors, triggers, openables, flexbodies
â”œâ”€â”€ my_car.dae                # Collada 3D visual meshes
â”œâ”€â”€ materials.json            # PBR material definitions (v1.5) & texture references
â”œâ”€â”€ *.dds                     # Compressed PBR textures (baseColor, normal, metallic, roughness)
â””â”€â”€ sport.pc                  # Saved vehicle configuration (.pc JSON)
```

> [!TIP]
> You can open your **unpacked mod folder** directly in JBeam.editor and test changes live in BeamNG.drive using **SimConnection** (<kbd>Ctrl+R</kbd> to hot-reload without restarting the game).

---

## 3. Opening a Mod or Creating a New Vehicle

- **Open Workspace Folder** (`File â†’ Open Folder...`): Select your `vehicles/<vehicle_id>/` folder. JBeam.editor automatically indexes all `.jbeam` parts, `.pc` configurations, `.dae` 3D meshes, and `info.json`.
- **Open Individual File** (`File â†’ Open File...`): Open any standalone `.jbeam` file directly.
- **New Vehicle Mod Project** (`File â†’ New Vehicle...` or the **New Vehicle** button in the Files panel): Opens the **New Vehicle Wizard** to scaffold a complete, validated starter vehicle mod with `info.json`, `main` root, chassis, suspension, engine, and wheel templates.



---

## 4. Linking Official BeamNG `common` Parts (Optional)

Many mods reference shared BeamNG wheels, tires, brakes, or seats from `BeamNG.drive/content/vehicles/common.zip`.
- Open **Settings** (or click **Link BeamNG Common Parts** in the **Assembly** workspace) and point to your `BeamNG.drive` install folder.
- JBeam.editor indexes the `common` catalog and loads only the specific `common` parts and `.dae` meshes used by your active configuration on demand.

---

## 5. Workspaces & Layout

JBeam.editor includes **four dedicated workspaces** switchable from the top bar or via shortcuts:

| Workspace | Shortcut | Focus |
| :--- | :---: | :--- |
| **[JBeam](3D-Viewport-and-View-Modes)** | <kbd>Ctrl + Alt + 1</kbd> | Spatial node, beam, and surface modeling alongside live AST JBeam code |
| **[Assembly](Assembly-Workspace-and-Slots)** | <kbd>Ctrl + Alt + 2</kbd> | Full-vehicle `.pc` Configurator, Slot Tree, 3D Shaded Showcase, Tuning, Paints & Diff |
| **[Mechanical](Mechanical-Workspace-and-Powertrain)** | <kbd>Ctrl + Alt + 3</kbd> | Powertrain Topology, Interactive Torque/HP Dyno, Gearing, Suspension Kinematics & 3D X-Ray |
| **[Systems](Systems-Lighting-and-Openables)** | <kbd>Ctrl + Alt + 4</kbd> | Triggers, Light Cones, GlowMaps, Props, Cockpit Cameras & Openables Studio |

Inside the **JBeam** workspace, the UI is organized into five dockable regions:
1. **Top Menu & Toolbar**: File, Edit, Selection, View, Tools, Help, workspace switcher, and layout toggles (`Code` / `Split` / `3D`, `Detach Viewport`).
2. **Primary Sidebar (Left)** (<kbd>Ctrl+B</kbd>): **Files** (Project Explorer) and **Meshes** (`.dae` Submesh Explorer & JBeam generator).
3. **Center Split Area**: **Monaco JBeam Editor** and **3D WebGL Viewport** separated by a draggable splitter.
4. **Secondary Sidebar (Right)** (<kbd>Ctrl+J</kbd>): **Inspector** and **Structure** tree.
5. **Bottom Panel & Status Bar**: **Problems** (`JBeam Diagnostics` + `BeamNG Game Log`), element counts, cursor position, and **SimConnection** status.
