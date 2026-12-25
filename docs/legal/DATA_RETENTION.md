# Data Retention & Deletion Policy — JBeam.editor

**Effective Date:** December 22, 2026  
**Last Updated:** December 22, 2026  

> **Developer-Authored Draft Notice:** This document describes the exact retention, rotation, and deletion behavior implemented in JBeam.editor and `feedback-backend`. It does not promise deletion beyond what the technical implementation and third-party providers support.

---

## 1. Local Desktop Data (`jbeam-studio`)

All local diagnostic and feedback files are stored under Electron's `app.getPath('userData')` (which Microsoft Store MSIX packages virtualize under `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Roaming\JBeam.editor`) or renderer `localStorage`:

| Data Store | Location | Retention Limit / Rule | User Deletion Control |
| :--- | :--- | :--- | :--- |
| **Diagnostic Logs** | `userData/logs/jbeam-editor*.jsonl` | Rotated at **2 MB** per file; retains **5** rotated files by default (configurable in Settings: `2`, `5`, or `10` files). | **Settings → Privacy & Diagnostics → Clear Logs...** (`diagnostics-clear-logs`). |
| **Native Crash Dumps** | `userData/crashDumps/*.dmp` | Retains up to **5** `.dmp` files by default (configurable in Settings: `0`, `3`, or `5` dumps); oldest pruned automatically. Never uploaded. | **Settings → Privacy & Diagnostics → Clear Dumps...** (`diagnostics-clear-crash-dumps`). |
| **Crash & Hang Incidents** | `userData/diagnostics/incidents.json` | Capped at **20** most recent incident records. | **Settings → Privacy & Diagnostics → Clear Incidents...** (`diagnostics-clear-incidents`). Deletes acknowledged incidents while preserving `session-state.json` and any unacknowledged active-session recovery incident. |
| **Session Recovery Marker** | `userData/diagnostics/session-state.json` | Overwritten on each launch and clean shutdown. | Automatically overwritten; not deleted by incident cleanup so crash recovery remains functional. |
| **Feedback Draft** | `userData/feedback/feedback-draft.json` | Single active draft; cleared automatically when saved as a report. | **Discard Draft** in Feedback Center or manual file deletion. |
| **Local Feedback History** | `userData/feedback/feedback-reports.json` | Capped at **100** most recent reports. | **Settings → Privacy & Diagnostics → Clear History...** (`feedback-clear-reports`). Deletes `submitted` reports while preserving `saved-locally` / `submission-failed` pending reports by default. |
| **App Settings & Layout** | `localStorage` (`jbeam_editor_settings`, `jbeam_editor_layout`, `jbeam_beta_caution_suppressed_version`, session keys) | Retained until changed, reset, or app data cleared. | Reset buttons in **Settings** or clearing app data. |
| **Windows GPU Preference** | `HKCU\Software\Microsoft\DirectX\UserGpuPreferences` | Retained in Windows user registry for `process.execPath`. | Windows Graphics Settings or Registry Editor. |

---

## 2. Feedback Backend Data (`feedback-backend` — Cloudflare D1)

A scheduled Cloudflare Worker job runs daily at **`03:00 UTC`** (`0 3 * * *`) via `cleanupExpiredRecords` in `feedback-backend/src/worker.mjs` to purge expired records from Cloudflare D1 (`jbeam-feedback-db`):

| D1 Table | Stored Fields | Retention Period | Cleanup Behavior |
| :--- | :--- | :--- | :--- |
| **`rate_limits`** | `bucket_key` (truncated SHA-256 of `cf-connecting-ip`), `count`, `window_start` | **Active rate-limit window only** (`RATE_LIMIT_WINDOW_SEC`, default **900 seconds / 15 minutes**). | Deleted once `window_start < nowSec - windowSec`. |
| **`idempotency_records`** | `idempotency_key`, `status`, `action`, `target_issue_number`, `issue_number`, `issue_url`, timestamps | **`submitted`:** **30 days**<br>**`failed`:** **7 days**<br>**`in_progress`:** **60 minutes** | Deleted after the applicable period so active retries remain idempotent without indefinite storage. |
| **`fingerprint_associations`** | `fingerprint`, `algo_version`, `issue_number`, `action`, `idempotency_key`, `created_at` | **90 days** (provided the corresponding `idempotency_key` is no longer active in `idempotency_records`). | Purged after 90 days when no longer linked to an active idempotency record. |
| **`fingerprints`** | `fingerprint`, `algo_version`, `category`, `issue_number`, `issue_url`, `issue_title`, `issue_state`, timestamps | **Retained** for duplicate-issue detection across releases. | Contains normalized error signatures and public GitHub issue metadata (no raw user paths or IPs). |

**Cleanup Failure Behavior:** D1 cleanup errors are caught and logged without interrupting feedback submission endpoints.

---

## 3. GitHub & Third-Party Provider Limitations

- **Public GitHub Issues:** Once a feedback report is submitted to `https://github.com/JagaTheGhost/JBeam.editor`, the issue title, body, and any opted-in diagnostic excerpts become part of a **public GitHub repository**.
- **Third-Party Infrastructure & Backups:** Cloudflare (Workers/D1) and GitHub (REST API/Issues/Releases) may retain standard network logs, edge caches, or disaster-recovery backups according to their own retention policies, which are outside the maintainer's direct control.
- **Deletion Requests:** To request redaction or removal of personal information inadvertently included in a public GitHub issue, contact [jbeameditor.contact@gmail.com](mailto:jbeameditor.contact@gmail.com) with the issue number.
