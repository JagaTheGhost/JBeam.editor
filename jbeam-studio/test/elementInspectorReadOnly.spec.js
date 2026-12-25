import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CustomSelect from '../src/components/CustomSelect.jsx';
import { ElementInspector } from '../src/features/inspector/ElementInspector.jsx';
import { BeamInspector } from '../src/features/inspector/panels/BeamInspector.jsx';
import { NodeInspector } from '../src/features/inspector/panels/NodeInspector.jsx';
import { MultiNodeInspector } from '../src/features/inspector/panels/MultiNodeInspector.jsx';
import {
  SurfaceInspector,
  SubmeshOrEmptyInspector
} from '../src/features/inspector/panels/SurfaceAndEmptyInspector.jsx';
import { BatchRenamerSection } from '../src/features/inspector/panels/BatchRenamerSection.jsx';

function collectElements(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (React.isValidElement(node)) {
    out.push(node);
    if (node.props?.children) {
      collectElements(node.props.children, out);
    }
  }
  return out;
}

const sampleParts = {
  mainPart: {
    __partName: 'mainPart',
    __filePath: 'vehicles/test/main.jbeam',
    nodes: {
      n1: {
        posX: 0.1,
        posY: 0.2,
        posZ: 0.3,
        nodeWeight: 5,
        nodeMaterial: '|NM_METAL',
        frictionCoef: 0.5,
        __meta: { range: [10, 10] }
      },
      n2: { posX: 0.4, posY: 0.5, posZ: 0.6, nodeWeight: 6, __meta: { range: [11, 11] } }
    },
    beams: [
      {
        'id1:': 'n1',
        'id2:': 'n2',
        beamType: '|NORMAL',
        beamSpring: 1500000,
        beamDamp: 120,
        beamDeform: 35000,
        beamStrength: 250000,
        beamPrecompression: 1,
        __meta: { range: [20, 20] }
      }
    ]
  }
};

