# JBeam.editor

**A visual 3D and source-code desktop IDE for BeamNG.drive `.jbeam` vehicle physics and modding workflows.**

[![Get it from Microsoft](https://get.microsoft.com/images/en-us%20dark.svg)](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct)
[![GitHub Release](https://img.shields.io/github/v/release/JagaTheGhost/JBeam.editor?color=orange&label=Portable%20ZIP)](https://github.com/JagaTheGhost/JBeam.editor/releases)
[![Discord](https://img.shields.io/badge/Discord-Join%20Community-5865F2?logo=discord&logoColor=white)](https://discord.gg/znwnuWFR)
[![Reddit](https://img.shields.io/badge/Reddit-r%2Fjbeameditor-FF4500?logo=reddit&logoColor=white)](https://www.reddit.com/r/jbeameditor/)
[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](LICENSE)

**JBeam.editor** (`v0.6`) brings your **`.jbeam` SJSON source code** and **3D WebGL physics skeleton** together in a local-first Electron desktop application. Whether you are authoring your first vehicle mod or tuning complex multi-part assemblies, every visual edit patches only the exact AST ranges needed—keeping your `//` and `/* ... */` comments, formatting, and table headers intact.

---

## JBeam.editor vs. Traditional 3D Modeling Software

JBeam.editor is **not** a Blender replacement or a general-purpose 3D mesh modeling application.

- **Traditional 3D tools (Blender, Maya, etc.)** author high-poly visual geometry, UVs, and rigged meshes (`.dae`).
- **JBeam.editor** focuses on **BeamNG.drive's JBeam vehicle structure and physics**—nodes, beams, collision/aerodynamic triangles and quads, `slots`/`slots2` assemblies, powertrains, suspension kinematics, `pressureWheels`, lighting/triggers, and how those structural elements bind to `.dae` `flexbodies` and PBR materials.

---

## Core Workspaces & Capabilities

JBeam.editor organizes modding tasks into dedicated workspaces:

- **JBeam (`Ctrl+Alt+1`)**: Side-by-side Monaco SJSON editor (custom grammar, autocomplete, hover docs, `F2` cascading rename) and Three.js 3D viewport. Place, move, extrude (`E`), quick-connect (`F`), subdivide, mirror (`X-Mirror`), and batch-rename (`R`) nodes, beams, triangles, and quads; inspect `.dae` submeshes (`Meshes` tab), snap nodes to mesh vertices (`G`), or scaffold starter JBeam from `.dae` submeshes, `.obj` files, and 2D blueprints.
- **Assembly (`Ctrl+Alt+2`)**: Full-vehicle configurator for `slots` / `slots2` trees, `.pc` configuration tabs, `$variables` tuning sliders, paint editors, side-by-side config diffing, and on-demand linking of official BeamNG `common` parts.
- **Mechanical (`Ctrl+Alt+3`)**: Powertrain device graph authoring, interactive engine torque/HP dyno curve editor, gearbox ratio & sawtooth speed chart, and suspension kinematics solver (`torsionbars`, `hydros`, `|BOUNDED` shocks, `rails`, `slidenodes`).
- **Systems (`Ctrl+Alt+4`)**: Place and test `triggers`/`triggers2`, `spotLights`/`pointLights`, `glowMap` materials, animated `props`, cockpit `camerasInternal`, `refNodes`, and door/hood `openables`.
- **Parts Library (`Tools → Parts Library...` or `Ctrl+Alt+5`)**: Browse, filter, and preview donor vehicles, `.pc` configs, and parts from your BeamNG installation, and tailor/import single parts or slot subtrees (with materials, textures, and consolidated `.dae` submeshes) into your active mod.

### Supporting Tools

- **Physics & Diagnostics**: `pressureWheels` & `Ghost Wheels`, Center of Gravity (CoG), Aerodynamics/CoP, `breakGroup`/`deformGroup` crash zones, engineering heatmaps, and a real-time **Problems** panel + **BeamNG Game Log** viewer.
- **Live BeamNG Integration**: **SimConnection** (`Ctrl+R` vehicle reload and node sync) plus an optional **Companion GE Lua Extension** ([`jbeam-studio/beamng-extension`](jbeam-studio/beamng-extension/README.md)).
- **Feedback & Diagnostics Center**: Privacy-respecting local crash/log diagnostics with optional duplicate-checked GitHub issue submission ([`docs/FEEDBACK_AND_DIAGNOSTICS.md`](docs/FEEDBACK_AND_DIAGNOSTICS.md)).

---

## Installation & Quick Start

### Pre-Built Windows Releases (`v0.6`)

- **Microsoft Store (Recommended):** Install from the **[Microsoft Store](https://apps.microsoft.com/detail/9pcd44k9gsbq?mode=direct)** for automatic Store-managed updates.
- **Portable `.zip`:** Download the latest portable archive from **[GitHub Releases](https://github.com/JagaTheGhost/JBeam.editor/releases)**, extract it, and run `JBeam.editor.exe` (includes an in-app updater for portable builds).

### Run From Source (Developers)

Requires **Node.js** (v18+ recommended; v20+ for `feedback-backend` tests) and **Git**:

```bash
git clone https://github.com/JagaTheGhost/JBeam.editor.git
cd JBeam.editor/jbeam-studio
npm install
npm start
```

For Studio-specific scripts, packaging, and architecture details, see [`jbeam-studio/README.md`](jbeam-studio/README.md) and [`jbeam-studio/ARCHITECTURE.md`](jbeam-studio/ARCHITECTURE.md).

---

## Documentation & Resources

- **User Manual (GitHub Wiki):** **[JBeam.editor Wiki](https://github.com/JagaTheGhost/JBeam.editor/wiki)** (source in [`wiki/Home.md`](wiki/Home.md))
  - [Getting Started](wiki/Getting-Started.md) · [JBeam Language & Physics Guide](wiki/JBeam-Language-and-Physics-Guide.md) · [3D Viewport](wiki/3D-Viewport-and-View-Modes.md) · [Modeling Tools](wiki/3D-Modeling-and-Selection-Tools.md)
  - [Assembly](wiki/Workspace-Assembly.md) · [Mechanical](wiki/Workspace-Mechanical.md) · [Systems](wiki/Workspace-Systems.md) · [Parts Library](wiki/Workspace-Parts-Library.md)
  - [Physics & Wheels](wiki/Physics-Diagnostics-and-Wheels.md) · [Collada DAE & PBR](wiki/Collada-DAE-PBR-and-Workflows.md) · [Keyboard Shortcuts](wiki/Keyboard-Shortcuts.md)
- **Developer & Subsystem Docs:**
  - [`jbeam-studio/ARCHITECTURE.md`](jbeam-studio/ARCHITECTURE.md) — Studio layers, IPC, compiler, and viewport internals
  - [`docs/FEEDBACK_AND_DIAGNOSTICS.md`](docs/FEEDBACK_AND_DIAGNOSTICS.md) — Diagnostics & feedback architecture
  - [`feedback-backend/README.md`](feedback-backend/README.md) — Cloudflare Worker + D1 feedback backend
  - [`jbeam-studio/beamng-extension/README.md`](jbeam-studio/beamng-extension/README.md) — Companion GE Lua extension
- **Release History:** [`CHANGELOG.md`](CHANGELOG.md)

---

## Project Identity & Branding

JBeam.editor remains licensed under the **[MIT License](LICENSE)**. Community forks, modifications, and derivative distributions are welcome under MIT's terms.

The **JBeam.editor** name, logo, and official distribution channels identify the canonical project. Modified distributions or independent forks must not misrepresent themselves as official releases and should use distinct branding where needed to avoid user confusion. See **[`BRAND_GUIDELINES.md`](BRAND_GUIDELINES.md)** for full details.

---

## Contributing, Community & Legal

- **Community:** **[Discord Server](https://discord.gg/znwnuWFR)** · **[Reddit (r/jbeameditor)](https://www.reddit.com/r/jbeameditor/)** · **[Open an Issue](https://github.com/JagaTheGhost/JBeam.editor/issues/new/choose)**
- **Contributing:** Read [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md), [`SECURITY.md`](SECURITY.md), and [`ACCESSIBILITY.md`](ACCESSIBILITY.md)
- **Legal & Privacy:** [`LICENSE`](LICENSE) (MIT) · [`NOTICE.md`](NOTICE.md) · [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) · [`Privacy Policy`](docs/legal/PRIVACY_POLICY.md) · [`Terms of Use`](docs/legal/TERMS_OF_USE.md) · [`Data Retention`](docs/legal/DATA_RETENTION.md) · [`Contributor Guidelines`](docs/legal/CONTRIBUTOR_GUIDELINES.md)
- **Contact:** [jbeameditor.contact@gmail.com](mailto:jbeameditor.contact@gmail.com)
