# Changelog

All notable changes to the **JBeam.editor** project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [v0.6.0] - 2026-12-25

### 🌟 New Features & Major Additions
- **Parts Library Workspace (`Ctrl+Alt+5`)**:
  - Added `PartsLibraryWorkspace.jsx` and `electron/ipc/partsLibraryIndexer.cjs` for indexing and browsing BeamNG vehicle/part libraries with responsive grid and list views and 3D part previews.
- **Feedback & Diagnostics Center**:
  - Added `electron/diagnostics/` (`logger.cjs`, `feedbackStore.cjs`, `crashAndHangMonitor.cjs`, `distributionInfo.cjs`), `electron/ipc/diagnosticsHandlers.cjs`, and `src/infrastructure/diagnosticsLogger.js` with MSIX-safe logging under `userData/logs`, distribution channel detection (`microsoft-store` / `github-release` / `development`), and opt-in diagnostic bundle export.
- **Versioned Legal Consent & Third-Party Notices**:
  - Added `electron/legal/`, `electron/ipc/legalHandlers.cjs`, `src/features/legal/`, `NOTICE.md`, `THIRD_PARTY_NOTICES.md`, and `docs/legal/` for versioned terms/privacy acceptance.
- **Unified Workspace Header & Accessible UI Primitives**:
  - Added `UnifiedWorkspaceHeader.jsx`, `src/components/ui/`, `shortcutMatchers.js`, and `sidebarAccessibility.js` with responsive container layouts and keyboard/ARIA accessibility coverage.
- **Systems, Compiler IR & BeamNG Bridge Enhancements**:
  - Expanded `systemsExtractor.js` with `hydros`, `couplers`, `occupants`, `controllers`, `electricsCatalog`, `actionsEnabled`, and slot `nodeMove`/`nodeRotate` support.
  - Added `useVehicleIr.js`, `src/domain/compiler/`, `nodePlacementUtils.js`, and `beamng-extension/lua/ge/extensions/jbeamStudioBridge.lua`.

### 🛠️ Improvements & Fixes
- **Microsoft Store (`appx`) Readiness & Build Verification**:
  - Verified `JBeam.editor 0.6.0.appx` packaging (`npm run package:store`) with MSIX-safe `userData` paths and Store-managed update guards in `electron/updater.cjs`.
  - Fixed `buildNodeFrame` in `systemsExtractor.js` to use a right-handed BeamNG node frame (`Z = X × ya`, `Y = Z × X`) and updated `workspaces.test.js` prop axis assertions accordingly.
  - Fixed ESLint `scripts/**/*.mjs` Node globals in `eslint.config.js`, removed an orphaned CSS rule in `feedbackCenter.css`, and aligned `phase64Responsive.spec.js` with `partsLibrary.css` container breakpoints.
  - Updated `wiki/` and `docs/` (`scripts/sync-docs.mjs`) for all workspaces and `v0.6.0`.

---

## [v0.5.0] - 2026-12-11

### 🌟 New Features & Major Additions
- **Microsoft Store Distribution (`9pcd44k9gsbq`)**:
  - Added Windows Store (`appx`) packaging configuration (`jbeam-studio/package.json`, `jbeam-studio/build/appx`) and Microsoft Store release badges/links across `README.md`, `jbeam-studio/README.md`, `docs/index.html`, `docs/README.md`, and `wiki/`.
- **Four Dedicated Workspaces (`workspaceRegistry.js`)**:
  - **JBeam (`Ctrl+Alt+1`)**: Spatial node, beam, and surface modeling alongside live lossless AST JBeam code.
  - **Assembly (`Ctrl+Alt+2`)**: Full-width Vehicle Configurator (`AssemblyWorkspaceView.jsx`) with Slot Tree, 3D Shaded Showcase, Tuning, Paints, and Diff.
  - **Mechanical (`Ctrl+Alt+3`)**: Powertrain & Drivetrain Lab (`MechanicalWorkspaceView.jsx`, `MechanicalViewport3D.jsx`, `PowertrainDynoInteractive.jsx`, `SuspensionKinematicsPanel.jsx`) with Flow Topology, Interactive Dyno, Gearing, Balance, and 3D X-Ray.
  - **Systems (`Ctrl+Alt+4`)**: Triggers, Light Cones, GlowMaps, Props, Cameras & Openables Studio (`SystemsWorkspaceView.jsx`, `SystemsViewport3D.jsx`, `SystemPlacerModal.jsx`).
