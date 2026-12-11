# Systems, Lighting & Openables

Press <kbd>Ctrl+Alt+4</kbd> (or click **Systems** in the top workspace bar) to open the **Systems & Lighting Studio** â€” dedicated to interactive vehicle systems: `triggers`/`triggers2`, `spotLights`/`pointLights`, `glowMap`, animated `props`, cockpit `camerasInternal`, `mirrors`, and `openables` (doors, hoods, trunks).

---

## 1. Interactive Vehicle Systems in BeamNG.drive

Every system element in BeamNG attaches to a **local coordinate frame** defined by 3 reference nodes (`idRef`, `idX`, `idY`) on the vehicle's JBeam skeleton so it moves and deforms realistically with the body panel:

```jsonc
"triggers": [
  ["id", "label", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation", "data"],
  ["door_L_latch", "Open Left Door", "d4l", "d5l", "d7l", "box", {"x":0.14,"y":0.04,"z":0.09}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0,"y":0,"z":0}, {"x":0.12,"y":0.02,"z":0.05}, {"action":"toggle_door_L"}]
]
```

> [!IMPORTANT]
> Because `baseTranslation` is in the local `(idRef, idX, idY)` frame rather than global world coordinates, JBeam.editor automatically projects 3D gizmo drags into the exact local `idRef`/`idX`/`idY` basis before patching your `.jbeam` file!

---

## 2. Using the Systems Workspace

### Part Scope & Layer Controls
- **Scope**: Switch between **Default Config**, **Systems Parts Only** (parts defining triggers, lights, props, cameras, mirrors, or glowMaps), or **All Workspace Parts (+Upfits)**.
- **Layers**: Toggle visibility for **Triggers**, **Lights**, **Props**, **Cameras**, and **DAE Meshes** (`Shaded`, `Wireframe`, `X-Ray`).
- **Part Solo / Hide**: Isolate individual body panels or doors while placing triggers or bulbs.

### Interactive Placement & 3D Gizmo
1. Pick a placement tool (**Trigger**, **Spotlight**, **Prop**, or **Camera**) and click on the vehicle in 3D (or use the **Create Form** in the left pane).
2. JBeam.editor automatically picks the 3 nearest structural nodes (`idRef`, `idX`, `idY`) and inserts a clean row into the target part using lossless AST editing.
3. Select any existing trigger, light, bulb, prop, or camera and drag/rotate it with the 3D **Translate / Rotate Gizmo** â€” updates are written straight back to `baseTranslation`, `baseRotation`, `origin`, or `pos`.

---

## 3. Lighting & `glowMap` Testing

- **Virtual Light Switchboard**: Toggle **Ignition**, **DRL**, **Low Beam**, **High Beam**, **Fog**, **Brake Lights**, **Reverse**, **Left/Right Signals** (with live 500ms blink timer), **Hazard**, **Lightbar**, and **Interior** lights.
- **`glowMap` & `spotLights`**: Preview emissive `glowMap` materials on `.dae` submeshes and volumetric light cones in real time.

---

## 4. Animated `props`, `openables`, and Cockpit Cameras

- **Openables Animator**: Smoothly animate doors, hoods, and trunks open/closed individually or all at once to verify trigger placement and hinge clearance.
- **Prop Simulator**: Scrub **Steering**, **RPM**, **Wheel Speed**, **Throttle**, **Brake**, **Turn Signal**, and **Sunvisor** sliders to test steering wheels, pedals, needles, and stalks.
- **Cockpit Cameras (`camerasInternal`) & `refNodes`**: Inspect driver eye position, FOV frustum, and vehicle orientation reference axes (`ref:`, `back:`, `left:`, `up:`).
- **Systems Code Split**: Every selection or placement syncs directly to the embedded Monaco code viewer at the bottom of the Systems workspace.
