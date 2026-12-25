# Parts Library Workspace

**Version:** `v0.6` | **Access:** `Tools → Parts Library...` (standalone window) or `Ctrl+Alt+5` (inline workspace)

---

## 1. Purpose

The **Parts Library** lets you browse donor vehicles, `.pc` configurations, and individual parts from your BeamNG.drive installation, preview them in 3D against your active vehicle, and tailor/import parts (with materials, textures, and consolidated `.dae` submeshes) into your current mod.

![Parts Library window showing Donor Vehicles catalog and category/body style filters](assets/screenshots/parts-library-donor-vehicles.jpg)

![Parts Library window showing donor slot tree, 3D engine preview, and Import Subtree controls](assets/screenshots/parts-library-subtree-inspector.jpg)

## 2. How to Access

- **Standalone Window (`PartsLibraryWindow`)**: Open **Tools → Parts Library...** from the top menu bar. Launches a dedicated frameless window that loads your active workspace vehicle as an optional 3D reference overlay.
- **Inline Workspace (`Ctrl+Alt+5`)**: Switches the main Studio window to the inline `PartsLibraryWorkspace` (unlisted in the top workspace bar). In inline mode, importing a file can automatically refresh the workspace explorer and open the imported `.jbeam` file in the editor.

## 3. Interface Layout

- **Left Pane**: BeamNG folder selector / rescan button, browse mode (`Vehicles` | `Parts`), category & subtype filters (`Engine & Intake`, `Drivetrain`, `Suspension & Steering`, `Wheels & Tires`, `Body & Aero`, `Frame & Chassis`, `Interior`, `Other`), multi-select filters, and saved filter presets.
- **Center Area**: Paginated donor vehicle/part grid (using cached preview thumbnails) and `DonorSlotTree` for exploring a donor vehicle's slot hierarchy.
- **Right Pane**: Live 3D Inspector (`PartsLibraryInspector3D`) with optional overlay of your active vehicle, plus tailoring/import options.

## 4. Main Tools & Capabilities

- **Disk-Cached Catalog Indexing**: Scans `BeamNG.drive/content/vehicles/*.zip`, `common.zip`, and unpacked vehicle folders (`partsLibraryIndexer.cjs`), lazily indexing `.jbeam` parts per selected vehicle.
- **Single-Part & Subtree Tailoring**: Import a single part (`tailorPartJbeam`) or an entire slot subtree (`tailorSubtreeJbeam`) into your active mod folder.
- **Asset & Blender Export Helpers**:
  - Bundle donor `materials.json` and `.dds` textures into your mod.
  - Merge selected donor submeshes into a consolidated `.dae` file.
  - Generate a Blender sync Python script (`generateBlenderSyncScript`) for external mesh adjustments.

## 5. Typical Workflow

1. Open **Tools → Parts Library...** (or press `Ctrl+Alt+5`).
2. Confirm your `BeamNG.drive` installation path and let the catalog scan finish.
3. Filter by category/subtype or select a donor vehicle and browse its `DonorSlotTree`.
4. Preview the part in the 3D Inspector (optionally alongside your active vehicle reference).
5. Configure tailoring options (single part vs. subtree, materials/textures, `.dae` merge) and import into your active mod.

## 6. Relevant Shortcuts

- `Ctrl+Alt+5` — Switch to inline Parts Library workspace.

## 7. Prerequisites & Limitations

- **Electron Desktop Only**: Requires Electron IPC (`scanPartsLibraryCatalog`, `loadPartsLibraryPart`, etc.) and cannot scan `.zip` archives in browser-only Vite mode.
- **BeamNG.drive Path Required**: Requires access to a local `BeamNG.drive` installation (or unpacked donor vehicle folders).
- **Large Catalogs**: Initial indexing of all official BeamNG `.zip` archives may take a few seconds before disk caches are populated.

## 8. Related Guides

- [Workspace: Assembly](Workspace-Assembly)
- [BeamNG Integration & SimConnection](BeamNG-Integration-and-SimConnection)
- [Collada DAE, PBR & Workflows](Collada-DAE-PBR-and-Workflows)
