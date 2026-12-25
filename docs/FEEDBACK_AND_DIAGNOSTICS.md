# JBeam.editor — Feedback & Diagnostics Center Documentation

## 1. User Guide

### Opening the Feedback & Diagnostics Center
- Open **Help → Feedback & Diagnostics Center...** from the top menu bar.
- If JBeam.editor recovers from an unexpected crash, hang, or unclean shutdown, a yellow recovery banner appears at the top of the window with a **Review & Report...** button.

### Reporting Bugs, Crashes, Hangs, and Feature Requests
1. Select a **Report Category** (`Bug`, `Crash`, `Hang / Freeze`, `Runtime Error`, `Usability Difficulty`, `Feature Request`, or `General Feedback`).
2. Enter a **Short Title** (4–200 characters) and **Detailed Description** (10–8,000 characters).
3. For technical/UX categories, optionally add **Steps to Reproduce**, **Expected Behavior**, and **Actual Behavior**.
4. Optionally check **Attach sanitized diagnostic logs & environment info** (unchecked by default). You can open the **Diagnostics Preview** tab to filter by severity, uncheck individual log lines, or **Export Logs...** as JSON/JSONL.
5. Click **Review Report** to inspect the exact payload.

### Saving Locally vs. Submitting to GitHub
- **Save Locally Only:** Saves the report in your local history (`saved-locally`) without contacting GitHub.
- **Check & Submit to GitHub:**
  1. Runs a duplicate check against `JagaTheGhost/JBeam.editor`.
  2. If matching issues exist, review the candidates (open or closed) and choose **Attach to #N**, **Comment on Closed #N** (with optional regression flag), **Create New Issue Anyway**, or **Cancel & Save Locally**.
  3. On success, displays the real GitHub issue number and link.

### Handling Offline and Failed Submissions
- If you are offline, rate-limited (HTTP 429), or the backend is unreachable/times out, your report is preserved locally as `submission-failed` with its original `idempotencyKey`.
- Click **Retry Submission** in the error view or **Local History** tab. Retries reuse the same `idempotencyKey` so timed-out requests never create duplicate GitHub issues.

### Managing Privacy Settings & Local Data
- Open **Help → Feedback & Diagnostics Privacy Policy...** or **Settings → Privacy & Diagnostics** to:
  - Read the Privacy Policy.
  - Configure default diagnostic attachment preference (default: off).
  - Adjust **Diagnostic Log Retention** (2 / 5 / 10 files) and **Local Crash Dump Retention** (0 / 3 / 5 dumps).
  - Clear local logs, local crash dumps, or submitted report history (confirmation required; pending/unsent reports are preserved by default).

---

## 2. Developer Architecture

### Main / Preload / Renderer Boundaries
- **Main Process (`jbeam-studio/electron/diagnostics/`):**
  - `logger.cjs`: Structured JSONL logger under `app.getPath('userData')/logs`, 2 MB rotation, configurable retention, path/email/token redaction, re-entrancy guard.
  - `crashAndHangMonitor.cjs`: Initializes `crashReporter.start({ uploadToServer: false })` with `crashDumps` under `userData/crashDumps`, tracks `render-process-gone`, `unresponsive`/`responsive`, bounded 45s renderer heartbeat (paused when hidden or `isBusy`), and `session-state.json` clean-shutdown markers.
  - `feedbackStore.cjs`: Persists `feedback-draft.json` and `feedback-reports.json` under `userData/feedback`.
  - `distributionInfo.cjs`: Detects `microsoft-store`, `github-release`, or `development`.
- **IPC & Preload (`electron/ipc/diagnosticsHandlers.cjs`, `electron/preload.cjs`):**
  - Context isolation remains enabled (`contextIsolation: true`, `nodeIntegration: false`).
  - No filesystem paths, `.dmp` contents, or GitHub credentials are exposed to the renderer.
  - All remote backend calls (`preflight`, `submit`, `status`) execute in the main process over HTTPS (`http://localhost`/`127.0.0.1` permitted in dev only).
- **Renderer (`src/features/feedback/`, `src/infrastructure/diagnosticsLogger.js`):**
  - Captures `window` `error`, `unhandledrejection`, and React `ErrorBoundary` errors (filtering benign `ResizeObserver` and Collada missing-texture warnings).

### Report Lifecycle & State Transitions
`draft` → `saved-locally` → `submitting` → `submitted` | `submission-failed`

### Testing Commands
```bash
# Backend checks & unit tests (Node >= 20)
cd feedback-backend
npm run check
npm test

# Studio unit & integration tests, lint, and build
cd jbeam-studio
npm test
npm run lint
npm run build
```

### Packaging Considerations (Windows ZIP & MSIX)
- All writable diagnostics (`logs/`, `crashDumps/`, `diagnostics/`, `feedback/`) live under `app.getPath('userData')`, which MSIX virtualizes into `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Roaming\JBeam.editor`.
- Never write beside `process.execPath` (`WindowsApps` is read-only).