- **Shaded Materials, Textures & Worker-Accelerated Collada (`.dae`) Pipeline**:
  - Added `dae.worker.js`, `daeParser.js`, `ddsParser.js`, `materialsParser.js`, `shadingManager.js`, and `disposeUtils.js` for shaded 3D mesh rendering and BeamNG VFS resolution (`beamngVfs.cjs`).
- **Engine Parity & Physics Enhancements**:
  - Added `historyManager.js`, `modifierLeaks.js`, `nodeTransform.js`, `systemPlacers.js`, `triggersMath.js`, and `powertrainCurves.js`.
  - Added automated test suites: `editorngFeatures.test.js`, `engineParityFixes.test.js`, `overhaulParity.test.js`, and `workspaces.test.js`.

### 🛠️ Documentation & Maintenance
- Updated `wiki/` (`Home.md`, `Getting-Started.md`, `Keyboard-Shortcuts.md`, `_Footer.md`), `README.md`, `docs/index.html`, and `docs/README.md` for `v0.5.0` and Microsoft Store availability.

---

## [v0.4Beta] - 2026-12-01

### 🌟 New Features & Major Additions
- **5-Layer Modular Architecture**:
  - Separated pure JBeam domain logic (`src/domain/jbeam/`), platform/persistence abstractions (`src/infrastructure/`), stateful React orchestration hooks (`src/hooks/`), and modular Electron IPC/menu handlers (`electron/ipc/`, `electron/menu.cjs`), documented in [`jbeam-studio/ARCHITECTURE.md`](jbeam-studio/ARCHITECTURE.md).
- **App-Wide Settings (`SettingsModal`)**:
  - Added a searchable Settings modal/tab backed by `localStorage` (`appSettings.js`) covering **General**, **Code Editor (Monaco)**, **3D Viewport & Shapes** (including 2D/3D node & beam shape modes, node scale, beam thickness, FOV, pixel ratio cap), **Modeling & Physics**, and **Live SimConnection**.
- **Monaco JBeam Autocomplete (`completionProvider.js`)**:
  - Context-aware completion for declared node IDs, `$variables`, BeamNG section names, `beamType` enums (`|NORMAL`, `|SUPPORT`, `|HYDRO`, `|BOUNDED`, `|ANISOTROPIC`, `|PRESSURED`, `|LBEAM`, `|TIRESIDE`), and physics properties.
- **Mechanisms Parser & 3D Visualizer**:
  - Added `mechanismParser.js` and `mechanismVisualizer.js` to extract and visualize `thrusters`, `couplers`, `props`, and `spotlights`/`lights`.
