# Accessibility Statement

## Our Commitment

**JBeam.editor** aims to be usable by as many BeamNG.drive modders, vehicle designers, and engineers as possible. While the application combines a code editor with a real-time 3D WebGL viewport, we strive to support keyboard-driven workflows, clear visual hierarchy, and customizable display preferences.

---

## Supported Environments

- **Operating System**: Windows 10 / Windows 11 (x64) desktop builds via Electron, or modern Chromium-based browsers when running the Vite frontend directly.
- **Input Methods**: Mouse/trackpad, keyboard shortcuts, and dual-monitor detached viewport workflows.

---

## Built-In Accessibility & Usability Features

- **Keyboard Navigation & Shortcuts**:
  - Global file operations (`Ctrl+S`, `Ctrl+O`, `Ctrl+B`), 3D camera presets (`Numpad 1/3/5/7/9`), selection and topology focus (`V`, `B`, `Alt+F`, `Delete`), and modeling actions (`E`, `F`, `W`).
  - `Escape` closes modal dialogs such as Settings and Wizards.
  - Full keyboard event forwarding from the Detached Viewport window to the main application.
- **Customizable Editor & Viewport Display** (`Settings`):
  - Adjustable Monaco editor font size, tab size, word wrap, line numbers, whitespace rendering, and smooth scrolling.
  - Adjustable 3D node scale, beam thickness, 2D vs. 3D node/beam shapes, camera sensitivity, FOV, and viewport background themes (`Editor Gray`, `Theme Charcoal`, `CAD Slate`, `Pitch Black`).
- **Clear Semantic Feedback**:
  - Consistent dark-mode contrast tokens (`src/styles/tokens.css`).
  - Distinct severity indicators (`Errors`, `Warnings`, `Notices`) with text labels and icons in the Problems panel, rather than relying on color alone.
  - Custom viewport-clamped tooltips (`GlobalTooltip`) with consistent placement and zero overlapping OS popups.

---

## Known Limitations

- **3D WebGL Canvas (`Three.js`)**: Direct 3D viewport manipulation (raycast picking, drag gizmos, orbit/pan/zoom) currently relies primarily on pointer interaction and keyboard shortcuts rather than full screen-reader spatial narration.
- **Code Editor (`Monaco`)**: Uses upstream Monaco Editor accessibility support; some custom JBeam hover widgets and floating 3D HUD overlays may have limited ARIA coverage.
- **Color-Coded Physics Modes**: Physics Type, Crash Zones, and Heatmaps use color palettes to distinguish categories; while node/beam inspector cards and Structure Tree text labels provide non-color equivalents, color-blindness presets are not yet built in.

---

## Reporting Accessibility Barriers

If you encounter an accessibility barrier or have suggestions to improve keyboard navigation, screen-reader labels, focus management, or visual contrast:

- Open an issue using the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.yml) or [Feature Request](.github/ISSUE_TEMPLATE/feature_request.yml) template and include **"Accessibility"** in the title.
- Describe your OS/assistive technology setup, the workflow affected, and how we can improve it.
