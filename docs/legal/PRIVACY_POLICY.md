# Privacy Policy — JBeam.editor

**Effective Date:** December 22, 2026  
**Last Updated:** December 22, 2026  

> **Developer-Authored Draft Notice:** This Privacy Policy is an initial developer-authored document describing JBeam.editor's actual technical behavior. It is not a substitute for qualified legal advice.

---

## 1. Project Identity & Privacy Contact

- **Application:** JBeam.editor
- **Repository:** https://github.com/JagaTheGhost/JBeam.editor
- **Maintainer / Individual Operator:** Jagadeeswaran A (`JagaTheGhost`), based in India
- **Privacy Contact Email:** [jbeameditor.contact@gmail.com](mailto:jbeameditor.contact@gmail.com)

---

## 2. Core Privacy Principle: Local-First Desktop Architecture

JBeam.editor is a **local-first desktop application**. Your vehicle mods, `.jbeam` files, `.dae` 3D models, `.pc` configurations, workspace directories, and project assets are processed locally on your device. JBeam.editor does **not** run background telemetry, analytics trackers, or silent crash-dump uploads.

---

## 3. Information Processed Locally on Your Device

When you run JBeam.editor, the following information is created or stored locally on your machine (under Electron's `app.getPath('userData')`, browser/renderer `localStorage`, or Windows user registry):

1. **Application & Runtime Context:** Application version, distribution channel (`microsoft-store`, `github-release`, or `development`), Electron/Chromium/Node.js versions, OS platform, OS release, and CPU architecture.
2. **Diagnostic Logs (`userData/logs/`):** Structured JSONL runtime logs (warnings, errors, lifecycle events, and redacted stack traces).
3. **Crash & Hang Metadata (`userData/diagnostics/`, `userData/crashDumps/`):**
   - `session-state.json` (active session vs. clean-shutdown marker for crash recovery).
   - `incidents.json` (crash/hang/unexpected-shutdown summaries, timestamps, exit codes, and durations).
   - Native Crashpad `.dmp` files configured with `uploadToServer: false` (stored locally only and **never** uploaded).
4. **Feedback Drafts & Local Report History (`userData/feedback/`):** Unsent drafts (`feedback-draft.json`) and locally saved or submitted report history (`feedback-reports.json`).
5. **Local Preferences & Workspace State (`localStorage`):** UI layout, editor settings, recent/open tabs, workspace path, Beta notice suppression, and BeamNG.drive common-parts permission state.
6. **Windows GPU Preference Registry Entry (`HKCU\Software\Microsoft\DirectX\UserGpuPreferences`):** On Windows, JBeam.editor sets a per-user DirectX GPU preference (`GpuPreference=2;`) for its executable path to prioritize discrete GPU acceleration for 3D rendering.
7. **Self-Hosted Fonts:** All UI fonts (`IBM Plex Mono`, `Rajdhani`, `Saira`) are self-hosted locally inside the application bundle (`public/fonts/`). No external font CDN requests are made on launch.

---

## 4. Diagnostic Redaction and Its Limitations

Before diagnostic logs or feedback drafts are written or submitted, JBeam.editor applies client-side and server-side redaction to mask:
- Windows user-profile paths (`C:\Users\<name>\...` → `C:\Users\<USER>\...`)
- Non-profile Windows drive paths (e.g., `D:\Projects\...\file.jbeam` → `D:\<PATH>\file.jbeam`)
- UNC and network share paths (`\\server\share\...\file` and `smb://...`)
- macOS and Linux home and system paths (`/Users/<name>/...`, `/home/<name>/...`, `/mnt/...`, `/tmp/...`, etc.)
- Email addresses, Bearer tokens, GitHub personal access tokens, and the current OS username (where 3+ characters)

**Important Limitation:** Automated pattern-based redaction is a best-effort safeguard and **cannot guarantee** that every potentially identifying path, custom vehicle/mod name, or string you type into a report will be removed. Always review your report and diagnostic preview before submitting.

---

## 5. Feedback Submission, Preflight Duplicate Check & Public GitHub Issues

Network transmission for feedback occurs **only** when you explicitly initiate it in the **Feedback & Diagnostics Center**:

1. **Save Locally Only:** Stores your report on your device with zero network requests.
2. **Preflight Duplicate Check (Before Final Issue Creation):** Clicking **Check & Submit to GitHub** first transmits your report draft (category, title, description, optional reproduction steps, expected/actual behavior, app version, distribution channel) and—**only if you checked "Attach sanitized diagnostic logs & environment info"**—your selected redacted diagnostic entries and environment context to the JBeam.editor feedback backend (`POST /api/v1/reports/preflight`), which queries GitHub's issue search API to check for existing duplicates. Optional hardware specifications are not transmitted during preflight duplicate checks. You are shown a preflight disclosure in the Review step before this request is sent.
3. **Optional Hardware Specifications:** You may separately opt in (unchecked by default) via **Include Hardware Specifications** to attach only four normalized hardware fields—**CPU model**, **GPU model**, **total physical RAM**, and **dedicated GPU VRAM** (when reliably detectable, otherwise `Unknown`)—to help investigate compatibility, rendering, performance, and hardware-related problems. Hardware detection runs only when you enable this option, is previewed before submission, and is omitted unless you explicitly opt in.
4. **Final Submission (`POST /api/v1/reports/submit`):** If you confirm submission, the feedback backend authenticates via a **GitHub App** (with `Issues: Read and write` permission scoped to `JagaTheGhost/JBeam.editor`) and creates a **new public GitHub issue** or posts a **public comment** on the selected issue.
5. **Public Visibility Warning:** Issues and comments created in `https://github.com/JagaTheGhost/JBeam.editor` are **publicly visible** to anyone on the internet. Do not include secrets, passwords, private keys, personal contact details, or confidential files in your feedback.

---

## 6. Feedback Backend Processing (Cloudflare Workers & D1)

The JBeam.editor feedback backend runs on **Cloudflare Workers** and **Cloudflare D1**:
- **HTTPS Enforcement:** Production endpoints require HTTPS.
- **Rate Limiting:** Incoming `cf-connecting-ip` headers are hashed with SHA-256 (truncated to 16 hex characters) to enforce per-window rate limits (`rate_limits` table). Raw IP addresses are not stored in D1.
- **Idempotency & Deduplication:** An `idempotency_key`, submission status, target/created GitHub issue number/URL, and normalized error fingerprints (`fingerprints`, `fingerprint_associations`) are stored in D1 to prevent duplicate issue creation on retries.

---

## 7. Automatic Update Checks & External Links

- **GitHub Releases Update Check:** In non-Microsoft Store builds, JBeam.editor automatically checks `https://api.github.com/repos/JagaTheGhost/JBeam.editor/releases` shortly after launch and when you click **Check for Updates...**. GitHub receives standard HTTP request metadata (such as IP address and `User-Agent: JBeam.editor-App`).
- **Microsoft Store Builds:** Updates are managed by the Microsoft Store (`process.windowsStore`), and the in-app GitHub updater is disabled.
- **External Links:** Links opened from the application (`app-open-external`) are restricted to `https://` URLs on approved domains (GitHub, Microsoft Store, BeamNG documentation, Discord, Reddit).

---

## 8. Data Retention and Deletion

Retention periods and deletion controls are detailed in [DATA_RETENTION.md](DATA_RETENTION.md). In summary:
- **Local Controls:** In **Settings → Privacy & Diagnostics**, you can configure log retention (`2` / `5` / `10` files), crash dump retention (`0` / `3` / `5` dumps), and delete local diagnostic logs, local crash dumps, acknowledged crash/hang incidents (preserving active-session recovery), and submitted feedback history.
- **Backend Cleanup:** A scheduled Cloudflare Worker job (`0 3 * * *` UTC) purges expired `rate_limits`, aged `idempotency_records`, and old `fingerprint_associations`.
- **Public GitHub Issues:** Issues and comments posted to GitHub remain public unless edited or deleted by the repository maintainer or GitHub.

---

## 9. Third-Party Service Providers

When you use network-connected features, data is processed by:
- **Cloudflare, Inc.** (Cloudflare Workers & D1 — feedback routing, rate limiting, idempotency, and duplicate detection)
- **GitHub, Inc.** (Public issue hosting, issue search, and release distribution)
- **Microsoft Corporation** (Microsoft Store distribution and updates, if installed via Microsoft Store)

Each provider processes standard network transport metadata (such as IP addresses and TLS connection metadata) under its own privacy policy.

---

## 10. Security Practices

- Electron `contextIsolation: true` and `nodeIntegration: false` are enforced; no GitHub App credentials or private keys are shipped in the desktop application.
- Feedback backend communication uses HTTPS with server-side payload size limits (`128 KB`), schema validation, and allowlisted labels.
- Security vulnerabilities should be reported privately per [SECURITY.md](../../SECURITY.md).

---

## 11. Children's Privacy

JBeam.editor is a technical vehicle-modding development tool not directed at children. The maintainer does not knowingly collect personal information from children. If you believe a child has submitted personal information through a public feedback report, please contact [jbeameditor.contact@gmail.com](mailto:jbeameditor.contact@gmail.com) so it can be reviewed and removed where feasible.

---

## 12. User Privacy Rights & Indian / International Legal Context

- **Maintainer Jurisdiction (India):** The maintainer is an individual developer based in India. Under India's **Digital Personal Data Protection Act, 2023** (No. 22 of 2023) and **Digital Personal Data Protection Rules, 2025**, the Ministry of Electronics and Information Technology (MeitY) issued Gazette notifications **G.S.R. 843(E)** (Act commencement) and **G.S.R. 846(E)** (Rules) dated **13 November 2025** (with public announcement / Press Information Bureau release on **14 November 2025**, and technical corrigendum **G.S.R. 892(E)** dated **10 December 2025**). Measured from the 13 November 2025 Gazette notification date, commencement is staggered as follows:
  - **In force from 13 November 2025:** DPDP Act Sections 1(2), 2, 18–26 (Data Protection Board of India), 35, 38–43, 44(1), and 44(3); DPDP Rules 1, 2, and 17–21.
  - **In force from 13 November 2026 (1 year):** DPDP Act Sections 6(9) and 27(1)(d); DPDP Rule 4 (Consent Managers).
  - **Scheduled for 13 May 2027 (18 months — NOT yet in force as of December 22, 2026):** DPDP Act Sections 3–5, 6(1)–(8) and (10), 7–10 (Data Fiduciary duties, security safeguards, and breach notification), 11–17 (Data Principal rights including access, correction, erasure, and grievance redressal), 27 (except 27(1)(d)), 28–34, 36–37, and 44(2); DPDP Rules 3, 5–16, 22, and 23.
  - Existing provisions of India's **Information Technology Act, 2000** (including Section 43A and the SPDI Rules, 2011, until omitted upon DPDP Act Section 44(2) commencement) remain relevant where applicable.
- **Requests & Inquiries:** Regardless of your jurisdiction (India, EEA/UK, US, or elsewhere), you may contact [jbeameditor.contact@gmail.com](mailto:jbeameditor.contact@gmail.com) to ask questions about data processed by the feedback backend or to request redaction/deletion of personal data you inadvertently submitted in a GitHub issue.

---

## 13. Changes to This Policy

Updates to this Privacy Policy will be published in `docs/legal/PRIVACY_POLICY.md` in the repository with an updated **Last Updated** date.