- **Community Standards & Documentation**:
  - Added `CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `ACCESSIBILITY.md`, `.github/ISSUE_TEMPLATE/` (`bug_report.yml`, `feature_request.yml`, `config.yml`), and `.github/PULL_REQUEST_TEMPLATE.md`.
  - Updated `README.md`, `docs/`, and `wiki/` to reflect the current `v0.4Beta` feature set and portable ZIP release workflow.

### 🛠️ Improvements & Fixes
- Removed the legacy `installer/` web bootstrapper and `launch-installer.bat` in favor of direct portable ZIP releases and the universal in-place self-updater.
- Added automated tests for layout persistence (`layoutPersistence.test.js`) and foundation layer boundaries (`foundationBoundaries.test.js`).

---

## [v0.3Beta] - 2026-11-25

### 🌟 New Features & Major Additions
- **Reconstructed Ghost Wheels & Multi-Axle Truck PressureWheels**:
  - Redesigned `buildParametricWheelMesh` with a smooth `LatheGeometry` tire carcass, sidewall bulge, circumferential tread guide rings, and stepped rim barrel (`depthWrite: false` so the inner physics skeleton remains crisp).
  - Auto-adapting wheel face: renders a **deep-dish 10-lug hub & planetary dome** for heavy-duty truck wheels and a **6-spoke face + inner brake rotor** for passenger/sport cars.
  - Nested **Ghost Wheels & Tires** under **PressureWheels Skeleton** in the `Physics` dropdown so ghost wheels only spawn when `PressureWheels Skeleton` is active.
  - Added full sequential `rowState`, `disable` condition evaluation, `$variables`/`$components` Lua expression resolution (`simplifiedDuallies`, `$tirepressure_*`, `$trackoffset_*`), group-scoped option inheritance, and `slots`/`slots2` `nodeOffset` alignment for external `common/wheels` packages.
- **Multi-Part View Mode Enhancements**:
  - Added `CAD Wire | Joints | Cross` background tab styles, `Auto-Mount` virtual cross-part beams, and **Clash Inspector** for overlapping nodes across open tabs.
  - Grouped `Parts & Flexbodies` by file name in Multi-Part mode for faster navigation across open `.jbeam` files.
- **File Explorer & App-Wide Custom Tooltips**:
  - Rebuilt `ProjectExplorer` with vertical tree indent guides, folder item counts, single-click folder expand/collapse, quick filter bar, Expand/Collapse All, `Pin` stay-in-files mode, `+` background tab open, and distinct extension icons/badges (`.jbeam`, `.dae`, `.pc`, `.json`, `.html`, `.css`, `.js`/`.ts`/`.lua`, textures).
  - Added `GlobalTooltip` portal component at app root so all `title` and `data-tooltip` elements render with a single sleek dark tooltip (`z-index: 99999`, viewport-clamped) with zero duplicate OS popups.
- **Structure Tree Hover Isolation & Problems Severity Filters**:
  - Fixed single-click collapse on Structure Tree section headers and added 3D hover focus/dimming when hovering nodes, beams, triangles, or quads in the Structure Tree.
  - Added clickable **Errors / Warnings / Notices** severity filter toggles in the `Problems` panel.
- **Documentation & GitHub Wiki**:
  - Updated `README.md` and created a multi-page GitHub Wiki under `wiki/` covering every active feature, tool, physics overlay, and keyboard shortcut.

### 🛠️ Improvements & Fixes
- Fixed `TypeError: Converting circular structure to JSON` in `findSuspensionHubAnchor` caused by `JSON.stringify` on SJSON AST `group` arrays containing `__meta.parent` circular references.
- Fixed `absorbSlotOffsets` to read processed `tableSchema` dictionary-format `slots`/`slots2` tables as well as raw arrays.
- Set **Frame Triad (`refNodes`)** and **Cockpit Cameras (`camerasInternal`)** off by default in the `Physics` dropdown.
- Hid the experimental Mechanical tab and Mechanical Instruments entry points from the active UI for a cleaner workspace while under redesign.

---

## [v0.2Beta] - 2026-11-19

### ⚠️ Early Beta Safety Notice
- Added startup and workspace-open safety notice warning modders to maintain backup copies of working vehicle projects while using early beta builds. Includes a *"Don't show again until next update (v0.2Beta)"* suppression option.

### 🌟 New Features & Major Additions
- **Universal In-Place Self-Updater**:
  - Direct 1-click in-app update mechanism with live streaming progress (percentage, download speed, ETA, and byte counters).
  - Background extraction and staging into `%TEMP%`.
  - Zero-downtime detached swap updater with automatic transient file lock handling (`robocopy` with retry and `xcopy` fallback) and automatic UAC elevation protection for protected install paths.
  - Works identically whether installed via the setup bootstrapper or run as a standalone portable folder.
- **Custom Brand Identity**:
  - Replaced all legacy BeamNG trademarked assets with custom node-beam branding:
    - Custom orange node-beam triangle for the primary application, installer, and documentation.
    - Custom blue node-beam triangle for secondary detached multi-monitor viewport windows.
  - High-DPI transparent assets and multi-resolution Windows `.ico` files (16px to 256px) generated across all modules.
- **Universal In-Place Self-Updater**:
  - Direct 1-click in-app update mechanism with live streaming progress (percentage, download speed, ETA, and byte counters).
  - Background extraction and staging into `%TEMP%`.
  - Zero-downtime detached swap updater with automatic transient file lock handling (`robocopy` with retry and `xcopy` fallback) and automatic UAC elevation protection for protected install paths.
  - Works identically whether installed via the setup bootstrapper or run as a standalone portable folder.
- **Dedicated Mechanical Workspace & Dyno Simulator** `[EXPERIMENTAL]`:
  - Interactive Dyno torque & horsepower curve viewer with live RPM scrub slider, peak horsepower/torque calculation, and transmission top speed readout.
  - Multi-ratio Gearing & Sawtooth simulator with customizable tire radius and final drive ratios.
  - Ackermann steering kinematics simulator with real-time lock-to-lock steering angle visualization.
  - Powertrain device architecture hierarchy tree with 1-click **Focus 3D** camera centering and **Jump to Code** Monaco editor navigation.
  - Bound physical chassis nodes resolution for rotating drive shafts and halfshafts.
  - Resizable horizontal split-pane with minimum/maximum boundary limits.
- **Connected Topology Focus (Neighborhood X-Ray)** `[EXPERIMENTAL]`:
  - Quick-toggle via <kbd>Alt + F</kbd> or the top Overlays dropdown menu.
  - Automatically isolates directly connected beams and adjacent neighbor nodes for selected nodes, gracefully dimming background geometry.
  - Declutters floating 3D billboard node labels to show only selected and neighbor nodes.
- **Dedicated 3D Meshes (.DAE) Panel & Multi-Mesh Spawning**:
  - Independent 3D Submesh Explorer featuring individual mesh checkboxes, polycount/triangle counts, and search filtering.
  - Multi-mesh simultaneous spawning (e.g. hood + front fenders + bumper).
  - 1-click JBeam part generation directly from selected 3D visual submeshes, complete with auto-generated flexbody bindings and composite bounding box cage generation.
- **Enhanced Detached Viewport (Multi-Monitor Popout)**:
  - Secondary detached window now hosts its own full Assembly Manager, 3D Meshes (.DAE) panel, and Element Inspector.
  - Collapsible left/right sidebar activity bars with smooth resizable drag handles.
  - Full keyboard event forwarding (<kbd>F5</kbd> reload, <kbd>F12</kbd> DevTools, <kbd>Delete</kbd>, <kbd>Alt + F</kbd>, <kbd>Alt + G</kbd>) from the secondary window.
  - Protected with top-level `ErrorBoundary` to gracefully recover from any transient WebGL or render errors without a blank screen.
- **Theme-Matched 3D Viewport Background & Ground Grid**:
  - Replaced the harsh pitch-black void with an **Editor Gray** (`#1e2127`) default matching the main UI theme.
  - Real-time background tone switcher with palette swatches and active checkmarks: *Editor Gray*, *Theme Charcoal* (`#1a1a1a`), *CAD Slate* (`#282c34`), and *Pitch Black* (`#0d0e11`).
  - Redesigned neutral ground grid with slate-gray axis lines (`0x5e6878`) and subtle grid cells (`0x2e3440` at 75% opacity).
  - Live persistence in `localStorage` and multi-window sync across main and detached views.
