# JBeam.editor (`jbeam-studio`) — Architecture

This document describes the implemented software architecture of **JBeam.editor** (`jbeam-studio`), an Electron + Vite + React + Three.js + Monaco desktop IDE for editing BeamNG.drive `.jbeam` files and vehicle assemblies (`v0.6`).

---

## 1. High-Level Architecture Overview

The application is structured in five unidirectional layers:

```mermaid
flowchart TD
  Electron["Electron Main & Preload (electron/)"] -->|window.jbeamAPI IPC| Infra["Infrastructure (src/infrastructure/)"]
  App["App Shell, Workspaces & Hooks (src/App.jsx, src/hooks/)"] --> Infra
  App --> Features["UI Workspaces & 3D Viewport (src/features/, src/components/)"]
  Features --> Domain["Pure JBeam & Compiler Domain (src/domain/jbeam/, src/domain/compiler/, features/jbeam/*)"]
  Features --> Infra
```

- **Electron (`electron/`):** Manages the single-instance app lifecycle, frameless `BrowserWindow`s (main window, detached 3D viewport, Parts Library window, in-app docs window), native menu, filesystem/BeamNG VFS IPC, Parts Library disk indexing, live simulation TCP bridge, auto-updater, local diagnostics/crash monitoring, and versioned legal consent.
- **Infrastructure (`src/infrastructure/`):** Abstracts platform bridges—Electron IPC vs. browser File System Access fallbacks (`fileSystem.js`), `localStorage` session persistence (`sessionStorage.js`), cross-window viewport synchronization (`viewportSync.js`), and renderer error/diagnostics forwarding (`diagnosticsLogger.js`).
- **Domain (`src/domain/jbeam/`, `src/domain/compiler/`, and pure parsers in `src/features/jbeam/`):** Pure JavaScript with **zero** dependencies on React, Three.js, Monaco, or Electron. Handles SJSON parsing, lossless AST range patching, validation, topology/physics math, and off-thread `VehicleIR` compilation (`compileVehicle.worker.js`).
- **Application Hooks (`src/hooks/`):** Stateful React orchestration for debounced validation (`useJBeamValidation.js`), element selection (`useSelectionState.js`), tab lifecycle (`useTabManagement.js`), lossless AST + undo/redo editing (`useJBeamEditing.js`), off-thread VehicleIR (`useVehicleIr.js`), Systems workspace state (`useSystemsWorkspace.js`), detached viewport sync (`useViewportSync.js`), and Electron menu bindings (`useElectronMenu.js`).
- **Features & Components (`src/features/`, `src/components/`):** Workspace views, Monaco providers, Three.js viewport visualizers, inspectors, and modals.

---

## 2. Startup, Window Routing & Workspace System

1. `electron/main.cjs` acquires the single-instance lock, initializes `sharedLogger`, `sharedFeedbackStore`, `sharedCrashMonitor`, and `sharedLegalConsentStore`, registers all IPC handlers once via `registerAllIpc()`, creates the main `BrowserWindow` with `electron/preload.cjs` (`contextIsolation: true`, `nodeIntegration: false`), and loads either the Vite dev server (`http://localhost:5173`) or `dist/index.html`.
2. `src/main.jsx` installs renderer error handlers (`installRendererErrorHandlers()`) and checks `?view=` query parameters:
   - `?view=parts_library` mounts `<PartsLibraryWindow />` (dedicated donor browser window).
   - Otherwise mounts `<App />`, which checks `?view=viewport-detached` to mount `<DetachedViewportApp />` inside `<ErrorBoundary>` or the full Studio shell.
3. **Workspace Registry (`src/features/workspaces/workspaceRegistry.js`):**
   - `WORKSPACES` defines the four top-bar workspaces: **`jbeam`** (`Ctrl+Alt+1`), **`assembly`** (`Ctrl+Alt+2`), **`mechanical`** (`Ctrl+Alt+3`), and **`systems`** (`Ctrl+Alt+4`), plus **`parts_library`** (`Ctrl+Alt+5` inline or dedicated window via `Tools → Parts Library...`).
   - `FUTURE_WORKSPACE_TEMPLATES` (`gauges`, `shading`) are planned placeholder slots shown with a `Soon` badge in the UI and are not implemented.
   - `App.jsx` keeps active workspace views mounted (`visitedWorkspaces`) where appropriate so the Three.js WebGL context and Monaco editor persist cleanly across workspace switches, while unmounting `parts_library` when inactive to conserve WebGL contexts.

---

## 3. Core Data Flows

