# Mechanical Workspace & Powertrain

Press <kbd>Ctrl+Alt+3</kbd> (or click **Mechanical** in the top workspace bar) to open the **Mechanical Workspace** â€” an interactive powertrain, engine dyno, gearing, and suspension kinematics studio.

---

## 1. How BeamNG's Powertrain Graph Works

In BeamNG.drive, mechanical power flows from engines/motors through clutches/torque converters, gearboxes, transfer cases, and differentials down to wheel axles via the `"powertrain"` table:

```mermaid
flowchart LR
  Engine["combustionEngine (mainEngine)"] --> Clutch["frictionClutch (clutch)"]
  Clutch --> Gearbox["manualGearbox (gearbox)"]
  Gearbox --> Driveshaft["shaft (driveshaft)"]
  Driveshaft --> Diff["differential (differential_R)"]
  Diff --> WheelRL["wheelaxleRL"]
  Diff --> WheelRR["wheelaxleRR"]
```

```jsonc
"powertrain": [
  ["type", "name", "inputName", "inputIndex"],
  ["combustionEngine", "mainEngine", "dummy", 0],
  ["frictionClutch", "clutch", "mainEngine", 1],
  ["manualGearbox", "gearbox", "clutch", 1],
  ["differential", "differential_R", "gearbox", 1]
]
```

> [!TIP]
> `"inputName": "dummy"` marks a root energy source (such as an engine or electric motor). Every downstream device points to its upstream `inputName` and `inputIndex` (port `1` or `2` for splitters/transfer cases).

---

## 2. Authoring Powertrains in Mechanical Workspace

### Left System Tree
- Inspect every parsed **Powertrain Device**, **Engine / Boost Spec**, **Gearbox / Differential**, **Suspension / Hydro / Bounded Beam**, **Brake**, and **Variable** across the active vehicle.
- Switch slot variants directly from the tree or generate a complete modular powertrain pack.
- Hovering an item highlights its nodes/beams in the 3D X-Ray viewport; clicking **Jump to Code** opens the exact `.jbeam` line in the decoupled **Mechanical Code Viewer**.

### Powertrain Flow & Device Authoring
- **Add Device**: Insert a new `combustionEngine`, `electricMotor`, `frictionClutch`, `torqueConverter`, `manualGearbox`, `automaticGearbox`, `dctGearbox`, `cvtGearbox`, `differential`, `shaft`, or `splitShaft` directly into `.jbeam`.
- **Connect / Rewire**: Change a device's `inputName` and `inputIndex` visually without manually editing tables.
- **Remove Device**: Cleanly remove a device row from the powertrain table.

---

## 3. Interactive Engine Dyno & Torque Curves

In BeamNG, an engine's `"mainEngine"` section defines its `"torque"` table (`[rpm, torqueNm]`), optional `"turbocharger"` / `"supercharger"` boost curves, `maxRPM`, `idleRPM`, and inertia/friction.

### Using the Interactive Dyno
- **Drag Torque Points**: Drag `[RPM, Nm]` points directly on the dyno chart; JBeam.editor uses Catmull-Rom interpolation to preview smooth curves and writes updated values **losslessly** back to your `.jbeam` `"torque"` table.
- **Calculated HP**: Power in horsepower is automatically plotted alongside torque using:
  $$P_{\text{hp}} = \frac{\tau_{\text{Nm}} \times \text{RPM}}{7127}$$
- **Layer Scaling**: Scale the entire torque curve (or boost layer) up/down by a percentage to hit a target peak horsepower or torque figure.

---

## 4. Gearbox Ratios & Sawtooth Speed Diagram

The **Ratio Tuner** visualizes how your gearbox `gears` array (reverse, neutral `0`, forward gears `1..N`), `finalDrive` / differential `gearRatio`, and tire radius translate into **vehicle speed (km/h or mph) vs. RPM** for every gear:
- Spot RPM drops between shifts (sawtooth diagram) and check theoretical top speed in top gear.
- Edit individual gear ratios or final drive ratio and commit directly back to the `.jbeam` file.

---

## 5. Suspension Kinematics & Anchor Pick Mode

The **Suspension** view analyzes your vehicle's suspension geometry (`torsionbars`, `hydros`, `|BOUNDED` shocks, `rails`, `slidenodes`, double-wishbone/MacPherson linkages):
- **Kinematics Preview**: Scrub **Steering** and **Suspension Compression** sliders to preview wheel travel, camber, toe, and steering geometry in the **Mechanical 3D Viewport**.
- **2-Node Pick Mode**: Click **Pick Nodes in 3D** and click any 2 nodes in the 3D X-Ray viewport to insert a new **Hydro** (`"hydros"`), **Bounded Shock** (`|BOUNDED` beam), or **Engine/Subframe Mount** directly into your `.jbeam`.
- **Companion Split**: Switch the right companion pane between **Split (3D + Code)** and **Inspector** to fine-tune `beamSpring`, `beamDamp`, `inRate`/`outRate`, and `factor`.
