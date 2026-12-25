# Collada DAE, PBR & Workflows

This guide explains how `.dae` visual meshes, `materials.json` PBR textures, mesh-to-JBeam scaffolding, and live BeamNG testing fit together.

---

## 1. Collada (`.dae`) Meshes & `flexbodies`

BeamNG.drive separates **physics** (`.jbeam`) from **visuals** (`.dae`):

- A `.dae` file contains named submeshes (e.g., `mycar_body`, `mycar_door_L`, `mycar_hood`).
- A `.jbeam` part binds to those submeshes via `"flexbodies"`, linking each mesh to node `"group"` tags:

```jsonc
"flexbodies": [
  ["mesh", "[group]:", "nonFlexMaterials"],
  ["mycar_body", ["mycar_body"]],
  ["mycar_hood", ["mycar_hood"], [], {"pos": {"x": 0, "y": 0, "z": 0}}]
]
```

### Coordinate Orientation (`Y_UP` vs `Z_UP`)

JBeam.editor's `.dae` parser handles both `Y_UP` (common in Blender/Maya exports) and BeamNG `Z_UP` (`-Y` forward, `+Z` up) axes, multi-primitive geometries, `uv1` channels, and vertex colors.

### Inspecting `.dae` Meshes in JBeam.editor

- **Auto-Discovery**: Opening a vehicle folder automatically discovers `.dae` files in the project.
- **`Meshes` Sidebar Tab**: Toggle individual submeshes on/off, adjust **Opacity**, switch between **Wireframe**, **Flat**, and **Shaded** modes, and click a submesh to highlight its bound **driver nodes** in cyan.
- **DAE Vertex Snapping (`G`)**: Toggle DAE vertex snapping to snap new or dragged JBeam nodes directly onto `.dae` mesh vertices.

---

## 2. PBR Materials (`materials.json`) & `.dds` Textures

JBeam.editor parses BeamNG `materials.json` (version 1.5 PBR stages) and decodes `.dds` textures (DXT1/BC1, DXT3/BC2, DXT5/BC3, BC4/BC5/BC7, and uncompressed formats):

- Inspect shaded PBR materials in **Assembly**, **Systems**, **Mechanical**, and **JBeam** modes.
- `.pc` config paint slots (`baseColor`, `metallic`, `roughness`, `clearcoat`) tint car-paint materials live.

---

## 3. Scaffolding JBeam from 3D Geometry

### Method A: DAE Submesh → JBeam Generator (`Meshes` Tab)

1. Open the **Meshes** tab in the left sidebar (`Ctrl+B`).
2. Select one or more `.dae` submeshes.
3. Use **Generate JBeam from Submesh** to create a starter `.jbeam` part with bounding/structural nodes, cross-braced beams, triangles, and matching `flexbodies` + `group` tags.

### Method B: Wavefront `.obj` ↔ JBeam (`Tools → OBJ Converter`)

- **OBJ → JBeam**: Import a low-poly `.obj` cage with configurable vertex welding tolerance.
- **JBeam → OBJ**: Export active JBeam nodes/triangles/quads to `.obj` for reference in Blender.

### Method C: 2D Blueprints (`Tools → Blueprints`)

Load Front, Side, Top, and Rear reference images onto 3D planes, calibrate scale with **2-Point Wheelbase Calibration**, and trace nodes in orthographic views.
