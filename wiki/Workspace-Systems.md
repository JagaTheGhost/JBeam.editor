# Systems Workspace

**Version:** `v0.6` | **Shortcut:** `Ctrl+Alt+4`

---

## 1. Purpose

The **Systems** workspace is dedicated to interactive vehicle systems: `triggers`/`triggers2`, `spotLights`/`pointLights`, `glowMap` materials, animated `props`, cockpit `camerasInternal`, `mirrors`, `refNodes`, and `openables` (doors, hoods, trunks).

![Systems workspace showing Triggers and Openables, 3D light cones, cockpit camera, and GlowMap electrics switchboard](assets/screenshots/systems-lighting-switchboard.jpg)

## 2. How to Access

Click **Systems** in the top workspace switcher or press `Ctrl+Alt+4`.

## 3. Interface Layout

- **Header Sub-Bar**: Element filter (`All`, `Triggers`, `Lights`, `Props`, `Cameras`), part scope (`Default Config`, `Systems Parts Only`, `All Workspace Parts`), and `.pc` configuration selector.
- **Left Systems Tree**: Lists discovered triggers, lights, glowMaps, props, cameras, mirrors, and openables per part.
- **Center Stage**: `SystemsViewport3D` with 3D Translate/Rotate gizmos and embedded Monaco **Systems Code Viewer**.
- **Right Pane**: Live **Light Switchboard**, **Openables Animator**, **Prop Simulator**, and **Inspector**.

## 4. Main Tools & Panels

- **Interactive Placement**: Place a **Trigger**, **Spotlight**, **Prop**, or **Camera**; JBeam.editor resolves the 3 nearest structural nodes (`idRef`, `idX`, `idY`) and inserts a lossless `.jbeam` row.
- **Local-Frame Gizmo Projection**: Dragging or rotating a trigger, light, prop, or camera projects world movement into the element's local `(idRef, idX, idY)` coordinate frame before updating `baseTranslation`, `baseRotation`, `origin`, or `pos`.
- **Virtual Light Switchboard**: Toggle Ignition, DRL, Low/High Beam, Fog, Brake, Reverse, Left/Right Turn Signals (500 ms blink timer), Hazard, Lightbar, and Interior lights to preview `glowMap` emissives and light cones.
- **Openables & Prop Simulators**: Animate doors/hoods/trunks and scrub Steering, RPM, Wheel Speed, Throttle, Brake, Turn Signal, and Sunvisor sliders.

## 5. Typical Workflows

1. Switch to **Systems** (`Ctrl+Alt+4`) and choose your `.pc` config or part scope.
2. Place a new trigger or light, or select an existing one in the tree/3D view.
3. Position it with the 3D gizmo, test it with the **Openables Animator** or **Light Switchboard**, and save (`Ctrl+S`).

## 6. Relevant Shortcuts

- `Ctrl+Alt+4` (Switch to Systems) · `Ctrl+Z` / `Ctrl+Y` (Multi-file Undo/Redo) · `Ctrl+S` (Save).

## 7. Prerequisites & Limitations

- Requires a vehicle folder with `.jbeam` parts (and `.dae` meshes for `glowMap` / openable mesh previews).

## 8. Related Guides

- [Collada DAE, PBR & Workflows](Collada-DAE-PBR-and-Workflows)
- [Workspace: Assembly](Workspace-Assembly)
