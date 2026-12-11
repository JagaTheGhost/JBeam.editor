# JBeam.editor (`jbeam-studio`) — Architecture

This document describes the implemented software architecture of **JBeam.editor** (`jbeam-studio`), an Electron + Vite + React + Three.js + Monaco Studio for editing BeamNG.drive `.jbeam` files.

---

## 1. High-Level Architecture Overview

The codebase is organized into five clear layers with unidirectional dependencies:

```mermaid
flowchart TD
  Electron["Electron Main & Preload (electron/)"] -->|window.jbeamAPI IPC| Infra["Infrastructure (src/infrastructure/)"]
  App["App Composition & Hooks (src/App.jsx, src/hooks/)"] --> Infra
  App --> Features["UI Features & Viewport (src/features/, src/components/)"]
  Features --> Domain["Pure JBeam Domain (src/domain/jbeam/, features/jbeam/*)"]
  Features --> Infra
```

- **Electron (`electron/`):** Native window lifecycle, application menu, filesystem/BeamNG IPC handlers, live BeamNG simulation socket bridge, and in-app updater.
- **Infrastructure (`src/infrastructure/`):** Platform abstractions for Electron IPC vs. browser File System Access fallbacks (`fileSystem.js`), `localStorage` session persistence (`sessionStorage.js`), and cross-window viewport synchronization (`viewportSync.js`).
- **Domain (`src/domain/jbeam/` + pure parsers in `src/features/jbeam/`):** Pure JavaScript JBeam constants, SJSON parsing, lossless AST updating, validation, element classification, physics statistics, and topology analysis — with **zero** dependencies on React, Three.js, Monaco, or Electron.
- **Application Hooks (`src/hooks/`):** Stateful React orchestration extracted from `App.jsx` for validation, selection, tab management, lossless JBeam editing, detached viewport sync, and native Electron menu bindings.
- **Features & Components (`src/features/`, `src/components/`):** Focused UI panels, Monaco editor providers, and Three.js 3D viewport rendering & interaction modules.

---

## 2. Folder Structure

```text
jbeam-studio/
├── electron/
│   ├── main.cjs                     # App lifecycle, single-instance lock, BrowserWindow creation, registerAllIpc()
│   ├── menu.cjs                     # Native application menu (buildApplicationMenu)
│   ├── preload.cjs                  # Context-isolated IPC bridge (window.jbeamAPI)
│   ├── simConnectionMain.cjs        # BeamNG live simulation socket IPC handlers
│   ├── updater.cjs                  # In-app auto-update IPC handlers
│   └── ipc/
│       ├── fileHandlers.cjs         # File/folder dialogs, read/save/rename/delete/copy/move, workspace tree, docs
│       └── beamngHandlers.cjs       # Vehicle scan, BeamNG common/ scan & read, vehicle project scaffolding
│
└── src/
    ├── main.jsx                     # ReactDOM entry point (console/ResizeObserver guards)
    ├── App.jsx                      # Main layout composition, workspace/assembly coordination, panel rendering
    ├── domain/
    │   └── jbeam/
    │       ├── constants.js         # JBEAM_LANGUAGE_ID, BEAM_TYPE_COLORS, BEAM_PRESETS, NODE_PRESETS, SURFACE_PRESETS
    │       ├── elementUtils.js      # extractNodeCoords, resolveNodeType, normalizeBeamType, countVehicleElementTypes
    │       └── statsAndTopology.js  # Mass/stiffness/deform/strength stats, computeConnectedTopology
    ├── infrastructure/
    │   ├── fileSystem.js            # Electron IPC vs. Browser File System Access / Blob download fallback
    │   ├── sessionStorage.js        # localStorage persistence for tabs, active tab, workspace path, beta caution, bg
    │   └── viewportSync.js          # BroadcastChannel ('jbeam-studio-viewport-sync') + window.opener.postMessage bridge
    ├── hooks/
    │   ├── useJBeamValidation.js    # Debounced validation, background-tab node resolution, Monaco markers
    │   ├── useSelectionState.js     # Node/beam/surface/wheel/torsion/slide/mechanism/multi selection + reveal
    │   ├── useTabManagement.js      # Tab CRUD, special tabs (settings/assembly/meshes), unsaved modal, beforeunload
    │   ├── useJBeamEditing.js       # Lossless AST edits + symmetry mirroring + Monaco undo/redo
    │   ├── useViewportSync.js       # Main <-> Detached viewport state broadcasting & remote command dispatch
    │   └── useElectronMenu.js       # Native Electron menu IPC listener bindings
    ├── utils/
    │   └── appSettings.js           # Persistent user preferences (DEFAULT_APP_SETTINGS) & layout prefs
    ├── components/
    │   ├── SettingsModal.jsx        # Settings modal/tab shell
    │   ├── settings/                # SettingsControls.jsx, SettingsCategoryPanels.jsx
    │   └── ...                      # Toolbar, EditorTabs, StatusBar, Icons, UpdateBanner, CustomSelect, etc.
    └── features/
        ├── jbeam/                   # SJSON parser, astUpdater, jbeamValidator, Monaco providers, physics parsers
        ├── assembly/                # vehicleIndexer, assemblyResolver, AssemblyManager, assemblyTreeUtils, components/*
        ├── inspector/               # ElementInspector, inspectorUtils, panels/* (Node, Beam, MultiNode, Surface, Physics)
        ├── meshes/                  # DaeMeshPanel, submeshTreeUtils, meshJBeamGenerator, components/*
        ├── explorer/                # ProjectExplorer, StructureTree
        ├── mechanical/              # MechanicalWorkspace, MechanicalTree, MechanicalInspector, MechanicalBottomDock
        ├── powertrain/              # powertrainParser
        ├── problems/                # ProblemsPanel
        ├── logparser/               # logProcessor
        ├── sim/                     # simConnection
        ├── templates/               # NewVehicleModal, vehicleTemplateGenerator, daeScaffoldingGenerator
        └── viewport/
            ├── JBeamViewport.jsx    # 3D viewport orchestrator (geometry sync, overlays, camera fit/focus)
            ├── DetachedViewportApp.jsx # Secondary detached viewport window layout
            ├── viewportConstants.js # VIEWPORT_BG_PRESETS, GRID_SNAP_STEPS
            ├── visualizers.js       # Compatibility facade re-exporting domain/jbeam/* + visualizers/*
            ├── visualizers/         # nodeVisualizer, beamVisualizer, surfaceVisualizer, overlayVisualizer
            ├── hooks/               # useViewportScene, usePartIsolation, useViewportFilters, useDetachedViewportSync
            ├── components/          # ViewportHeaderBar, ViewportToolShelf, ViewportHudDrawer
            └── ...                  # ColladaMeshManager, coordinateUtils, blueprintManager, cogCalculator, aeroCalculator, etc.
```

