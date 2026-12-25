# Mechanical Workspace

**Version:** `v0.6` | **Shortcut:** `Ctrl+Alt+3`

---

## 1. Purpose

The **Mechanical** workspace is a powertrain, engine dyno, gearing, and suspension kinematics studio for tuning mechanical performance and inspecting drivetrain topology.

![Mechanical workspace showing Suspension & Kinematics, 3D X-Ray viewport, and JBeam code viewer](assets/screenshots/mechanical-suspension-kinematics.jpg)

## 2. How to Access

Click **Mechanical** in the top workspace switcher or press `Ctrl+Alt+3`.

## 3. Interface Layout

- **Header Sub-Bar**: Workbench tabs (**Powertrain & Dyno** | **Suspension & Balance** | **Config Compare**), telemetry summary (Peak Power, Torque, Boost PSI, HP/ton, Gearing), and Companion Dock switcher.
- **Left Rail (`MechanicalTree`)**: Hierarchy of parsed Powertrain Devices, Hydros, Suspension, Brakes, Mounts, and `$Variables`.
- **Center Stage**: Interactive powertrain flow, dyno chart, sawtooth gearing chart, and editable Engine / Turbo / Supercharger / Nitrous / Differential cards; or Suspension kinematics & balance controls.
- **Right Companion Dock**: Switch between **Inspector**, **3D X-Ray**, **JBeam Code**, or **3D + Code** split.

## 4. Main Tools & Panels

- **Powertrain Flow & Device Authoring**: Add, rewire (`inputName`, `inputIndex`), or remove `combustionEngine`, `electricMotor`, `frictionClutch`, `torqueConverter`, `manualGearbox`, `automaticGearbox`, `dctGearbox`, `cvtGearbox`, `differential`, `shaft`, and `splitShaft`.
- **Interactive Dyno (`PowertrainDynoInteractive`)**: Drag `[RPM, Nm]` torque points directly on the chart or scale torque/boost layers; edits write losslessly back to `"torque"` tables in `.jbeam`.
- **Ratio & Sawtooth Tuner**: Visualize gear ratios, `finalDrive`, and tire radius as speed vs. RPM across gears.
- **Suspension Kinematics & 2-Node Pick**: Scrub steering and suspension compression sliders in 3D, or click **Pick Nodes in 3D** to insert `hydros`, `|BOUNDED` shocks, or engine/subframe mounts between two nodes.

## 5. Typical Workflows

1. Switch to **Mechanical** (`Ctrl+Alt+3`).
2. Select an engine or gearbox in the **Mechanical Tree** to inspect its curve and ratios.
3. Drag points on the interactive dyno chart or edit `maxRPM` / `wastegateStart` / `gears` in the section cards.
4. Switch to **Suspension & Balance** to scrub steering/travel or place a new hydro/shock between two 3D nodes.

## 6. Relevant Shortcuts

- `Ctrl+Alt+3` (Switch to Mechanical) · `Ctrl+Z` / `Ctrl+Y` (Multi-file Undo/Redo).

## 7. Prerequisites & Limitations

- Requires a vehicle folder with `.jbeam` powertrain/engine/suspension definitions.
- Multi-`.pc` **Config Compare** requires multiple `.pc` configurations in the vehicle folder.

## 8. Related Guides

- [Physics Diagnostics & Wheels](Physics-Diagnostics-and-Wheels)
- [Workspace: Assembly](Workspace-Assembly)
