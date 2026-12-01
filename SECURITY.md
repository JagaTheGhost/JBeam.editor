# Security Policy

## Supported Versions

JBeam.editor is currently in active beta development. Security fixes are applied to the latest `main` branch and the most recent release on [GitHub Releases](https://github.com/JagaTheGhost/JBeam.editor/releases).

| Version | Supported |
| :--- | :--- |
| `v0.4Beta` (`0.4.0`) / `main` | ✅ Supported |
| `< v0.4Beta` (`v0.1Beta` – `v0.3Beta`) | ❌ Please upgrade to the latest release |

---

## Security Scope

Because JBeam.editor is a desktop Electron application that reads and writes local mod files and communicates over local sockets, the following areas are especially relevant to security:

- **Electron Process Isolation**: `contextIsolation` and `nodeIntegration` boundaries in `jbeam-studio/electron/main.cjs` and `preload.cjs`.
- **IPC & Filesystem Access**: Path handling in `jbeam-studio/electron/ipc/` when loading `.jbeam`, `.dae`, `.pc`, or workspace directories.
- **In-App Auto-Updater**: Release asset verification, archive extraction, and elevated swap handling in `jbeam-studio/electron/updater.cjs`.
- **Live SimConnection**: Local socket communication (`127.0.0.1:64256` by default) in `jbeam-studio/electron/simConnectionMain.cjs`.
- **Untrusted `.jbeam` / `.dae` / `.pc` Files**: Parsing malformed or untrusted vehicle mod files without code execution.

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues.**

Instead, please report them privately using GitHub Security Advisories:

1. Go to **[Report a Vulnerability](https://github.com/JagaTheGhost/JBeam.editor/security/advisories/new)** on this repository.
2. Provide a clear description of the issue, affected files/versions, reproduction steps, and potential impact.

### What to Expect
- **Acknowledgment**: We aim to acknowledge receipt of your report within **72 hours**.
- **Investigation & Fix**: We will work with you to reproduce the issue, assess severity, and prepare a fix.
- **Disclosure**: Once a fix is released, we will credit reporters (if desired) in the release notes and advisory.