### A. Lossless JBeam Editing & Validation Flow

```mermaid
flowchart LR
  UI["3D Viewport / ElementInspector / Mechanical / Systems"] -->|Edit Action| EditHook["useJBeamEditing"]
  EditHook -->|Resolve Target Tab| TabRes["Active or Background Tab"]
  TabRes -->|Patch SJSON Token Ranges| AST["astUpdater.js (Comments & Headers Preserved)"]
  AST -->|Active Tab| Monaco["editor.executeEdits() + HistoryManager"]
  AST -->|Background Tab| TabsState["setTabs() + HistoryManager"]
  Monaco -->|onChange| ValHook["useJBeamValidation (200ms Debounce)"]
  ValHook --> Validator["jbeamValidator.js"]
  Validator --> Outputs["Monaco Markers + ProblemsPanel + 3D activeViewportParts"]
```

- `astUpdater.js` patches coordinates, `"$=..."` expressions, beams, triangles, quads, properties, renames, subdivisions, extrusions, and dyno torque tables directly in SJSON text without reformatting untouched lines.
- `HistoryManager` (`src/features/jbeam/historyManager.js`) coordinates multi-file undo/redo (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`) across code, 3D modeling, Mechanical, and Systems edits.

### B. Off-Thread VehicleIR & Compiler Domain (`src/domain/compiler/`)

- `useVehicleIr.js` invokes `compileVehicleAsync()` (`compileVehicleClient.js` → `compileVehicle.worker.js` → `compileVehicle.js` / `compileVehicleComposite.js`) to assemble active `.pc` configurations, resolve `slots`/`slots2` hierarchies, `$variables`, `$components`, and `.dae` mesh requirements (`daeResolver.js`, `meshIndex.js`) off the main thread.
- `irAdapters.js` and `liveBridgeAdapter.js` map compiled VehicleIR data into workspace-consumable structures.

### C. 3D Viewport, DAE/PBR & Detached Sync

- **`useViewportScene.js` + `JBeamViewport.jsx`:** Drives the Three.js `WebGLRenderer`, `PerspectiveCamera`/`OrthographicCamera`, `OrbitControls`, `TransformControls`, raycasting, marquee selection, DAE vertex snapping, and geometry sync via `visualizers/*` (`nodeVisualizer.js`, `beamVisualizer.js`, `surfaceVisualizer.js`, `overlayVisualizer.js`), `pressureWheelVisualizer.js`, `suspensionVisualizer.js`, `mechanismVisualizer.js`, `cogCalculator.js`, `aeroCalculator.js`, and `vehicleFrameVisualizer.js`.
- **Collada & PBR Pipeline:** `ColladaMeshManager.js`, `daeParser.js`, `dae.worker.js`, `materialsParser.js`, `ddsParser.js`, and `shadingManager.js` parse `.dae` (`Y_UP`/`Z_UP`), `materials.json` (PBR), and `.dds` textures.
- **Multi-Monitor Sync:** `createViewportSyncBridge` (`src/infrastructure/viewportSync.js`) uses `BroadcastChannel('jbeam-studio-viewport-sync')` with `window.opener.postMessage` fallback between `useViewportSync.js` (main window) and `useDetachedViewportSync.js` (detached window).

---

## 4. Major Feature Subsystems

- **Assembly (`src/features/assembly/`):** `AssemblyWorkspaceView.jsx`, `useAssemblyManager.js`, `vehicleIndexer.js`, and `assemblyResolver.js` manage `.pc` config tabs, `slots`/`slots2` trees, `$variables` tuning, paints, config diffing (`computeConfigDiff`), and on-demand BeamNG `common` parts loading.
- **Mechanical & Suspension (`src/features/mechanical/`, `src/features/powertrain/`, `src/features/suspension/`):** `MechanicalWorkspaceView.jsx`, `PowertrainDynoInteractive.jsx`, `SuspensionKinematicsPanel.jsx`, `powertrainParser.js`, and `powertrainCurves.js` provide powertrain graph authoring, interactive torque/HP dyno editing, sawtooth gearing analysis, and suspension kinematics/2-node hydro & mount placement.
- **Systems (`src/features/systems/`):** `SystemsWorkspaceView.jsx`, `SystemsViewport3D.jsx`, `systemsExtractor.js`, and `systemsAstUpdater.js` handle `triggers`/`triggers2`, `spotLights`/`pointLights`, `glowMap` switchboard testing, animated `props`, `camerasInternal`, `refNodes`, and `openables`.
- **Parts Library (`src/features/partsLibrary/`, `electron/ipc/partsLibraryIndexer.cjs`):** Scans `BeamNG.drive/content/vehicles/*.zip`, `common.zip`, and unpacked vehicle folders into a disk-cached catalog, provides category/subtype filtering (`partsFilterUtils.js`), live 3D inspection (`PartsLibraryInspector3D.jsx`), and tailoring/importing (`partImporter.js`) for single parts or slot subtrees with materials, textures, consolidated `.dae` submeshes, and Blender sync scripts.
- **BeamNG Integration & Companion GE Lua Extension:**
  - `electron/ipc/beamngHandlers.cjs` and `electron/ipc/beamngVfs.cjs` handle BeamNG install detection, `common` archive scanning/reading, `beamng.log` reading, material/asset resolution, and New Vehicle scaffolding.
  - `electron/simConnectionMain.cjs` provides the local TCP simulation bridge (`Ctrl+R` reload, node selection sync).
  - [`jbeam-studio/beamng-extension/README.md`](beamng-extension/README.md) documents the optional `jbeamStudioBridge.lua` Game Engine extension.
- **Feedback, Diagnostics & Legal Consent:**
  - Local structured JSONL logging, Crashpad monitoring, hang heartbeats, and privacy-preserving GitHub issue submission (`src/features/feedback/`, `electron/diagnostics/`, `electron/ipc/diagnosticsHandlers.cjs`) are documented in [`../docs/FEEDBACK_AND_DIAGNOSTICS.md`](../docs/FEEDBACK_AND_DIAGNOSTICS.md) and [`../feedback-backend/README.md`](../feedback-backend/README.md).
  - Versioned Privacy Policy and Terms of Use acceptance (`src/features/legal/`, `electron/legal/legalConsentStore.cjs`, `electron/ipc/legalHandlers.cjs`) gates network-connected feedback features without storing user vehicle files remotely.

---

## 5. Electron IPC Organization & Security Boundaries

`electron/preload.cjs` exposes `window.jbeamAPI` via `contextBridge.exposeInMainWorld` (`contextIsolation: true`, `nodeIntegration: false`). Rather than exposing arbitrary Node.js or filesystem primitives, IPC handlers are grouped by domain:

| IPC Group                         | Main-Process Implementation                                              | Responsibilities                                                                                                                              |
| :-------------------------------- | :----------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| **Window & App**                  | `electron/main.cjs`, `electron/menu.cjs`                                 | Frameless window controls, GPU info, relaunch, native menu push events, detached/Parts Library/docs windows                                   |
| **Files & Workspace**             | `electron/ipc/fileHandlers.cjs`                                          | Native open/save dialogs, workspace tree reading, direct file/folder CRUD, in-app `app-open-docs` window                                      |
| **BeamNG VFS & Scaffolding**      | `electron/ipc/beamngHandlers.cjs`, `electron/ipc/beamngVfs.cjs`          | Vehicle scanning, BeamNG install detection, `common` archive indexing/reads, material/asset resolution, `beamng.log`, New Vehicle creation    |
| **Parts Library**                 | `electron/ipc/partsLibraryIndexer.cjs`                                   | Catalog scanning, lazy per-vehicle part indexing, preview image & payload loading, thumbnail/texture caching                                  |
| **SimConnection**                 | `electron/simConnectionMain.cjs`                                         | TCP connect/disconnect, vehicle reload, node selection, status events                                                                         |
| **Auto-Updater & External Links** | `electron/updater.cjs`                                                   | GitHub Releases polling, streaming download, detached swap install (disabled on `process.windowsStore`), allowlisted `https://` external URLs |
| **Diagnostics & Feedback**        | `electron/ipc/diagnosticsHandlers.cjs`, `electron/diagnostics/*`         | Redacted JSONL logs, crash/hang recovery, hardware opt-in, preflight/submit/status HTTPS proxy to `feedback-backend`                          |
| **Legal Consent**                 | `electron/ipc/legalHandlers.cjs`, `electron/legal/legalConsentStore.cjs` | Versioned acceptance status, accept/decline/quit                                                                                              |

---

## 6. Testing, Linting & Build Commands

Run from `jbeam-studio/` (or with `--prefix jbeam-studio` from repo root):

```bash
# Run all Vitest unit and integration tests
npm test

# Run tests in watch mode
npm run test:watch

# Lint with ESLint and check Prettier formatting
npm run lint
npm run format:check

# Build production Vite bundle
npm run build
```

For `feedback-backend` tests (Node >= 20), run `npm run check` and `npm test` inside `feedback-backend/`.
