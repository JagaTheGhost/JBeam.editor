# JBeam Studio Companion GE Lua Extension

Optional BeamNG.drive Game Engine Lua extension that enables `jbeam/loader`'s built-in editor cache (`setEditorCacheEnabled(true)`) to expose authoritative compiled vehicle data to JBeam Studio.

## What It Provides

- `jbeamStudioBridge.getCompiledBundle(vehId)` — compiled node/beam/tri/prop/trigger/mirror counts, active parts list, and live `prop.editorTransform` (`pos`, `rot`, `rotationRadians`) for pull-back into JBeam Studio.
- `jbeamStudioBridge.getInteractionCatalog(vehId)` — merged `inputActions`, `interactionGroups`, and `actionCategories` from `*.interaction.json`.
- `jbeamStudioBridge.getPowertrainSummary(vehId)` — compiled powertrain device topology.
- `jbeamStudioBridge.dumpSnapshot(vehId, outPath)` — writes all three to `<userfolder>/temp/jbeam_studio_snapshot.json`.

## Usage

Copy `lua/` into `<BeamNG userfolder>/mods/unpacked/jbeam_studio_bridge/`, then in the GE Lua console run:

```lua
extensions.load('jbeamStudioBridge')
-- Reload your active vehicle (Ctrl+R) so the editor cache captures its bundle, then:
jbeamStudioBridge.dumpSnapshot()
```
