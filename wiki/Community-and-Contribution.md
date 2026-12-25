# Community & Contribution

Thank you for using **JBeam.editor**! Here is how to get help, share feedback, and contribute to the project.

---

## 1. Community Channels

- **Discord:** [Join the JBeam.editor Discord](https://discord.gg/znwnuWFR)
- **Reddit:** [r/jbeameditor](https://www.reddit.com/r/jbeameditor/)
- **GitHub Repository:** [JagaTheGhost/JBeam.editor](https://github.com/JagaTheGhost/JBeam.editor)

---

## 2. Reporting Bugs & Submitting Feedback

- **In-App (Recommended):** Open **Help → Feedback & Diagnostics Center...** to save a report locally or submit a duplicate-checked GitHub issue with optional redacted logs.
- **On GitHub:** [Open an Issue](https://github.com/JagaTheGhost/JBeam.editor/issues/new/choose) using the appropriate template (Bug Report, Feature Request, JBeam Parser Bug, Performance/Crash, or Question).
- **Security Vulnerabilities:** Do **not** open a public issue. Follow the private reporting process in [SECURITY.md](https://github.com/JagaTheGhost/JBeam.editor/blob/main/SECURITY.md).

---

## 3. Contributing to Development

1. Read [CONTRIBUTING.md](https://github.com/JagaTheGhost/JBeam.editor/blob/main/CONTRIBUTING.md) and [ARCHITECTURE.md](https://github.com/JagaTheGhost/JBeam.editor/blob/main/jbeam-studio/ARCHITECTURE.md).
2. Follow the [Code of Conduct](https://github.com/JagaTheGhost/JBeam.editor/blob/main/CODE_OF_CONDUCT.md).
3. Run the verification suite before opening a pull request:
   ```bash
   npm run format:check --prefix jbeam-studio
   npm run lint --prefix jbeam-studio
   npm test --prefix jbeam-studio
   npm run build --prefix jbeam-studio
   ```
