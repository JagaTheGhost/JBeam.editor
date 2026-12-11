# File Explorer & Code Editor

## 1. Project File Explorer (`Files` Tab)

The **Files** panel in the left activity bar lets you browse, filter, create, rename, and open files across your vehicle mod folder without leaving your current workflow.


### Features & How to Use Them
- **Hierarchical Tree & Indent Guides**: Folders expand/collapse with a **single click** and display vertical indent guide lines and item count badges.
- **Distinct File & Folder Badges**: Color-coded icons and extension badges distinguish `.jbeam` (`JB`), `.dae` (`3D`), `.pc` (`PC`), `.json` (`{}`), `.html` (`</>`), `.css` (`#`), `.js`/`.ts`/`.lua`, and texture/image files (`.dds`, `.png`, `.jpg`).
- **Quick Filter & Tree Controls**:
  - Type in `Filter files...` to narrow the tree by filename (auto-expanding matching folders).
  - Click `+` (**Expand All Folders**) or `âˆ’` (**Collapse All Folders**) next to the search bar.
- **Opening Multiple Files Without Switching Tabs**:
  - **Normal Click**: Opens the file and switches to the Code editor.
  - **`Pin` Button**: Toggle **Pin** ON in the explorer header to stay in the Files panel while clicking through multiple files.
  - **Background Open (`+` button or `Ctrl+Click`)**: Opens any file in a background tab without leaving the Files panel.
- **File Operations**: Create new `.jbeam`/`.json` files or folders inline, rename, duplicate/paste, and delete directly from the explorer context menu.

---

## 2. Monaco JBeam Source Code Editor

Powered by the Monaco engine (VS Code's editor) with custom BeamNG JBeam intelligence:

### Syntax, Autocomplete & Readability
- **Monarch JBeam Grammar**: Highlights official BeamNG section keys (`nodes`, `beams`, `triangles`, `quads`, `slots`, `slots2`, `variables`, `flexbodies`, `pressureWheels`, `torsionbars`, `rails`, `slidenodes`, `refNodes`, `camerasInternal`, `powertrain`, `triggers`, `glowMap`, `props`).
- **Context-Aware Autocomplete**: Suggests BeamNG section names and physics property keys as you type.
- **Rainbow Bracket Colorization & Folding**: Visually pairs nested `{}` and `[]` levels and lets you collapse parts or tables.

### Hover Documentation & 3D Code-to-Viewport Highlighting
- **Hover Docs**: Hover over any BeamNG property key (e.g., `beamSpring`, `beamDeform`, `nodeWeight`, `wheelOffset`) to view official parameter descriptions and units.
- **Live 3D Hover & Multi-Line Selection Highlight**:
  - Hovering a row in `nodes`, `beams`, `triangles`, or `quads` highlights that exact element in the 3D viewport.
  - Selecting a single cursor line or dragging a multi-line selection in Monaco selects those elements in 3D and updates the **Inspector** automatically.

### Cascading Node Rename (<kbd>F2</kbd>)
1. Place the cursor on any node ID in the code editor and press <kbd>F2</kbd> (or right-click â†’ **Rename Symbol**).
2. Type the new node ID and press <kbd>Enter</kbd>.
3. JBeam.editor updates the node definition **and every reference** across `beams`, `triangles`, `quads`, `torsionbars`, `rails`, `slidenodes`, `pressureWheels`, `refNodes`, and `camerasInternal`.
4. If **X-Mirror Symmetry** is enabled, the symmetrical partner node (e.g., `fx1r` â†” `fx1l`) is renamed automatically as well.

### Multi-File Undo / Redo (<kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd>)
JBeam.editor maintains a global multi-file `HistoryManager` across code edits, 3D gizmo drags, batch renames, and Mechanical/Systems editsâ€”preserving comments and formatting on every undo/redo step.
