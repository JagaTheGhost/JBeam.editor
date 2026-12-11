# Collada DAE, PBR & Workflows

This guide covers how 3D visual meshes (`.dae`), PBR materials (`materials.json` + `.dds`), OBJ/DAE-to-JBeam scaffolding, and live in-game testing with **SimConnection** fit together in BeamNG.drive and JBeam.editor.

---

## 1. Collada (`.dae`) Meshes & `flexbodies`

BeamNG.drive separates **physics** (`.jbeam`) from **visuals** (`.dae`):
- A `.dae` file contains named submeshes (e.g., `mycar_body`, `mycar_door_L`, `mycar_hood`).
- A `.jbeam` part binds to those submeshes via `"flexbodies"`, linking each mesh to one or more node `"group"` tags:

```jsonc
"flexbodies": [
  ["mesh", "[group]:", "nonFlexMaterials"],
  ["mycar_body", ["mycar_body"]],
  ["mycar_hood", ["mycar_hood"], [], {"pos": {"x": 0, "y": 0, "z": 0}}]
]
```

### Coordinate Orientation (`Y_UP` vs `Z_UP`)
- Tools like Blender/Maya often export Collada files with `<up_axis>Y_UP</up_axis>`, whereas BeamNG expects `Z_UP` (`-Y` forward, `+Z` up).
- JBeam.editor's `.dae` parser automatically handles both `Y_UP` and `Z_UP` axes, multi-primitive geometries, `uv1` channels, and vertex colors so meshes align accurately with your JBeam skeleton.

### Loading & Inspecting `.dae` Meshes in JBeam.editor

- **Auto-Discovery**: When you open a vehicle folder, JBeam.editor automatically discovers `.dae` files and lets you view a single `.dae` or **All Project Models** composited together.
- **Meshes Sidebar Tab**: Toggle individual submeshes on/off, adjust **Opacity**, switch between **Wireframe**, **Flat**, and **PBR Shaded** modes, and click any submesh in 3D or the list to highlight its bound **driver nodes** in cyan.
- **DAE Vertex Snapping**: Enable **DAE Snap** in the 3D Viewport to snap new or dragged JBeam nodes directly onto `.dae` mesh vertices!

---

## 2. PBR Materials (`materials.json`) & `.dds` Textures

JBeam.editor parses BeamNG `materials.json` (version 1.5 PBR stages) and decodes `.dds` textures (DXT1/BC1, DXT3/BC2, DXT5/BC3, BC4/BC5/BC7, and uncompressed formats):
- View your vehicle with **metallic**, **roughness**, **clearcoat**, and **base color** channels in **Assembly**, **Systems**, **Mechanical**, and **JBeam** shaded modes.
- `.pc` config paint slots (`baseColor`, `metallic`, `roughness`, `clearcoat`) tint car-paint materials live.

---

## 3. Generating JBeam from 3D Meshes (Fast Prototyping)

### Method A: DAE Submesh â†’ JBeam Scaffolding
1. Open the **Meshes** tab in the left sidebar.
2. Select one or more `.dae` submeshes (e.g., a bumper or door).
3. Use **Generate JBeam from Submesh** to automatically build a clean `.jbeam` part with bounding/structural nodes, cross-braced beams, triangles, and matching `flexbodies` + `group` tags.

### Method B: Wavefront `.obj` â†” JBeam Converter
Open **Tools â†’ OBJ Converter** from the top toolbar:
- **OBJ â†’ JBeam**: Import a low-poly `.obj` cage with configurable **vertex welding** tolerance to generate a ready-to-tune `.jbeam` structure.
- **JBeam â†’ OBJ**: Export your active JBeam nodes/triangles/quads to `.obj` for reference modeling in Blender.

### Method C: 2D Blueprint Tracing Studio
Open **Tools â†’ Blueprints** to load Front, Side, Top, and Rear reference images, calibrate scale using **2-Point Wheelbase Calibration**, and trace nodes in 3D orthographic views (<kbd>1</kbd>, <kbd>3</kbd>, <kbd>7</kbd>).

---

## 4. Live Testing in BeamNG.drive (`SimConnection`)

You don't have to guess how your JBeam behaves in-game:
1. Launch **BeamNG.drive** and load your vehicle.
2. Click the **SimConnection** toggle in JBeam.editor's top toolbar or bottom status bar.
3. **Sync Features**:
   - **Ctrl+R / Reload Vehicle**: Hot-reload your edited `.jbeam` vehicle directly inside BeamNG.drive.
   - **Node Highlighting**: Selecting nodes in JBeam.editor highlights them on the live vehicle in-game.
   - **Game Log Streaming**: Open the bottom **BeamNG Game Log** panel to inspect `beamng.log` errors, warnings, and JBeam parse messages in real time.