---

## 3. Application Startup & Rendering Flow

1. `electron/main.cjs` acquires the single-instance lock, registers IPC handlers once via `registerAllIpc()`, creates the frameless `BrowserWindow` with `preload.cjs` (`contextIsolation: true`, `nodeIntegration: false`), and loads either the Vite dev server (`http://localhost:5173`) or `dist/index.html`.
2. `src/main.jsx` mounts `<App />`.
3. `src/App.jsx` checks `window.location.search` for `view=viewport-detached`:
   - If present, renders `<DetachedViewportApp />` inside `<ErrorBoundary>`.
   - Otherwise, initializes `useTabManagement`, `useJBeamValidation`, `useSelectionState`, `useJBeamEditing`, `useViewportSync`, `useElectronMenu`, workspace/assembly state, and renders the docked layout (Toolbar, ProjectExplorer/Assembly/Mechanical/DaeMesh left sidebar, Monaco Editor, `JBeamViewport`, `ElementInspector`/`StructureTree` right sidebar, Problems/Mechanical bottom dock, StatusBar).

---

## 4. JBeam Editing & Lossless AST Update Flow

```mermaid
flowchart LR
  UI["3D Viewport / ElementInspector"] -->|Edit Action| EditHook["useJBeamEditing"]
  EditHook -->|Resolve Target Tab| TabRes["resolveTabForPartOrNode (Active or Background Tab)"]
  TabRes -->|Patch SJSON Text| AST["astUpdater.js (Preserves Comments & Formatting)"]
  AST -->|Active Tab| Monaco["editor.executeEdits() + pushUndoStop()"]
  AST -->|Background Tab| TabsState["setTabs()"]
  Monaco -->|onChange| ValHook["useJBeamValidation (200ms Debounce)"]
  ValHook --> Validator["jbeamValidator.js"]
  Validator --> Markers["Monaco Markers + ProblemsPanel + 3D activeViewportParts"]
```

- **Lossless Editing:** `astUpdater.js` patches node coordinates, beams, triangles, quads, properties, renames, subdivisions, and extrusions directly in the SJSON text while preserving comments, whitespace, and inline table options.
- **Undo/Redo Parity:** Active-tab edits go through `editor.executeEdits(source, ...)` + `pushUndoStop()` so `Ctrl+Z` / `Ctrl+Y` seamlessly undoes both 3D viewport edits and text edits.

---

## 5. Viewport Rendering & Interaction Flow

- **`useViewportScene`:** Initializes the Three.js `WebGLRenderer`, `PerspectiveCamera`/`OrthographicCamera`, `OrbitControls`, `TransformControls`, raycaster, pointer/marquee/creation listeners, DAE magnetic vertex snapping, and the `requestAnimationFrame` loop with `ResizeObserver` and disposal cleanup.
- **`JBeamViewport` Geometry Sync:** React `useEffect`s rebuild Three.js groups via `visualizers/*` (`nodeVisualizer`, `beamVisualizer`, `surfaceVisualizer`, `overlayVisualizer`), `pressureWheelVisualizer`, `suspensionVisualizer`, `mechanismVisualizer`, `cogCalculator`, `aeroCalculator`, `vehicleFrameVisualizer`, and `blueprintManager` whenever `jbeamParts`, selection, `usePartIsolation`, or `useViewportFilters` change.
- **UI Overlays:** `ViewportHeaderBar`, `ViewportToolShelf`, `ViewportHudDrawer`, and `BlenderOrientationGizmo` provide tool switching, 3-level Part/Family/Flexbody isolation, element-type filtering, heatmaps, crash-zone soloing, and DAE mesh controls.

