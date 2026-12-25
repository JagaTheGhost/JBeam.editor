# Settings, Themes & Layout

Press `Ctrl+,` (or open Settings from the top bar) to customize **JBeam.editor**. Preferences are saved locally in `localStorage`.

---

## 1. Settings Categories

| Category                  | What You Can Configure                                                                                                                                                                                                                                                                                                                                                                  |
| :------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **3D Viewport & Shapes**  | Node/beam shape mode (`2d`/`3d`), node scale, beam thickness, triangle opacity, light intensity, grid/gizmo visibility, FOV, pixel ratio cap, render quality preset (`performance` / `balanced` / `ultra`), antialias, tone mapping (`aces` / `neutral` / `none`), default DAE opacity, projection (`perspective` / `orthographic`), camera sensitivity, default node labels, backfaces |
| **Code Editor**           | Font size, tab size, word wrap, minimap, line numbers, bracket guides, hover docs, whitespace rendering, font ligatures, smooth scrolling, auto-close brackets, active line highlight                                                                                                                                                                                                   |
| **Modeling & Physics**    | Viewport background theme, default `X-Mirror` symmetry, symmetry tolerance, default grid snap, strict validation, auto-highlight code on 3D select, auto-select mirror pair, default `nodeWeight` / `beamSpring` / `beamDamp`                                                                                                                                                           |
| **Accessibility**         | UI scale, high-contrast UI, reduced motion, always show focus rings, large hit targets                                                                                                                                                                                                                                                                                                  |
| **General & BeamNG**      | Restore workspace on startup, auto-check updates, confirm deletes, auto-load `common` parts, include `common` in slot dropdowns, default author, max recent workspaces, BeamNG folder path & `common` access permission                                                                                                                                                                 |
| **SimConnection**         | Host, port, auto-reload sim on save, poll interval (ms)                                                                                                                                                                                                                                                                                                                                 |
| **Privacy & Diagnostics** | Default diagnostic attachment preference (off by default), diagnostic log retention (`2` / `5` / `10` files), local crash dump retention (`0` / `3` / `5` dumps), and local data clearing controls                                                                                                                                                                                      |

---

## 2. 3D Viewport Background Themes

Switch the 3D scene background from the viewport **Overlays / View** menu or **Settings → Modeling & Physics**:

- **Editor Gray (`#1e2127`)** _(Default)_
- **Theme Charcoal (`#1a1a1a`)**
- **CAD Slate (`#282c34`)**
- **Pitch Black (`#0d0e11`)**

---

## 3. Panel & Multi-Monitor Layout

- **Left Sidebar (`Ctrl+B`)** & **Right Sidebar (`Ctrl+J`)**: Toggle visibility or drag dividers to resize; widths persist per session.
- **Bottom Panel (`Ctrl+\``)**: Toggle `Problems`and`BeamNG Game Log`.
- **Layout Modes (`Ctrl+\`)**: Cycle between `Split`, `Code`, and `3D` focus in the **JBeam** workspace.
- **Detached Viewport**: Pop the 3D viewport into a second monitor window with live bidirectional sync.
