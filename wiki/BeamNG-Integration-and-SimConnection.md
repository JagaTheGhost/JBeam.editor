# BeamNG Integration & SimConnection

This guide explains how to connect **JBeam.editor** to your **BeamNG.drive** installation, test vehicles on **Gridmap**, use **SimConnection**, and inspect `beamng.log`.

---

## 1. Configuring Your BeamNG.drive Path & `common` Parts

1. Open **Settings** (`Ctrl+,`) → **General & BeamNG** (or click **Link BeamNG Common Parts** in the **Assembly** workspace).
2. Select your `BeamNG.drive` installation folder (or use auto-detection).
3. **What this unlocks:**
   - On-demand loading of official `vehicles/common` wheels, tires, brakes, and seats in **Assembly** (`Ctrl+Alt+2`).
   - Donor vehicle and part browsing in **Parts Library**.

---

## 2. Gridmap Testing Workflow

A fast iteration loop between JBeam.editor and BeamNG.drive:

1. Keep your mod inside `<BeamNG userfolder>/mods/unpacked/<mod_name>/vehicles/<vehicle_id>/`.
2. Open that folder in JBeam.editor (`Ctrl+Shift+O`).
3. Launch **BeamNG.drive**, load **Gridmap v2**, and spawn your vehicle.
4. Edit nodes, beams, dyno curves, or slots in JBeam.editor, check **Problems** (`Ctrl+\``), and save (`Ctrl+S`).
5. Reload the vehicle in-game (`Ctrl+R` in BeamNG.drive, or `Ctrl+R` in JBeam.editor when **SimConnection** is connected) to test physics changes immediately.

---

## 3. Live Simulation Connection (`SimConnection`)

Click the **SimConnection** toggle in the top toolbar or bottom status bar to connect to a running BeamNG.drive session:

- **Instant Vehicle Reload (`Ctrl+R`)**: Triggers an in-game vehicle reload after saving `.jbeam` edits.
- **Node Selection Sync**: Selecting nodes in JBeam.editor sends node selection highlights to the simulator.
- **Configuration**: **Settings → SimConnection** provides host, port, auto-reload-on-save, and poll interval preferences. _(Note: Ensure your in-game bridge and Settings configuration match if you customize connection settings.)_

---

## 4. Companion GE Lua Extension

`jbeam-studio/beamng-extension/` includes an optional Game Engine Lua extension (**`jbeamStudioBridge`**) that enables `jbeam/loader`'s built-in editor cache (`setEditorCacheEnabled(true)`).

### Setup

1. Copy `jbeam-studio/beamng-extension/lua/` into `<BeamNG userfolder>/mods/unpacked/jbeam_studio_bridge/`.
2. In BeamNG's GE Lua console, run:
   ```lua
   extensions.load('jbeamStudioBridge')
   -- Reload your active vehicle (Ctrl+R), then dump a snapshot:
   jbeamStudioBridge.dumpSnapshot()
   ```
3. This writes `<userfolder>/temp/jbeam_studio_snapshot.json` with compiled bundle counts, live `prop.editorTransform` values, `.interaction.json` catalogs, and powertrain topology.

---

## 5. BeamNG Game Log Viewer

Open the bottom panel (`Ctrl+\``) and switch to **BeamNG Game Log** to inspect parsed `beamng.log` entries alongside your JBeam diagnostics.