- **PCA Symmetry Plane Detection** `[EXPERIMENTAL]`:
  - Principal Component Analysis (PCA) algorithm calculates true bilateral symmetry planes across complex vehicle geometries.

### 🛠️ Improvements & Fixes
- **Toolbar & UI Streamlining**:
  - Removed duplicate top-bar delete button in favor of standard <kbd>Delete</kbd> key shortcut.
  - Streamlined extrude tool placement to the top action bar with active node state guarding.
  - Cleaned up debug GPU badges and generic placeholder codes.
- **PC Vehicle Configuration Parser**:
  - Fixed syntax parser to gracefully parse unquoted keys and comments in legacy BeamNG `.pc` configuration files.
- **Element Inspector & Physics Sync**:
  - Live node coordinate updates and two-way lossy-free AST synchronization.
  - Metric engineering notation display for beam springs and damping (`kN/m`, `MN/m`).
- **Comprehensive Test Suite**:
  - 36 automated test suites passing with green status.

---

## [v0.1Beta] - 2026-11-05

### Initial Release
- Lossless bidirectional AST synchronization between Monaco source editor and Three.js 3D viewport.
- Real-time BeamNG physics node, beam, and triangle/quad rendering with color modes.
- Blender-style 3D navigation gizmo and camera presets.
- Bilateral left/right symmetry engine (X-Mirror).
- Multi-part vehicle assembly indexing and `.pc` variant loader.
- Blueprint tracing overlays with 2-point wheelbase calibration.
- Wavefront OBJ converter and vertex welder.
- Live socket bridge with BeamNG.drive simulation.
