# JBeam.editor

**A friendly, visual 3D & source code studio for creating BeamNG.drive vehicle mods.**

[![Get it from Microsoft](https://get.microsoft.com/images/en-us%20dark.svg)](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct)
[![GitHub Release](https://img.shields.io/github/v/release/JagaTheGhost/JBeam.editor?color=orange&label=Portable%20ZIP)](https://github.com/JagaTheGhost/JBeam.editor/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](LICENSE)

Welcome! **JBeam.editor** (`v0.5.0`) is a desktop IDE built to make BeamNG.drive modding faster, clearer, and safer. Whether you are building your very first mod or fine-tuning a complex multi-part vehicle, it brings your **`.jbeam` code** and **3D physics skeleton** together in one place.

> **Lossless Editing Promise:** Every change you make in the 3D viewport, dyno, or inspector updates *only* the exact lines needed in your `.jbeam` file — your `//` and `/* ... */` comments, formatting, and table headers stay untouched.

---

## What Can JBeam.editor Do?

JBeam.editor gives you **four specialized workspaces** so you can focus on one part of your vehicle at a time:

- **JBeam Modeling (`Ctrl+Alt+1`)**: Edit `.jbeam` code in a VS Code–powered Monaco editor alongside a real-time 3D WebGL viewport. Place, move, extrude, mirror (`X-Mirror`), batch-rename, and connect nodes, beams, triangles, and quads — or scaffold JBeam directly from `.dae` submeshes, `.obj` files, and 2D blueprints.
- **Assembly Configurator (`Ctrl+Alt+2`)**: Browse `slots` / `slots2` trees, open and compare `.pc` configurations, tweak `$variables` sliders, edit car paints, and link official BeamNG `common` parts (wheels, tires, engines) on demand.
- **Mechanical & Powertrain Lab (`Ctrl+Alt+3`)**: Build powertrain graphs, drag engine torque/HP curves on an interactive dyno, tune gearbox ratios with a sawtooth speed chart, and preview suspension kinematics.
- **Systems & Lighting Studio (`Ctrl+Alt+4`)**: Place and test interactive `triggers`, `spotLights`, `glowMap` materials, animated `props`, cockpit cameras, `refNodes`, and door/hood openables.

Plus **live physics diagnostics** (`pressureWheels`, `Ghost Wheels`, `torsionbars`, `rails`, `slidenodes`, Center of Gravity, Aerodynamics/CoP), a **Problems** panel that catches syntax errors and modifier leaks early, and **SimConnection** to hot-reload your vehicle directly inside BeamNG.drive (<kbd>Ctrl+R</kbd>).

---

## Learn Everything in the Wiki

Looking for step-by-step guides, BeamNG modding explanations, or keyboard shortcuts? Visit the **[JBeam.editor Wiki](https://github.com/JagaTheGhost/JBeam.editor/wiki)** (also stored in [`wiki/Home.md`](wiki/Home.md)):

- **[Getting Started](wiki/Getting-Started.md)** — Installation, BeamNG mod folder layout, and the New Vehicle Wizard
- **[JBeam Language & Physics Guide](wiki/JBeam-Language-and-Physics-Guide.md)** — SJSON, `nodeWeight`, `beamSpring`, beam types, `$variables`, and Lua expressions
- **[3D Viewport](wiki/3D-Viewport-and-View-Modes.md)** & **[Modeling Tools](wiki/3D-Modeling-and-Selection-Tools.md)** — Modeling, `X-Mirror`, `View Modes`, Blueprints & OBJ Converter
- **[Assembly](wiki/Assembly-Workspace-and-Slots.md)** · **[Mechanical](wiki/Mechanical-Workspace-and-Powertrain.md)** · **[Systems](wiki/Systems-Lighting-and-Openables.md)** — Dedicated workspace guides
- **[Physics & Wheels](wiki/Physics-Diagnostics-and-Wheels.md)** · **[DAE, PBR & Workflows](wiki/Collada-DAE-PBR-and-Workflows.md)** · **[Keyboard Shortcuts](wiki/Keyboard-Shortcuts.md)**

---

## Download & Run

- **Windows (Recommended):** Install from the **[Microsoft Store](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct)** for automatic updates.
- **Portable `.zip`:** Grab the latest portable build from **[GitHub Releases](https://github.com/JagaTheGhost/JBeam.editor/releases)**.

### Run From Source (Developers)
```bash
git clone https://github.com/JagaTheGhost/JBeam.editor.git
cd JBeam.editor/jbeam-studio
npm install
npm start
```

```bash
# Run lint, format check, tests, and production build
npm run format:check --prefix jbeam-studio
npm run lint --prefix jbeam-studio
npm test --prefix jbeam-studio
npm run build --prefix jbeam-studio
```

---

## Contributing & Support

Contributions, bug reports, and feature ideas are always welcome!
- Found a bug or have an idea? **[Open an Issue](https://github.com/JagaTheGhost/JBeam.editor/issues/new/choose)**
- Want to contribute code? Read **[CONTRIBUTING.md](CONTRIBUTING.md)** and **[ARCHITECTURE.md](jbeam-studio/ARCHITECTURE.md)**
- Community & policies: [Code of Conduct](CODE_OF_CONDUCT.md) · [Security Policy](SECURITY.md) · [Accessibility](ACCESSIBILITY.md)

Licensed under the **MIT License** — see [LICENSE](LICENSE).
