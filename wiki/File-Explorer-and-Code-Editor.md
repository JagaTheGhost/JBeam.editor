# File Explorer & Code Editor

## 1. Project File Explorer (`Files` Tab)

The **Files** panel in the left sidebar (`Ctrl+B`) lets you browse, filter, create, rename, and open files across your vehicle mod folder.

### Features

- **Hierarchical Tree**: Folders expand/collapse with a single click and show item counts.
- **Extension Badges**: Color-coded icons distinguish `.jbeam`, `.dae`, `.pc`, `.json`, `.html`, `.css`, `.js`/`.ts`/`.lua`, and texture/image files (`.dds`, `.png`, `.jpg`).
- **Quick Filter & Tree Controls**:
  - Type in `Filter files...` to narrow the tree by filename.
  - Use **Expand All** (`+`) or **Collapse All** (`−`) next to the search bar.
- **Opening Files**:
  - **Normal Click**: Opens the file and focuses the editor tab.
  - **`Pin` Button**: Keep the Files panel open while clicking through multiple files.
  - **Background Open (`+` button or `Ctrl+Click`)**: Opens a file in a background tab without leaving the Files panel.
- **File Operations**: Create new `.jbeam`/`.json` files or folders, rename, duplicate/paste, and delete from the explorer context menu.

---

## 2. Monaco JBeam Source Code Editor

Powered by the Monaco editor with custom BeamNG JBeam support:

### Syntax, Autocomplete & Readability

- **Monarch JBeam Grammar**: Highlights BeamNG section keys (`nodes`, `beams`, `triangles`, `quads`, `slots`, `slots2`, `variables`, `flexbodies`, `pressureWheels`, `torsionbars`, `rails`, `slidenodes`, `refNodes`, `camerasInternal`, `powertrain`, `triggers`, `glowMap`, `props`).
- **Context-Aware Autocomplete**: Suggests node IDs, `$variables`, section names, `beamType` enums, and physics properties.
- **Rainbow Bracket Colorization & Folding**: Visually pairs nested `{}` and `[]` levels and lets you collapse parts or tables.

### Hover Docs & Code-to-Viewport Sync

- **Hover Docs**: Hover over BeamNG property keys (e.g., `beamSpring`, `beamDeform`, `nodeWeight`) to view parameter descriptions.
- **Live 3D Highlight**:
  - Hovering a row in `nodes`, `beams`, `triangles`, or `quads` highlights that element in the 3D viewport.
  - Selecting a line or multi-line range in Monaco selects those elements in 3D and updates the **Inspector**.

### Cascading Node Rename (`F2`)

1. Place the cursor on any node ID in the code editor and press `F2` (or right-click → **Rename Symbol**).
2. Type the new node ID and press `Enter`.
3. JBeam.editor updates the node definition **and references** across `beams`, `triangles`, `quads`, `torsionbars`, `rails`, `slidenodes`, `pressureWheels`, `refNodes`, and `camerasInternal` (and mirrors the partner node if **X-Mirror** is enabled).

### Multi-File Undo / Redo (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`)

JBeam.editor maintains a global `HistoryManager` across code edits, 3D gizmo drags, batch renames, and Mechanical/Systems edits—preserving comments and formatting on every undo/redo step.
