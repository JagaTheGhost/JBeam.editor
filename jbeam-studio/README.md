# JBeam Studio (`jbeam-studio`)

This directory contains the **Electron + Vite + React + Three.js + Monaco** desktop application for **JBeam.editor** (`v0.6`).

For the project overview, end-user installation options, and feature summary, see the **[root README](../README.md)** and the **[JBeam.editor Wiki](../wiki/Home.md)**.

---

## Prerequisites

- **Node.js** (v18 or newer recommended) and **npm**
- **Git**
- **Windows 10/11 (x64)** for Electron desktop packaging (`zip` / `appx`)

---

## Development Setup & Scripts

Run all commands from `jbeam-studio/` (or pass `--prefix jbeam-studio` from the repository root):

```bash
# Install dependencies (also configures Husky pre-commit hooks via prepare)
npm install

# Launch Vite dev server + Electron desktop shell (waits for port 5173)
npm start

# Run automated test suite (Vitest)
npm test
npm run test:watch

# Lint and format checks
npm run lint
npm run format:check

# Build production Vite bundle
npm run build
```

### Packaging Scripts (Windows)

```bash
# Build Vite bundle and package portable Windows x64 ZIP
npm run package:win

# Build Vite bundle and package Microsoft Store APPX
npm run package:store
```

---

## Architecture & Subsystem Documentation

- **[Architecture Reference](ARCHITECTURE.md)** — Five-layer codebase structure, Electron IPC boundaries, lossless AST editing, Three.js viewport, compiler IR, Parts Library, diagnostics, and legal consent.
- **[Contributing Guide](../CONTRIBUTING.md)** — Branching, layer rules, testing expectations, and PR workflow.
- **[Feedback & Diagnostics](../docs/FEEDBACK_AND_DIAGNOSTICS.md)** — Local logging, crash/hang monitoring, and privacy-preserving GitHub reporting.
- **[Companion GE Lua Extension](beamng-extension/README.md)** — Optional `jbeamStudioBridge.lua` extension for BeamNG.drive.
- **[Feedback Backend](../feedback-backend/README.md)** — Serverless Cloudflare Worker + D1 issue-routing backend.
- **[In-App Reference Manual](../docs/index.html)** — Source HTML for the built-in Help documentation window (bundled into `public/docs/`).

---

## License

Licensed under the **MIT License** — see [`../LICENSE`](../LICENSE).