describe('ElementInspector Read-Only Integrity (UX-02)', () => {
  it('renders ElementInspector in readOnly mode with mutation controls disabled and navigation enabled', () => {
    const beamHtml = renderToStaticMarkup(
      React.createElement(ElementInspector, {
        readOnly: true,
        jbeamParts: sampleParts,
        selectedBeamInfo: {
          partName: 'mainPart',
          id1: 'n1',
          id2: 'n2',
          beam: sampleParts.mainPart.beams[0]
        },
        onChangeBeamType: vi.fn(),
        onUpdateBeamProperties: vi.fn(),
        onSubdivideBeam: vi.fn(),
        onSelectNode: vi.fn(),
        onJumpToCode: vi.fn(),
        symmetryEnabled: false,
        onToggleSymmetry: vi.fn()
      })
    );
    expect(beamHtml).toContain('class="preset-chip-btn" disabled=""');
    expect(beamHtml).toContain('class="fltmax-toggle-btn" disabled=""');
    expect(beamHtml).not.toContain('Subdivide');
    expect(beamHtml).toContain('Jump to Beam in Source (Ln 21)');

    const nodeHtml = renderToStaticMarkup(
      React.createElement(ElementInspector, {
        readOnly: true,
        jbeamParts: sampleParts,
        selectedNodeId: 'n1',
        batchRenameActive: true,
        onNodeCoordinateChange: vi.fn(),
        onRenameNode: vi.fn(),
        onUpdateNodeProperties: vi.fn(),
        onToggleSymmetry: vi.fn(),
        onSelectBeam: vi.fn(),
        onJumpToCode: vi.fn()
      })
    );
    expect(nodeHtml).toContain('id="node-coord-x"');
    expect(nodeHtml).toContain('disabled=""');
    expect(nodeHtml).not.toContain('Batch Node Renamer');
    expect(nodeHtml).toContain('Jump to Node in Source (Ln 11)');

    const multiHtml = renderToStaticMarkup(
      React.createElement(ElementInspector, {
        readOnly: true,
        jbeamParts: sampleParts,
        multiSelectedNodes: ['n1', 'n2'],
        onBatchUpdateNodes: vi.fn(),
        onSelectNode: vi.fn(),
        onMultiSelectChange: vi.fn()
      })
    );
    expect(multiHtml).not.toContain('Batch Edit Selected Nodes');
  });

  it('disables all beam mutation controls in readOnly mode while preserving navigation', () => {
    const onChangeBeamType = vi.fn();
    const onUpdateBeamProperties = vi.fn();
    const onSelectNode = vi.fn();
    const onJumpToCode = vi.fn();

    const baseProps = {
      inspectedBeam: sampleParts.mainPart.beams[0],
      inspectedPartName: 'mainPart',
      jbeamParts: sampleParts,
      beamPropsInput: {
        beamSpring: '1500000',
        beamDamp: '120',
        beamDeform: '35000',
        beamStrength: '250000',
        beamPrecompression: '1'
      },
      setBeamPropsInput: vi.fn(),
      onUpdateBeamProperties,
      onChangeBeamType,
      onSelectNode,
      onJumpToCode,
      onSubdivideBeam: vi.fn(),
      subdivideCuts: 1,
      setSubdivideCuts: vi.fn(),
      customSubdivideNodeName: '',
      setCustomSubdivideNodeName: vi.fn(),
      symmetryEnabled: false,
      onToggleSymmetry: vi.fn()
    };

    const tree = BeamInspector({ ...baseProps, readOnly: true });
    const elements = collectElements(tree);

    const selectEl = elements.find((el) => el.props?.className === 'inspector-custom-select');
    expect(selectEl.props.disabled).toBe(true);
    selectEl.props.onChange('|SUPPORT');
    expect(onChangeBeamType).not.toHaveBeenCalled();

    const presetBtn = elements.find(
      (el) => el.type === 'button' && el.props?.className === 'preset-chip-btn'
    );
    expect(presetBtn.props.disabled).toBe(true);
    presetBtn.props.onClick();
    expect(onUpdateBeamProperties).not.toHaveBeenCalled();
    expect(onChangeBeamType).not.toHaveBeenCalled();

    const propInputs = elements.filter(
      (el) => el.type === 'input' && el.props?.className === 'inspector-prop-input'
    );
    expect(propInputs).toHaveLength(5);
    for (const inp of propInputs) {
      expect(inp.props.disabled).toBe(true);
      inp.props.onBlur();
      inp.props.onKeyDown({ key: 'Enter' });
    }
    expect(onUpdateBeamProperties).not.toHaveBeenCalled();

    const fltBtn = elements.find(
      (el) => el.type === 'button' && el.props?.className === 'fltmax-toggle-btn'
    );
    expect(fltBtn.props.disabled).toBe(true);
    fltBtn.props.onClick();
    expect(onUpdateBeamProperties).not.toHaveBeenCalled();

    // Navigation preserved
    const nodeChip = elements.find(
      (el) => el.type === 'button' && el.props?.className === 'inspector-node-chip'
    );
    expect(nodeChip.props.disabled).toBeUndefined();
    nodeChip.props.onClick();
    expect(onSelectNode).toHaveBeenCalledWith('n1');

    const jumpBtn = elements.find((el) => el.props?.className === 'inspector-full-btn');
    expect(jumpBtn.props.disabled).toBeUndefined();
    jumpBtn.props.onClick();
    expect(onJumpToCode).toHaveBeenCalled();

    // Editable mode still invokes callbacks
    const editTree = BeamInspector({ ...baseProps, readOnly: false });
    const editElements = collectElements(editTree);
    const editSelect = editElements.find((el) => el.props?.className === 'inspector-custom-select');
    expect(editSelect.props.disabled).toBe(false);
    editSelect.props.onChange('|SUPPORT');
    expect(onChangeBeamType).toHaveBeenCalledWith('mainPart', 'n1', 'n2', '|SUPPORT');
  });

  it('disables node coordinates, properties, rename, and symmetry in readOnly mode while preserving navigation', () => {
    const handleCoordInput = vi.fn();
    const onRenameNode = vi.fn();
    const onToggleSymmetry = vi.fn();
    const onUpdateNodeProperties = vi.fn();
    const onSelectBeam = vi.fn();
    const onJumpToCode = vi.fn();

    const baseProps = {
      foundNode: sampleParts.mainPart.nodes.n1,
      foundPartName: 'mainPart',
      jbeamParts: sampleParts,
      effectiveNodeId: 'n1',
      localCoords: { x: 0.1, y: 0.2, z: 0.3 },
      handleCoordInput,
      isEditingName: false,
      nameInput: 'n1',
      setNameInput: vi.fn(),
      setIsEditingName: vi.fn(),
      onRenameNode,
      symmetryEnabled: false,
      onToggleSymmetry,
      onJumpToCode,
      nodePropsInput: { nodeWeight: '5', frictionCoef: '0.5' },
      setNodePropsInput: vi.fn(),
      onUpdateNodeProperties,
      connectedBeams: [
        {
          partName: 'mainPart',
          beamKey: 'beams',
          otherNodeId: 'n2',
          beamType: '|NORMAL',
          beam: sampleParts.mainPart.beams[0]
        }
      ],
      onSelectBeam,
      flexbodyAssociations: { nodeToGroups: {}, getFlexbodiesForNode: () => [] },
      visualMeshName: null,
      highlightedSubmesh: null,
      onHighlightSubmesh: vi.fn(),
      isolateMatchingMesh: false,
      onToggleIsolateMesh: vi.fn(),
      batchRenameActive: false,
      batchRenamePattern: '#fl',
      batchRenameIndex: 1,
      onUpdateBatchRenamePattern: vi.fn(),
      onUpdateBatchRenameIndex: vi.fn(),
      onResetBatchRenameIndex: vi.fn(),
      onToggleBatchRename: vi.fn()
    };

    const tree = NodeInspector({ ...baseProps, readOnly: true });
    const elements = collectElements(tree);

    const renameBtn = elements.find((el) => el.props?.ariaLabel === 'Rename node');
    expect(renameBtn.props.disabled).toBe(true);

    const symBtn = elements.find((el) => String(el.props?.title || '').includes('symmetry'));
    expect(symBtn.props.disabled).toBe(true);

    const coordInputs = elements.filter(
      (el) => el.type === 'input' && el.props?.className === 'inspector-input'
    );
    expect(coordInputs).toHaveLength(3);
    for (const inp of coordInputs) {
      expect(inp.props.disabled).toBe(true);
    }

    const propInputs = elements.filter(
      (el) => el.type === 'input' && el.props?.className === 'inspector-prop-input'
    );
    expect(propInputs).toHaveLength(2);
    for (const inp of propInputs) {
      expect(inp.props.disabled).toBe(true);
      inp.props.onBlur();
      inp.props.onKeyDown({ key: 'Enter' });
    }
    expect(onUpdateNodeProperties).not.toHaveBeenCalled();

    const matSelect = elements.find((el) => el.props?.className === 'inspector-custom-select');
    expect(matSelect.props.disabled).toBe(true);
    matSelect.props.onChange('|NM_PLASTIC');
    expect(onUpdateNodeProperties).not.toHaveBeenCalled();

    // Navigation preserved
    const beamRowBtn = elements.find(
      (el) => el.type === 'button' && el.props?.className === 'connected-beam-chip'
    );
    expect(beamRowBtn.props.disabled).toBeUndefined();
    beamRowBtn.props.onClick();
    expect(onSelectBeam).toHaveBeenCalled();

    const jumpBtn = elements.find((el) => el.props?.className === 'inspector-full-btn');
    expect(jumpBtn.props.disabled).toBeUndefined();
    jumpBtn.props.onClick();
    expect(onJumpToCode).toHaveBeenCalled();

    // Editable mode still works
    const editTree = NodeInspector({ ...baseProps, readOnly: false });
    const editElements = collectElements(editTree);
    const editMatSelect = editElements.find(
      (el) => el.props?.className === 'inspector-custom-select'
    );
    expect(editMatSelect.props.disabled).toBe(false);
    editMatSelect.props.onChange('|NM_PLASTIC');
    expect(onUpdateNodeProperties).toHaveBeenCalledWith('mainPart', 'n1', {
      nodeMaterial: '|NM_PLASTIC'
    });
  });

  it('disables SurfaceInspector Flip Normal and hides/disables BatchRenamerSection in readOnly mode', () => {
    const onFlipSurfaceNormal = vi.fn();
    const onSelectNode = vi.fn();
    const onJumpToCode = vi.fn();
    const surfaceProps = {
      selectedSurfaceInfo: {
        type: 'triangle',
        partName: 'mainPart',
        nodes: ['n1', 'n2', 'n3'],
        range: [15, 16]
      },
      jbeamParts: sampleParts,
      symmetryEnabled: false,
      onFlipSurfaceNormal,
      onSelectNode,
      onJumpToCode
    };

    const surfTree = SurfaceInspector({ ...surfaceProps, readOnly: true });
    const surfElements = collectElements(surfTree);
    const flipBtn = surfElements.find((el) =>
      String(el.props?.title || '').includes('Flip surface normal')
    );
    expect(flipBtn.props.disabled).toBe(true);
    flipBtn.props.onClick();
    expect(onFlipSurfaceNormal).not.toHaveBeenCalled();

    const jumpBtn = surfElements.find(
      (el) => el.props?.children?.[0] === 'Jump to Surface in Source (Ln '
    );
    expect(jumpBtn.props.disabled).toBeUndefined();
    jumpBtn.props.onClick();
    expect(onJumpToCode).toHaveBeenCalled();

    // Editable mode flips normal
    const editSurfTree = SurfaceInspector({ ...surfaceProps, readOnly: false });
    const editSurfElements = collectElements(editSurfTree);
    const editFlipBtn = editSurfElements.find((el) =>
      String(el.props?.title || '').includes('Flip surface normal')
    );
    expect(editFlipBtn.props.disabled).toBe(false);
    editFlipBtn.props.onClick();
    expect(onFlipSurfaceNormal).toHaveBeenCalledTimes(1);

    // BatchRenamerSection disabled when readOnly=true
    const onUpdateBatchRenamePattern = vi.fn();
    const onUpdateBatchRenameIndex = vi.fn();
    const onResetBatchRenameIndex = vi.fn();
    const onToggleBatchRename = vi.fn();
    const batchTree = BatchRenamerSection({
      batchRenamePattern: '#fl',
      batchRenameIndex: 1,
      onUpdateBatchRenamePattern,
      onUpdateBatchRenameIndex,
      onResetBatchRenameIndex,
      onToggleBatchRename,
      readOnly: true
    });
    const batchElements = collectElements(batchTree);
    const patternInput = batchElements.find((el) => el.props?.id === 'batch-rename-pattern');
    expect(patternInput.props.disabled).toBe(true);
    patternInput.props.onChange({ target: { value: '#fr' } });
    expect(onUpdateBatchRenamePattern).not.toHaveBeenCalled();

    // MultiNodeInspector hides Batch Edit in readOnly=true
    const multiTree = MultiNodeInspector({
      multiSelectedNodes: ['n1', 'n2'],
      jbeamParts: sampleParts,
      onBatchUpdateNodes: vi.fn(),
      onSelectNode,
      onMultiSelectChange: vi.fn(),
      readOnly: true
    });
    const multiElements = collectElements(multiTree);
    expect(multiElements.find((el) => el.type === 'form')).toBeUndefined();

    // SubmeshOrEmptyInspector hides BatchRenamerSection when readOnly=true
    const emptyTree = SubmeshOrEmptyInspector({
      highlightedSubmesh: null,
      onHighlightSubmesh: vi.fn(),
      visualMeshName: null,
      visualMeshSubnames: [],
      visualMeshSubmeshDetails: {},
      flexbodyAssociations: { getFlexbodiesForNode: () => [] },
      isolateMatchingMesh: false,
      onToggleIsolateMesh: vi.fn(),
      jbeamParts: sampleParts,
      onSelectNode,
      onJumpToCode,
      discoveredDaeFiles: [],
      onSelectProjectDae: vi.fn(),
      onOpenDaeDialog: vi.fn(),
      onUnloadVisualMesh: vi.fn(),
      batchRenameActive: true,
      batchRenamePattern: '#fl',
      batchRenameIndex: 1,
      onUpdateBatchRenamePattern,
      onUpdateBatchRenameIndex,
      onResetBatchRenameIndex,
      onToggleBatchRename,
      readOnly: true
    });
    const emptyElements = collectElements(emptyTree);
    expect(emptyElements.find((el) => el.type === BatchRenamerSection)).toBeUndefined();
  });

  it('covers CustomSelect disabled trigger, active FLT_MAX, inline rename, coord inputs, and MultiNodeInspector submit', () => {
    // 1. Rendered CustomSelect disabled trigger
    const disabledSelectHtml = renderToStaticMarkup(
      React.createElement(CustomSelect, {
        value: '|NORMAL',
        disabled: true,
        options: [{ value: '|NORMAL', label: '|NORMAL' }],
        onChange: vi.fn()
      })
    );
    expect(disabledSelectHtml).toContain('disabled=""');
    expect(disabledSelectHtml).toContain('class="bng-custom-select-trigger"');

    // 2. Active FLT_MAX toggle in readOnly=true
    const onUpdateBeamProperties = vi.fn();
    const fltTree = BeamInspector({
      inspectedBeam: { ...sampleParts.mainPart.beams[0], beamStrength: 'FLT_MAX' },
      inspectedPartName: 'mainPart',
      jbeamParts: sampleParts,
      beamPropsInput: {
        beamSpring: '1500000',
        beamDamp: '120',
        beamDeform: '35000',
        beamStrength: 'FLT_MAX',
        beamPrecompression: '1'
      },
      setBeamPropsInput: vi.fn(),
      onUpdateBeamProperties,
      onChangeBeamType: vi.fn(),
      onSelectNode: vi.fn(),
      onJumpToCode: vi.fn(),
      onSubdivideBeam: null,
      subdivideCuts: 1,
      setSubdivideCuts: vi.fn(),
      customSubdivideNodeName: '',
      setCustomSubdivideNodeName: vi.fn(),
      symmetryEnabled: false,
      onToggleSymmetry: null,
      readOnly: true
    });
    const fltElements = collectElements(fltTree);
    const activeFltBtn = fltElements.find(
      (el) => el.type === 'button' && el.props?.className === 'fltmax-toggle-btn active'
    );
    expect(activeFltBtn.props.disabled).toBe(true);
    activeFltBtn.props.onClick();
    expect(onUpdateBeamProperties).not.toHaveBeenCalled();

    // 3. NodeInspector inline rename & coordinate inputs in readOnly vs editable
    const handleCoordInput = vi.fn();
    const onRenameNode = vi.fn();
    const nodeBase = {
      foundNode: sampleParts.mainPart.nodes.n1,
      foundPartName: 'mainPart',
      jbeamParts: sampleParts,
      effectiveNodeId: 'n1',
      localCoords: { x: 0.1, y: 0.2, z: 0.3 },
      handleCoordInput,
      isEditingName: true,
      nameInput: 'n1_renamed',
      setNameInput: vi.fn(),
      setIsEditingName: vi.fn(),
      onRenameNode,
      symmetryEnabled: false,
      onToggleSymmetry: vi.fn(),
      onJumpToCode: vi.fn(),
      nodePropsInput: { nodeWeight: '5', frictionCoef: '0.5' },
      setNodePropsInput: vi.fn(),
      onUpdateNodeProperties: vi.fn(),
      connectedBeams: [],
      onSelectBeam: vi.fn(),
      flexbodyAssociations: { nodeToGroups: {}, getFlexbodiesForNode: () => [] },
      visualMeshName: null,
      highlightedSubmesh: null,
      onHighlightSubmesh: vi.fn(),
      isolateMatchingMesh: false,
      onToggleIsolateMesh: vi.fn(),
      batchRenameActive: false,
      batchRenamePattern: '#fl',
      batchRenameIndex: 1,
      onUpdateBatchRenamePattern: vi.fn(),
      onUpdateBatchRenameIndex: vi.fn(),
      onResetBatchRenameIndex: vi.fn(),
      onToggleBatchRename: vi.fn()
    };

    const roNodeTree = NodeInspector({ ...nodeBase, readOnly: true });
    const roNodeEls = collectElements(roNodeTree);
    const roRenameInput = roNodeEls.find((el) => el.props?.className === 'inspector-rename-input');
    expect(roRenameInput.props.disabled).toBe(true);
    roRenameInput.props.onKeyDown({ key: 'Enter' });
    expect(onRenameNode).not.toHaveBeenCalled();

    const confirmBtn = roNodeEls.find((el) => el.props?.ariaLabel === 'Confirm rename');
    expect(confirmBtn.props.disabled).toBe(true);
    confirmBtn.props.onClick();
    expect(onRenameNode).not.toHaveBeenCalled();

    const editNodeTree = NodeInspector({ ...nodeBase, readOnly: false });
    const editNodeEls = collectElements(editNodeTree);
    const editCoordX = editNodeEls.find((el) => el.props?.id === 'node-coord-x');
    expect(editCoordX.props.disabled).toBe(false);
    editCoordX.props.onChange({ target: { value: '0.25' } });
    expect(handleCoordInput).toHaveBeenCalledWith('x', '0.25');

    // 4. MultiNodeInspector editable-mode form submission
    const onBatchUpdateNodes = vi.fn();
    const multiEditTree = MultiNodeInspector({
      multiSelectedNodes: ['n1', 'n2'],
      jbeamParts: sampleParts,
      onBatchUpdateNodes,
      onSelectNode: vi.fn(),
      onMultiSelectChange: vi.fn(),
      readOnly: false
    });
    const multiForm = collectElements(multiEditTree).find((el) => el.type === 'form');
    expect(multiForm).toBeDefined();
    const origFormData = globalThis.FormData;
    globalThis.FormData = class {
      get(k) {
        if (k === 'batchWeight') return '12.5';
        if (k === 'batchGroup') return 'frame';
        if (k === 'batchCollision') return 'true';
        return '';
      }
    };
    try {
      multiForm.props.onSubmit({ preventDefault: vi.fn(), currentTarget: {} });
    } finally {
      globalThis.FormData = origFormData;
    }
    expect(onBatchUpdateNodes).toHaveBeenCalledWith(['n1', 'n2'], {
      nodeWeight: 12.5,
      group: 'frame',
      collision: true
    });
  });
});
