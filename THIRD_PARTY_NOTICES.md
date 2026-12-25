# Third-Party Notices — JBeam.editor

This document lists third-party open-source libraries, adapted source code, bundled fonts, and governance templates used or redistributed by **JBeam.editor** (`https://github.com/JagaTheGhost/JBeam.editor`). Each component remains subject to its own license and copyright notice.

---

## 1. Adapted / Reused Source Code

### BeamNG SJSON Parser & Table Schema
- **Files:**
  - `jbeam-studio/src/features/jbeam/sjsonParser.js`
  - `jbeam-studio/src/features/jbeam/tableSchema.js`
- **License:** MIT License
- **Copyright Notice:** `Copyright (c) BeamNG GmbH under MIT License.`
- **Attribution Note:** Original copyright and MIT permission notices are preserved in the source file headers and below:

```text
MIT License

Copyright (c) BeamNG GmbH

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. Production & Runtime Libraries (`jbeam-studio`)

Verified against `jbeam-studio/package.json`, `jbeam-studio/package-lock.json`, and each package's `LICENSE` file:

| Package | Version | License | Copyright Holder | Reference |
| :--- | :--- | :--- | :--- | :--- |
| `react` | `18.3.1` | MIT | Facebook, Inc. and its affiliates | https://github.com/facebook/react/blob/main/LICENSE |
| `react-dom` | `18.3.1` | MIT | Facebook, Inc. and its affiliates | https://github.com/facebook/react/blob/main/LICENSE |
| `three` | `0.160.1` | MIT | `2010-2023 three.js authors` | https://github.com/mrdoob/three.js/blob/dev/LICENSE |
| `monaco-editor` | `0.52.2` | MIT | `2016 - present Microsoft Corporation` | https://github.com/microsoft/monaco-editor/blob/main/LICENSE.txt |
| `@monaco-editor/react` | `4.7.0` | MIT | `2018 Suren Atoyan` | https://github.com/suren-atoyan/monaco-react/blob/master/LICENSE |
| `electron` | `34.5.8` | MIT | Electron contributors; `2013-2020 GitHub Inc.` | https://github.com/electron/electron/blob/main/LICENSE |
| Chromium (bundled via Electron) | Bundled | Multiple (BSD, MIT, Apache-2.0, LGPL, etc.) | The Chromium Authors | Bundled in `LICENSES.chromium.html` in binary releases |

- Binary distributions of JBeam.editor include `LICENSE.electron.txt` and `LICENSES.chromium.html` alongside the executable.
- `feedback-backend` (`jbeam-editor-feedback-backend`) uses Node.js / Cloudflare Workers Web APIs with zero external npm runtime dependencies.
- Transitive npm dependencies recorded in `jbeam-studio/package-lock.json` are predominantly licensed under `MIT`, `ISC`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `BlueOak-1.0.0`, `Python-2.0`, and `0BSD` (with development-only tooling packages including `CC-BY-4.0` for `caniuse-lite`, `WTFPL` / `WTFPL OR ISC` / `WTFPL OR MIT` for filename/UTF-8 helpers, and `MIT OR CC0-1.0` for `type-fest`).

---

## 3. Bundled Self-Hosted Fonts (`jbeam-studio/public/fonts/`)

JBeam.editor self-hosts the following font files locally (`.woff2` Latin subsets) so the application operates offline without external font requests:

| Font Family | Weights Bundled | License | Copyright / Foundry | Source |
| :--- | :--- | :--- | :--- | :--- |
| **IBM Plex Mono** | `400`, `500`, `600` | SIL Open Font License 1.1 | `Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"` | https://github.com/IBM/plex |
| **Rajdhani** | `500`, `600`, `700` | SIL Open Font License 1.1 | Indian Type Foundry | https://github.com/itfoundry/rajdhani |
| **Saira** | `400`, `500`, `600` | SIL Open Font License 1.1 | Omnibus-Type | https://github.com/Omnibus-Type/Saira |

### SIL Open Font License, Version 1.1 (Summary & Reference)
- Full license text: https://openfontlicense.org/open-font-license-official-text/
- The Font Software is licensed under the SIL Open Font License, Version 1.1. The fonts may be used, studied, modified, and redistributed freely provided they are not sold by themselves, copyright and license notices are retained, and any Reserved Font Names are respected.

---

## 4. Governance Templates

- **Code of Conduct** ([CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)): Adapted from the [Contributor Covenant](https://www.contributor-covenant.org), version 2.1 ([v2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct.html)), with enforcement guidelines inspired by Mozilla's code of conduct enforcement guidelines.

---

For attribution questions or corrections, contact [jbeameditor.contact@gmail.com](mailto:jbeameditor.contact@gmail.com).
