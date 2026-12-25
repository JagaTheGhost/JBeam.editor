# JBeam Language & Physics Guide

JBeam (`.jbeam`) is BeamNG.drive's soft-body physics format. Every vehicle, prop, wheel, and engine in BeamNG is defined using **nodes** (point masses), **beams** (spring-damper struts), **triangles/quads** (collision and aerodynamic surfaces), and **sub-systems** (powertrain, wheels, lights, flexbodies, slots).

---

## 1. SJSON Syntax Rules

JBeam uses **SJSON** (Simplified JSON) rather than strict JSON:

- **Comments** are allowed everywhere: `// single-line` and `/* multi-line */`.
- **Trailing commas** are allowed in objects and arrays.
- **Commas between array/object entries** are optional in BeamNG SJSON.
- **Special numeric literals**: `"FLT_MAX"` (infinite strength/deform threshold), `inf`, and `.5` are valid.

```jsonc
{
  "mycar_frame": {
    "information": {
      "authors": "YourName",
      "name": "Steel Ladder Frame",
      "value": 2400,
    },
    "slotType": "mycar_frame",
  },
}
```

> [!TIP]
> JBeam.editor uses a **Lossless AST Updater**: editing any node, beam, or property in the 3D Viewport or Inspector patches **only** the targeted token range—never stripping your `//` or `/* ... */` comments.

---

## 2. Part Anatomy & `TableSchema`

A `.jbeam` file can contain one or many **parts** in its root object. Each part includes:

- `"information"`: Display `name`, `authors`, `value`.
- `"slotType"`: String (or array of strings) declaring which slot this part fits into (e.g., `"main"` for the vehicle root, or `"mycar_bumper_F"`).
- **Table sections**: `"nodes"`, `"beams"`, `"triangles"`, `"quads"`, `"slots"`, `"slots2"`, `"torsionbars"`, `"rails"`, `"slidenodes"`, `"hydros"`, `"props"`, `"triggers"`, `"pressureWheels"`, etc.

### Table Headers & Modifier Inheritance

In JBeam tables, the **first row** is the column header, and **inline `{ ... }` objects** act as stateful modifiers that apply to **all subsequent rows** until overridden or reset:

```jsonc
"nodes": [
  ["id", "posX", "posY", "posZ"],
  {"nodeWeight": 4.5},
  {"group": "mycar_frame"},
  {"collision": true},
  {"selfCollision": true},
  ["f1l",  0.38, -1.65, 0.42],
  ["f1r", -0.38, -1.65, 0.42],

  // Override only nodeWeight for heavier front crossmember nodes
  {"nodeWeight": 8.0},
  ["f2l",  0.38, -1.20, 0.42],
  ["f2r", -0.38, -1.20, 0.42],

  // Reset group before ending the section
  {"group": ""}
]
```

> [!WARNING]
> **Modifier Leak Pitfall:** If you set `{"breakGroup": "door_L"}` or `{"deformGroup": "headlight_L"}` and forget to reset it with `{"breakGroup": ""}` / `{"deformGroup": ""}`, it leaks into subsequent rows.

---

## 3. Core Physics Parameters

### Nodes (`"nodes"`)

| Property        | Meaning                                                                  | Typical Range     |
| :-------------- | :----------------------------------------------------------------------- | :---------------- |
| `nodeWeight`    | Mass of the node in **kg**                                               | `0.5` – `35.0` kg |
| `frictionCoef`  | Surface friction against ground/objects                                  | `0.5` – `1.2`     |
| `nodeMaterial`  | Material tag (`\|NM_METAL`, `\|NM_RUBBER`, `\|NM_PLASTIC`, `\|NM_GLASS`) | `\|NM_METAL`      |
| `collision`     | Whether node collides with world/vehicles                                | `true` / `false`  |
| `selfCollision` | Whether node collides with other nodes on the _same_ vehicle             | `true` / `false`  |
| `group`         | Flexbody mesh binding group(s) (string or array)                         | `"body"`          |
| `fixed`         | Pin node in world space (for static props/test rigs)                     | `false`           |

### Beams (`"beams"`)

| Property             | Meaning                                                                        | Typical Range                      |
| :------------------- | :----------------------------------------------------------------------------- | :--------------------------------- |
| `beamSpring`         | Stiffness in **N/m** (too high for light nodes causes instability)             | `100,000` – `15,000,000`           |
| `beamDamp`           | Damping in **N·s/m** (absorbs oscillation; too high causes instability)        | `50` – `3,000`                     |
| `beamDeform`         | Force in **N** before permanent plastic deformation (`"FLT_MAX"` = unbendable) | `5,000` – `250,000` / `"FLT_MAX"`  |
| `beamStrength`       | Force in **N** before the beam snaps (`"FLT_MAX"` = unbreakable)               | `15,000` – `500,000` / `"FLT_MAX"` |
| `beamPrecompression` | Rest-length multiplier (`0.98` pulls tighter, `1.02` pushes apart)             | `1.0`                              |
| `breakGroup`         | Shared tag so all beams in a hinge/mount break together                        | `"bumper_F_mount"`                 |
| `deformGroup`        | Triggers damage on linked `flexbodies` or `glowMap` lights                     | `"headlight_L_break"`              |

### Stability Rule of Thumb

BeamNG runs physics at **2000 Hz** (0.5 ms per step). If a beam is too stiff for the mass of its connected nodes (`nodeWeight`), nodes will vibrate or explode. Use JBeam.editor's **Inspector Sanity Warnings** and **Heatmaps** (`Mass`, `Stiffness`, `Deform`, `Strength`) to spot dangerous ratios before testing in-game.

---

## 4. Specialized Beam Types (`beamType`)

| `beamType`      | Purpose                                                                 |
| :-------------- | :---------------------------------------------------------------------- |
| `\|NORMAL`      | Standard structural spring-damper strut                                 |
| `\|ANISOTROPIC` | Different spring/damp in compression vs. extension                      |
| `\|BOUNDED`     | Shock/limiter with `longBoundRange` and `shortBoundRange` travel limits |
| `\|SUPPORT`     | Compression-only contact/anti-clipping beam (pushes apart, never pulls) |
| `\|PRESSURED`   | Pneumatic/tire pressure beam                                            |
| `\|LBEAM`       | Lever/torsion beam anchored with a 3rd reference node (`id3:`)          |
| `\|HYDRO`       | Hydraulic actuator (steering rack, dump bed, active aero) in `"hydros"` |

---

## 5. `$variables`, `$components`, and Lua Expressions

JBeam supports parametric tuning variables and inline `"$=..."` Lua math evaluated at spawn:

```jsonc
"variables": [
  ["name", "type", "unit", "category", "default", "min", "max", "title", "description"],
  ["$trackwidth_F", "range", "m", "Wheels", 0.0, -0.05, 0.05, "Front Track Offset", "Adjusts front wheel offset"]
],
"nodes": [
  ["id", "posX", "posY", "posZ"],
  ["fh1l", "$=0.72 + $trackwidth_F", -1.35, 0.32]
]
```

JBeam.editor evaluates arithmetic (`+`, `-`, `*`, `/`, `^`, `%`), comparisons/logic (`==`, `~=`, `<`, `<=`, `>`, `>=`, `and`, `or`, `not`), `min`/`max`/`abs`/`sin`/`cos`/`tan`/`sqrt`/`floor`/`ceil`/`round`/`clamp`/`case`, and `$components` dictionaries live in 3D.
