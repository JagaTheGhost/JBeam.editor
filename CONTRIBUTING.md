# Contributing to JBeam.editor

Thank you for your interest in contributing to **JBeam.editor**! Whether you are fixing a bug, improving documentation, adding BeamNG `.jbeam` diagnostics, or building new 3D viewport tools, your contributions are welcome.

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md) and [Contributor Guidelines](docs/legal/CONTRIBUTOR_GUIDELINES.md).

> **Licensing Note:** Contributors retain copyright over their contributions and submit them under the repository's [MIT License](LICENSE). Do not submit private keys, credentials, or proprietary assets without permission. For contribution enquiries, contact [jbeameditor.contact@gmail.com](mailto:jbeameditor.contact@gmail.com).

---

## Repository Structure

```text
JBeam.editor/
├── jbeam-studio/           # Main Electron + Vite + React + Three.js + Monaco application
│   ├── electron/           # Electron main process, preload bridge, IPC handlers, updater
│   ├── src/                # React UI, domain logic, hooks, and 3D viewport
│   ├── test/               # Automated Node.js test suite
│   └── ARCHITECTURE.md     # Detailed 5-layer architecture reference
├── docs/                   # Reference manual (Markdown + interactive HTML)
├── wiki/                   # GitHub Wiki source pages
└── sample-project/         # Sample BeamNG vehicle files for testing
```

---

## Development Setup

### Prerequisites
- **Node.js** (v18 or newer recommended) and **npm**
- **Git**

### Local Development
```bash
git clone https://github.com/JagaTheGhost/JBeam.editor.git
cd JBeam.editor/jbeam-studio
npm install
npm start
```

`npm start` launches the Vite dev server and starts the Electron desktop shell once port `5173` is ready.

### Running Tests, Linting & Building
Always run linting, formatting, the automated test suite, and production build before opening a pull request (GitHub Actions CI runs these checks on every PR):

```bash
# Run all automated tests (Vitest)
npm test --prefix jbeam-studio

# Run tests in watch mode while developing
npm run test:watch --prefix jbeam-studio

# Lint code with ESLint
npm run lint --prefix jbeam-studio

# Format code with Prettier (or check formatting)
npm run format --prefix jbeam-studio
npm run format:check --prefix jbeam-studio

# Build the Vite frontend bundle
npm run build --prefix jbeam-studio
```

A Husky `pre-commit` hook automatically runs `lint-staged` (ESLint + Prettier) on staged files when you commit.

---

## Architecture & Engineering Guidelines

Please review [`jbeam-studio/ARCHITECTURE.md`](jbeam-studio/ARCHITECTURE.md) before making structural changes:

1. **Preserve Layer Boundaries**:
   - `src/domain/jbeam/` and pure parsers in `src/features/jbeam/` must remain pure JavaScript with **zero** dependencies on React, Three.js, Monaco, or Electron.
   - All Electron IPC calls must go through `electron/preload.cjs` (`window.jbeamAPI`) and `src/infrastructure/fileSystem.js`.
2. **Lossless AST Editing**:
   - JBeam.editor's core guarantee is lossless `.jbeam` editing. Any 3D or inspector mutation written back to source must modify only the targeted AST ranges (`astUpdater.js`), preserving comments (`//`, `/* ... */`), formatting, and table headers.
3. **Add or Update Tests**:
   - New parsers, validators, AST transformations, or domain helpers should include unit tests in `jbeam-studio/test/` (as `*.spec.js` using Vitest `describe`/`it`, or `*.test.js` exporting `run*Tests()`). Vitest automatically discovers both.
4. **Update Documentation**:
   - If you add user-facing features, settings, or keyboard shortcuts, update `README.md`, `CHANGELOG.md`, and the relevant pages in `docs/` or `wiki/`.

---

## Submitting Changes

1. **Fork & Short-Lived Branch**: Always create a short-lived, task-specific branch from `main` using a clear prefix—avoid long-lived category branches:
   - `feat/` — new features or capabilities (e.g., `feat/beam-diagnostics`)
   - `fix/` — bug fixes (e.g., `fix/pressurewheels-offset`)
   - `perf/` — performance optimizations (e.g., `perf/workspace-keepalive`)
   - `ui/` — UI/UX and styling improvements (e.g., `ui/inspector-layout`)
   - `refactor/` — code structure & maintainability (e.g., `refactor/viewport-hooks`)
2. **Keep PRs Focused**: Submit one logical change per pull request so reviews stay fast and merge conflicts stay minimal.
3. **Verify Locally**: Ensure `npm run format:check --prefix jbeam-studio`, `npm run lint --prefix jbeam-studio`, `npm test --prefix jbeam-studio`, and `npm run build --prefix jbeam-studio` pass with zero errors.
4. **Open a Pull Request**: Use a Conventional Commit PR title (`feat: ...`, `fix: ...`, `perf: ...`, `ui: ...`, `refactor: ...`) and fill out the [Pull Request Template](.github/PULL_REQUEST_TEMPLATE.md) with a clear summary, testing notes, and screenshots if UI changed. PRs are squash-merged into `main` and the branch is deleted after merge.

---

## Reporting Bugs & Requesting Features

- **Bug Reports**: Use the [Bug Report](.github/ISSUE_TEMPLATE/bug_report.yml) template and include your app version, OS, steps to reproduce, and any relevant `.jbeam` snippet or console output.
- **Feature Requests**: Use the [Feature Request](.github/ISSUE_TEMPLATE/feature_request.yml) template to describe the modding workflow problem and proposed solution.
- **Security Issues**: Do **not** open a public issue for security vulnerabilities. See [SECURITY.md](SECURITY.md) instead.
