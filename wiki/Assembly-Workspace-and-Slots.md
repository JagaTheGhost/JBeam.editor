# Assembly Workspace & Slots

Press <kbd>Ctrl+Alt+2</kbd> (or click **Assembly** in the top workspace bar) to open the **Assembly Workspace** â€” a full-vehicle configurator and slot architecture studio built around BeamNG.drive's `slots`, `slots2`, and `.pc` configuration files.


---

## 1. How BeamNG Vehicle Assembly Works

A BeamNG vehicle is a **tree of parts** connected through **slots**:
1. A root part (`"slotType": "main"`) declares slots such as frame, body, engine, front suspension, and wheels.
2. Each slot specifies which `slotType` parts are allowed, an optional `default` part, and optional spatial transforms (`nodeOffset`, `nodeRotate`).
3. A **`.pc` (Part Configuration)** file stores a saved preset of chosen parts (`"parts"`), tuning sliders (`"vars"`), paints (`"paints"`), and license plate text.

```mermaid
flowchart TD
  Root["Root Part (slotType: main)"] --> Frame["Slot: mycar_frame"]
  Root --> Body["Slot: mycar_body"]
  Frame --> Engine["Slot: mycar_engine"]
  Frame --> SuspF["Slot: mycar_suspension_F"]
  Engine --> Trans["Slot: mycar_transmission"]
  SuspF --> WheelF["Slot: wheel_F_5 (BeamNG common)"]
```

---

## 2. `slots` vs. `slots2`

JBeam supports both the classic `slots` table and the modern `slots2` table:

```jsonc
// Classic slots format
"slots": [
  ["type", "default", "description"],
  ["mycar_body", "mycar_body_sedan", "Body", {"coreSlot": true}],
  ["mycar_spoiler", "", "Rear Spoiler"]
]

// Modern slots2 format (supports allowTypes / denyTypes arrays & independent slot names)
"slots2": [
  ["name", "allowTypes", "denyTypes", "default", "description"],
  ["mycar_wheel_F", ["wheel_F_5"], ["wheel_F_5_heavy"], "wheel_03a_17x8_F", "Front Wheels", {"nodeOffset": {"x": 0.02, "y": 0, "z": 0}}]
]
```

### Key Slot Modifiers
- `coreSlot: true` â€” prevents the user from setting the slot to "Empty" in the parts selector.
- `nodeOffset: {x, y, z}` â€” shifts all nodes of the child part (and its children) by `[x, y, z]` meters (commonly used for front/rear wheel track width and wheelbase alignment, and supports `"$=..."` expressions).
- `nodeRotate: {x, y, z}` â€” rotates child part nodes around the origin.

> [!NOTE]
> When you edit a node in JBeam.editor while an assembly `nodeOffset` or `nodeRotate` is active, JBeam.editor automatically applies the **inverse transform** so the coordinates written back to the part's `.jbeam` file remain exact in local part space!

---

## 3. Using the Assembly Workspace

### Multi-Config Tabs (`.pc` Manager)
- Open one or more `.pc` files from the top **Assembly Header** (or click **Open All Configs** to load every `.pc` in the mod).
- **Duplicate**, **Revert**, **Save**, or **Save All** `.pc` files directly.
- **Prune Default Slots**: Strips slot entries from `.pc` that already match each slot's `default` part, keeping `.pc` files clean and compact.

### Left Pane: Slot Tree & Part Browser
- Browse the resolved slot hierarchy with live search filtering.
- Swap any slot's part from the dropdown (including parts from other folders and linked BeamNG `common` parts).
- **Visibility & Solo**: Toggle visibility per part or solo a single part in the 3D viewport.
- **Hover & Jump**: Hovering a part highlights its `flexbodies` in 3D; clicking **Open in Editor** or **Jump to Slot Declaration** opens the exact `.jbeam` file and line.

### Right Studio Pane (`Tuning` | `Paints & Info` | `Compare`)
- **Tuning**: Adjust all `$variables` exposed by the currently assembled parts and copy tuned variables to another config tab.
- **Paints & Info**: Edit config title, license plate, and base/metallic/roughness/clearcoat paints, or inspect raw `.pc` JSON.
- **Compare**: Side-by-side diff of slot selections and `$variables` between two `.pc` config tabs, with one-click copy between configs.

---

## 4. Linking Official BeamNG `common` Parts

If your mod uses shared BeamNG wheels, tires, engines, or seats (such as `vehicles/common/`), you can grant JBeam.editor read-only access to your `BeamNG.drive` installation folder:
1. Click **Link BeamNG Common Parts** in the Assembly left pane (or configure it in **Settings**).
2. JBeam.editor indexes the `common` catalog and **loads only the parts and `.dae` meshes actually used** by your active config on demandâ€”keeping memory usage low while giving you full 3D wheels, tires, and sub-parts.