---

## 6. Main & Detached Viewport Synchronization

```mermaid
sequenceDiagram
  participant Main as App.jsx (useViewportSync)
  participant Bridge as viewportSync.js (BroadcastChannel + postMessage)
  participant Detached as DetachedViewportApp (useDetachedViewportSync)

  Detached->>Bridge: REQUEST_SYNC (mount + 150ms retry)
  Bridge->>Main: REQUEST_SYNC
  Main->>Bridge: SYNC_ALL (parts, selection, assembly, DAE, settings)
  Bridge->>Detached: SYNC_ALL
  Main->>Bridge: SYNC_SELECTION (on cursor/selection change)
  Detached->>Bridge: SELECT_NODE / COMMIT_NODE_MOVE / ADD_BEAM / ...
  Bridge->>Main: Dispatch via actionHandlersRef
  Main->>Bridge: REATTACH (on dock/close)
```

- Both windows communicate via `createViewportSyncBridge` (`BroadcastChannel('jbeam-studio-viewport-sync')` with `window.opener.postMessage` fallback).
- `useViewportSync` keeps `syncStateRef` and `actionHandlersRef` fresh on every render so the channel subscription mounts once without stale closures.

---

## 7. Electron Main / Preload / Renderer IPC

`electron/preload.cjs` exposes `window.jbeamAPI` via `contextBridge.exposeInMainWorld` with **33** IPC channels:

| Domain               | Module                            | Channels                                                                                                                                                                                                                                 |
| -------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Window Controls      | `electron/main.cjs`               | `window-minimize`, `window-maximize`, `window-close`, `window-is-maximized`                                                                                                                                                              |
| File & Dialogs       | `electron/ipc/fileHandlers.cjs`   | `dialog-open-file`, `dialog-open-dae`, `dialog-open-folder`, `dialog-save-file`, `workspace-read-tree`, `file-read`, `file-save-direct`, `folder-create-direct`, `file-rename`, `file-delete`, `file-copy`, `file-move`, `app-open-docs` |
| BeamNG & Scaffolding | `electron/ipc/beamngHandlers.cjs` | `workspace-scan-vehicle`, `beamng-pick-folder`, `beamng-scan-common`, `beamng-read-common-files`, `beamng-read-common-daes-exact`, `workspace-create-vehicle`                                                                            |
| Live Sim Socket      | `electron/simConnectionMain.cjs`  | `sim-connect`, `sim-disconnect`, `sim-reload-vehicle`, `sim-select-nodes`, `sim-get-status`, `sim-sync`                                                                                                                                  |
| Auto-Updater         | `electron/updater.cjs`            | `app-check-for-updates`, `app-download-update`, `app-install-update`, `app-open-external`                                                                                                                                                |

Main-to-renderer push events (`menu-*`, `detached-viewport-closed`, `sim-status-change`, `app-update-available`, `app-update-progress`) are subscribed through `preload.cjs` and cleaned up via returned unsubscribe functions (`useElectronMenu.js`).

---

## 8. Persistence & Workspace Restoration

- **`src/utils/appSettings.js`:** Manages user preferences (`DEFAULT_APP_SETTINGS`, clamped numeric bounds, layout prefs `leftTab`, sidebar widths/open states).
- **`src/infrastructure/sessionStorage.js`:** Persists open tabs (`jbeam_studio_open_tabs`), active tab (`jbeam_studio_active_tab_id`), workspace path (`jbeam_studio_workspace_path`), beta caution suppression (`jbeam_beta_caution_suppressed_version`), and viewport background preset (`jbeam_viewport_bg`).
- On startup, `App.jsx` restores the saved workspace folder and re-reads open tab contents from disk via Electron IPC when available.

---

## 9. Where to Add New Features

- **New JBeam table parser, validator rule, or AST edit:** `src/features/jbeam/` (pure JS) and `src/domain/jbeam/` for shared constants/element helpers; add tests in `test/`.
- **New 3D overlay or visualizer:** `src/features/viewport/` (Three.js builder) wired into `JBeamViewport.jsx` geometry sync.
- **New Inspector section:** `src/features/inspector/panels/` and dispatch in `ElementInspector.jsx`.
- **New App setting:** `DEFAULT_APP_SETTINGS` in `src/utils/appSettings.js`, `CATEGORY_KEYS` in `src/components/settings/SettingsControls.jsx`, and UI row in `src/components/settings/SettingsCategoryPanels.jsx`.
- **New Electron native capability:** Add handler in `electron/ipc/*.cjs`, expose explicitly in `electron/preload.cjs`, and wrap in `src/infrastructure/fileSystem.js` (or a dedicated infrastructure module).
