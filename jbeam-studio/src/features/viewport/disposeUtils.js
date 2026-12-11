/**
 * Shared Three.js disposal utilities to prevent WebGL GPU memory leaks
 * across scene rebuilds and viewport unmounts.
 */

const TEX_SLOTS = [
  'map',
  'alphaMap',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'clearcoatMap',
  'clearcoatNormalMap'
];

/**
 * Recursively disposes all geometries, materials, and non-shared textures
 * (including CanvasTexture label sprites) inside a Three.js Object3D subtree.
 */
export function disposeObject3D(root) {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || mat._isSharedShadingMat) continue;
        for (const slot of TEX_SLOTS) {
          const tex = mat[slot];
          if (tex && !tex._isSharedShadingTex && typeof tex.dispose === 'function') {
            tex.dispose();
            mat[slot] = null;
          }
        }
        if (typeof mat.dispose === 'function') {
          mat.dispose();
        }
      }
    }
  });
}

/**
 * Removes and recursively disposes all children of a Three.js Group.
 */
export function clearAndDisposeGroup(group) {
  if (!group || !Array.isArray(group.children)) return;
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    disposeObject3D(child);
  }
}
