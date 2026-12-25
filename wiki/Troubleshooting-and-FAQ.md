# Troubleshooting & FAQ

This guide organizes common issues by symptom, likely cause, resolution, and when to submit a bug report.

---

## 1. Installation and Startup

- **Symptom:** Portable `.zip` auto-update fails with a permission error.
  - **Likely Cause:** Extracted into a protected folder (e.g., `Program Files`) without write permissions.
  - **Resolution:** Extract the portable `.zip` into a user-writable folder (or install from the Microsoft Store for Windows-managed updates).
  - **When to report:** Report if updates fail in a user-writable directory.

## 2. Vehicle and JBeam Loading

- **Symptom:** Opening a single `.jbeam` file does not show other parts, `.pc` configs, or `.dae` meshes.
  - **Likely Cause:** Individual file open does not index the surrounding vehicle folder.
  - **Resolution:** Use **File → Open Folder...** (`Ctrl+Shift+O`) and select the `vehicles/<vehicle_id>/` directory.
  - **When to report:** Report if `Open Folder...` fails to index valid `.jbeam` files in that folder.

## 3. Missing `common` Parts

- **Symptom:** Wheels, tires, or shared parts appear missing in **Assembly** (`Ctrl+Alt+2`).
  - **Likely Cause:** BeamNG.drive installation folder is not linked or `common` access was denied.
  - **Resolution:** Open **Settings (`Ctrl+,`) → General & BeamNG** (or click **Link BeamNG Common Parts** in Assembly) and select your `BeamNG.drive` folder.
  - **When to report:** Report if a valid `content/vehicles/common.zip` is selected but parts still fail to load.

## 4. DAE and Texture Problems

- **Symptom:** `.dae` meshes appear rotated or materials show no textures.
  - **Likely Cause:** Missing `materials.json` / `.dds` files in the workspace or unlinked BeamNG `common` folder.
  - **Resolution:** Ensure `materials.json` and `.dds` textures sit in your vehicle folder (or linked `common` archive). Switch between **Wireframe**, **Flat**, and **Shaded** in the **Meshes** panel.
  - **When to report:** Report with a sample `.dae` snippet if valid Collada geometry fails to parse.

## 5. 3D Viewport and WebGL Issues

- **Symptom:** Blank 3D viewport, sluggish orbit, or WebGL context loss.
  - **Likely Cause:** Outdated GPU drivers, too many simultaneous WebGL views, or high pixel-ratio settings.
  - **Resolution:** Lower **Render Quality Preset** or **Pixel Ratio Cap** in **Settings → 3D Viewport & Shapes**, and close unused secondary windows.
  - **When to report:** Report with GPU details via **Feedback & Diagnostics Center...** if WebGL crashes repeatedly on a clean project.

## 6. Validation and Diagnostics

- **Symptom:** Unexpected red errors in **Problems** (`Ctrl+\``) after editing.
  - **Likely Cause:** Dangling node reference after deleting a node, unclosed brace, or `pressureWheels` missing spindle nodes.
  - **Resolution:** Click the diagnostic row in **Problems** to jump to the exact line in Monaco, or press `Ctrl+Z` to undo.
  - **When to report:** Use the **JBeam Parser Bug** template if valid BeamNG `.jbeam` syntax triggers a false syntax error.

## 7. BeamNG Integration

- **Symptom:** `Ctrl+R` does not reload the vehicle in BeamNG.drive.
  - **Likely Cause:** BeamNG.drive is not running, **SimConnection** is disconnected, or settings do not match your local setup.
  - **Resolution:** Check the **SimConnection** status indicator in the status bar/toolbar and verify your mod is unpacked in `<BeamNG userfolder>/mods/unpacked/`.
  - **When to report:** Report if SimConnection connects but fails to reload an active unpacked vehicle.

## 8. Feedback and Diagnostics Reporting

![Feedback and Diagnostics Center dialog with New Report, Diagnostics Preview, and Local History tabs](assets/screenshots/feedback-diagnostics-center.jpg)

- **Symptom:** Application crash, freeze, or unhandled error.
  - **Resolution:** Open **Help → Feedback & Diagnostics Center...** (or click **Review & Report...** in the crash recovery banner). You can save reports locally or submit them to GitHub with optional redacted diagnostic logs (unchecked by default).

---

## Frequently Asked Questions

- **Does JBeam.editor overwrite my `.jbeam` comments?** No. Visual and inspector edits use lossless AST range patching (`astUpdater.js`) to preserve `//` and `/* ... */` comments and formatting.
- **Does JBeam.editor upload my mod files?** No. It is local-first; `.jbeam`, `.dae`, and `.zip` files are never uploaded by the Feedback Center.
