# Assembly Workspace

**Version:** `v0.6` | **Shortcut:** `Ctrl+Alt+2`

---

## 1. Purpose

The **Assembly** workspace is a full-vehicle configurator and slot architecture studio built around BeamNG.drive's `slots`, `slots2`, and `.pc` configuration files.

![Assembly workspace showing Slot Tree, 3D shaded vehicle showcase, and Tuning sliders](assets/screenshots/assembly-slot-tree-showcase.jpg)

## 2. How to Access

Click **Assembly** in the top workspace switcher or press `Ctrl+Alt+2`.

## 3. Interface Layout

- **Top Header**: `.pc` config tabs, config actions (**Open All Configs**, **Save**, **Save All**, **Duplicate**, **Revert**, **Prune Default Slots**), and live performance summary (peak HP, torque, mass, HP/ton).
- **Left Pane**: **Slot Tree & Part Browser** with search filtering and **Link BeamNG Common Parts**.
- **Center Stage**: Persistent 3D Viewport (defaulting to shaded showcase).
- **Right Studio Pane**: Three tabs — **Tuning** (`$variables` sliders), **Paints & Info** (title, license plate, metallic/roughness/clearcoat paints, raw `.pc` JSON), and **Compare** (side-by-side `.pc` diff).

## 4. Main Tools & Panels

- **Slot Tree**: Supports both classic `slots` and modern `slots2` (`allowTypes`, `denyTypes`, `coreSlot`, `nodeOffset`, `nodeRotate`).
- **Part Swapping & Visibility**: Swap any slot's part from the dropdown (including linked BeamNG `common` parts), toggle per-part visibility, solo a part, hover to highlight `flexbodies`, or jump to the slot declaration in `.jbeam`.
- **Compare Tab**: Diffs slot selections and `$variables` between two open `.pc` tabs with 1-click copy between configs.

## 5. Typical Workflows

1. Open your vehicle folder (`Ctrl+Shift+O`) and switch to **Assembly** (`Ctrl+Alt+2`).
2. Open one or more `.pc` configs from the header.
3. Swap parts in the **Slot Tree**, tune `$variables` in **Tuning**, or edit paints in **Paints & Info**.
4. Save the `.pc` file directly from the Assembly header.

## 6. Relevant Shortcuts

- `Ctrl+Alt+2` (Switch to Assembly) · `Ctrl+Z` / `Ctrl+Y` (Undo/Redo) · `Ctrl+S` (Save).

## 7. Prerequisites & Limitations

- Requires an open vehicle folder containing `.jbeam` parts (and optionally `.pc` files).
- Official BeamNG shared parts (wheels, tires, engines) require linking your `BeamNG.drive` installation folder.
- Editing a node in 3D while `nodeOffset`/`nodeRotate` is active applies the inverse transform automatically so local `.jbeam` coordinates remain accurate.

## 8. Related Guides

- [Getting Started](Getting-Started)
- [3D Viewport & View Modes](3D-Viewport-and-View-Modes)
- [Workspace: Mechanical](Workspace-Mechanical)
