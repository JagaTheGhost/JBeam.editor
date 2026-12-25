import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

const hookState = {
  slots: [],
  cursor: 0
};

function resetHooks() {
  hookState.slots = [];
  hookState.cursor = 0;
}

vi.mock('react', async () => {
  const actual = await vi.importActual('react');
  return {
    ...actual,
    default: actual,
    useState: (initial) => {
      const idx = hookState.cursor++;
      if (!(idx in hookState.slots)) {
        hookState.slots[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (updater) => {
        hookState.slots[idx] =
          typeof updater === 'function' ? updater(hookState.slots[idx]) : updater;
      };
      return [hookState.slots[idx], setState];
    },
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useRef: (initial) => {
      const idx = hookState.cursor++;
      if (!(idx in hookState.slots)) {
        hookState.slots[idx] = { current: initial };
      }
      return hookState.slots[idx];
    },
    useEffect: (fn) => {
      fn();
    }
  };
});

import {
  insertGlowMapLossless,
  insertMirrorLossless,
  updateSystemItemInText,
  deleteSystemItemInText
} from '../src/features/systems/systemsAstUpdater.js';
import { SystemsRightInspector } from '../src/features/systems/SystemsWorkspaceView.jsx';

function collectElements(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (node.type) out.push(node);
  if (node.props?.children) collectElements(node.props.children, out);
  return out;
}

function getText(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(getText).join('');
  return getText(node.props?.children);
}

describe('Phase 7.2C GlowMaps & Mirrors Editing Workflow', () => {
  beforeEach(() => {
    resetHooks();
  });

  it('inserts, updates, and deletes GlowMaps losslessly while preserving unrelated sections', () => {
    const baseSrc = `{
  "etk800_headlight_L": {
    "information": { "name": "Left Headlight" }
  }
}`;
    const inserted = insertGlowMapLossless(baseSrc, 'etk800_headlight_L', {
      materialKey: 'etk800_lights',
      simpleFunction: 'lowhighbeam',
      off: 'etk800_lights',
      on: 'etk800_lights_on',
      on_intense: 'etk800_lights_on_intense'
    });
    expect(inserted.error).toBeNull();
    expect(inserted.updatedText).toContain('"glowMap"');
    expect(inserted.updatedText).toContain('"etk800_lights"');
    expect(inserted.updatedText).toContain('"information"');

    // Update glowMap via AST range
    const lines = inserted.updatedText.split('\n');
    const gmLineIdx = lines.findIndex((l) => l.includes('"etk800_lights":'));
    const braceStart = lines[gmLineIdx].indexOf('{');
    const braceEnd = lines[gmLineIdx].lastIndexOf('}') + 1;
    const gmItem = {
      kind: 'glowMap',
      materialKey: 'etk800_lights',
      partName: 'etk800_headlight_L',
      __meta: { range: [gmLineIdx, braceStart, gmLineIdx, braceEnd] }
    };

    const updated = updateSystemItemInText(inserted.updatedText, gmItem, {
      on: 'etk800_lights_bright',
      simpleFunction: 'highbeam'
    });
    expect(updated.error).toBeNull();
    expect(updated.updatedText).toContain('"etk800_lights_bright"');
    expect(updated.updatedText).toContain('"highbeam"');

    // Delete glowMap
    const delLines = updated.updatedText.split('\n');
    const delIdx = delLines.findIndex((l) => l.includes('"etk800_lights":'));
    const delItem = {
      kind: 'glowMap',
      materialKey: 'etk800_lights',
      partName: 'etk800_headlight_L',
      __meta: {
        range: [
          delIdx,
          delLines[delIdx].indexOf('{'),
          delIdx,
          delLines[delIdx].lastIndexOf('}') + 1
        ]
      }
    };
    const deleted = deleteSystemItemInText(updated.updatedText, delItem);
    expect(deleted.modified).toBe(true);
    expect(deleted.updatedText).not.toContain('"etk800_lights"');
    expect(deleted.updatedText).toContain('"information"');
  });

  it('inserts, updates, and deletes Mirrors losslessly and rejects invalid metadata', () => {
    const baseSrc = `{
  "etk800_mirror_L": {
    "nodes": [["id", "posX", "posY", "posZ"]]
  }
}`;
    const inserted = insertMirrorLossless(baseSrc, 'etk800_mirror_L', {
      mesh: 'etk800_mirror_L_glass',
      idRef: 'm1l',
      refBaseTranslation: [0.1, 0.2, 0.3],
      baseRotationGlobal: [0, 0, 15]
    });
    expect(inserted.error).toBeNull();
    expect(inserted.updatedText).toContain('"mirrors"');
    expect(inserted.updatedText).toContain('"etk800_mirror_L_glass"');

    const lines = inserted.updatedText.split('\n');
    const mIdx = lines.findIndex((l) => l.includes('"etk800_mirror_L_glass"'));
    const mirrorItem = {
      kind: 'mirror',
      mesh: 'etk800_mirror_L_glass',
      partName: 'etk800_mirror_L',
      __meta: { range: [mIdx, lines[mIdx].indexOf('['), mIdx, lines[mIdx].lastIndexOf(']') + 1] }
    };

    const updated = updateSystemItemInText(inserted.updatedText, mirrorItem, {
      mesh: 'etk800_mirror_L_glass_wide',
      baseRotationGlobal: [0, 0, 20]
    });
    expect(updated.updatedText).toContain('"etk800_mirror_L_glass_wide"');

    const invalid = updateSystemItemInText(baseSrc, { kind: 'mirror' }, { mesh: 'x' });
    expect(invalid.modified).toBe(false);
    expect(invalid.error).toBeTruthy();
  });

  it('SystemsRightPane renders GlowMap and Mirror editors and invokes update/delete callbacks', async () => {
    const onUpdateSelectedItem = vi.fn().mockResolvedValue(true);
    const onDeleteSelectedItem = vi.fn().mockResolvedValue(true);

    const gmProps = {
      selectedItem: {
        kind: 'glowMap',
        materialKey: 'etk800_lights',
        off: 'mat_off',
        on: 'mat_on',
        on_intense: 'mat_intense',
        simpleFunction: { lowhighbeam: 1 },
        partName: 'etk800_headlight_L',
        __meta: { range: [1, 0, 1, 10] }
      },
      activeSubTab: 'inspector',
      onUpdateSelectedItem,
      onDeleteSelectedItem
    };

    const firstGmTree = SystemsRightInspector(gmProps);
    const firstGmEls = collectElements(firstGmTree);
    const inspectorTabBtn = firstGmEls.find(
      (el) => el.props?.role === 'tab' && getText(el).includes('Inspector')
    );
    inspectorTabBtn?.props.onClick();
    hookState.cursor = 0;
    const gmTree = SystemsRightInspector(gmProps);
    const gmEls = collectElements(gmTree);
    expect(gmEls.some((el) => getText(el).includes('GLOWMAP PROPERTIES'))).toBe(true);

    const applyGmBtn = gmEls.find(
      (el) => typeof el.props?.onClick === 'function' && getText(el).includes('Apply GlowMap')
    );
    expect(applyGmBtn).toBeDefined();
    await applyGmBtn.props.onClick();
    expect(onUpdateSelectedItem).toHaveBeenCalledWith(gmProps.selectedItem, {
      simpleFunction: 'lowhighbeam',
      off: 'mat_off',
      on: 'mat_on',
      on_intense: 'mat_intense'
    });

    // Mirror inspector
    resetHooks();
    const mirrorProps = {
      selectedItem: {
        kind: 'mirror',
        name: 'etk800_mirror_L_glass',
        mesh: 'etk800_mirror_L_glass',
        pos: [0, 0, 1],
        rotGlobal: [0, 0, 10],
        partName: 'etk800_mirror_L',
        __meta: { range: [1, 0, 1, 10] }
      },
      activeSubTab: 'inspector',
      onUpdateSelectedItem,
      onDeleteSelectedItem
    };
    const firstMTree = SystemsRightInspector(mirrorProps);
    const firstMEls = collectElements(firstMTree);
    const mInspectorTabBtn = firstMEls.find(
      (el) => el.props?.role === 'tab' && getText(el).includes('Inspector')
    );
    mInspectorTabBtn?.props.onClick();
    hookState.cursor = 0;
    const mTree = SystemsRightInspector(mirrorProps);
    const mEls = collectElements(mTree);
    expect(mEls.some((el) => getText(el).includes('MIRROR PROPERTIES'))).toBe(true);
    const delBtn = mEls.find(
      (el) => typeof el.props?.onClick === 'function' && getText(el).includes('Delete')
    );
    expect(delBtn).toBeDefined();
  });
});
