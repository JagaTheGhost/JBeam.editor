# Getting Started

This guide covers installing **JBeam.editor**, understanding BeamNG.drive's vehicle mod folder layout, and opening or creating your first vehicle project.

---

## 1. Installation

### Option A: Microsoft Store (Windows — Recommended)

Install **JBeam.editor** from the [Microsoft Store](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct). Updates are managed automatically by Windows.

### Option B: Portable Release (Windows `.zip`)

1. Download the latest portable `.zip` from [GitHub Releases](https://github.com/JagaTheGhost/JBeam.editor/releases).
2. Extract the archive to a writable folder (avoid protected system folders if you want automatic in-place updates without UAC prompts).
3. Launch `JBeam.editor.exe`. Portable builds include an in-app updater that checks GitHub Releases.

### Option C: Run From Source (Developers)

Requires **Node.js** (v18+ recommended) and **Git**:

```bash
git clone https://github.com/JagaTheGhost/JBeam.editor.git
cd JBeam.editor/jbeam-studio
npm install
npm start
```

---

## 2. BeamNG.drive Vehicle Mod Folder Layout

In BeamNG.drive, a vehicle mod lives inside `vehicles/<vehicle_id>/` (for example, in `<BeamNG userfolder>/mods/unpacked/<mod_name>/vehicles/<vehicle_id>/`):

```text
vehicles/my_car/
├── info.json                 # Vehicle metadata (Name, Brand, Type, Country, Year)
├── my_car.jbeam              # Root part ("slotType": "main") & top-level slots
├── my_car_frame.jbeam        # Chassis / unibody nodes, beams, triangles
├── my_car_suspension_F.jbeam # Front suspension, torsionbars, rails, hydros
├── my_car_engine.jbeam       # Powertrain, torque curve, gearbox, differentials
├── my_car_doors.jbeam        # Doors, triggers, openables, flexbodies
├── my_car.dae                # Collada 3D visual meshes
├── materials.json            # PBR material definitions & texture references
├── *.dds                     # Compressed PBR textures
└── sport.pc                  # Saved vehicle configuration (.pc JSON)
```

> [!TIP]
> Work directly inside an **unpacked** mod folder so you can edit in JBeam.editor, save (`Ctrl+S`), and reload the vehicle in BeamNG.drive without re-zipping.

---

## 3. Opening a Mod or Creating a New Vehicle

- **Open Vehicle Folder** (`File → Open Folder...` or `Ctrl+Shift+O`): Select your `vehicles/<vehicle_id>/` folder. JBeam.editor indexes all `.jbeam` parts, `.pc` configurations, `.dae` 3D meshes, and `info.json`.
- **Open Individual File** (`File → Open File...` or `Ctrl+O`): Open any standalone `.jbeam` file.
- **New Vehicle Project** (`File → New Vehicle Project...` or `Ctrl+Shift+N`): Opens the **New Vehicle Wizard** to scaffold a starter vehicle mod (`info.json`, root `main` part, chassis, suspension, engine, and wheel templates).

---

## 4. Linking Official BeamNG `common` Parts (Optional)

Many mods reference shared BeamNG wheels, tires, brakes, or seats from `BeamNG.drive/content/vehicles/common.zip`.

1. Open **Settings** (`Ctrl+,`) → **General & BeamNG** (or click **Link BeamNG Common Parts** in the **Assembly** workspace).
2. Point to your `BeamNG.drive` installation folder.
3. JBeam.editor indexes the `common` catalog and loads only the specific `common` parts and `.dae` meshes used by your active configuration on demand.

---

## Next Steps

- [Interface Overview](Interface-Overview) — Learn the layout, menus, and workspace switcher
- [First JBeam Workflow](First-JBeam-Workflow) — Complete your first edit-and-test cycle
