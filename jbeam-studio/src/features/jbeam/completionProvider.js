/**
 * Monaco CompletionItemProvider for BeamNG.drive JBeam files
 * Provides context-aware autocomplete for:
 *  - Node IDs declared in the current document
 *  - $variables declared in the current document
 *  - BeamNG section names, beamType enums, and physics properties
 */

export const JBEAM_SECTIONS = [
  'information',
  'slotType',
  'slots',
  'slots2',
  'variables',
  'nodes',
  'beams',
  'triangles',
  'quads',
  'torsionbars',
  'rails',
  'slidenodes',
  'hydros',
  'thrusters',
  'couplers',
  'props',
  'spotlights',
  'lights',
  'pressureWheels',
  'hubWheels',
  'flexbodies',
  'refNodes',
  'camerasInternal',
  'powertrain',
  'controller',
  'glowMap',
  'soundConfig'
];

export const JBEAM_BEAM_TYPES = [
  { label: '|NORMAL', detail: 'Standard spring-damper beam' },
  { label: '|SUPPORT', detail: 'Anti-inversion compression-only support beam' },
  { label: '|HYDRO', detail: 'Hydraulic actuator / steering cylinder' },
  { label: '|BOUNDED', detail: 'Progressive travel-limited beam / shock' },
  { label: '|ANISOTROPIC', detail: 'Direction-dependent stiffness beam' },
  { label: '|PRESSURED', detail: 'Pneumatic / airbag pressured beam' },
  { label: '|LBEAM', detail: 'Three-node limit beam' },
  { label: '|TIRESIDE', detail: 'Tire sidewall carcass beam' }
];

export const JBEAM_PROPERTIES = [
  'beamSpring',
  'beamDamp',
  'beamDeform',
  'beamStrength',
  'beamPrecompression',
  'beamType',
  'nodeWeight',
  'collision',
  'selfCollision',
  'fixed',
  'group',
  'breakGroup',
  'deformGroup',
  'dragCoef',
  'liftCoef',
  'pressurePSI',
  'longBoundRange',
  'shortBoundRange',
  'boundZone',
  'dampCutoffHz',
  'inLimit',
  'outLimit',
  'inRate',
  'outRate',
  'inputSource',
  'FLT_MAX'
];

/**
 * Extracts node IDs and $variables from raw JBeam text for fast completion.
 */
export function extractCompletionSymbols(text) {
  const nodeIds = new Set();
  const varNames = new Set();
  if (!text || typeof text !== 'string') return { nodeIds: [], varNames: [] };

  // Match array node rows like ["fl1", 0.5, -1.2, 0.4] or ["fl2", "$trackoffset", ...]
  const nodeRowRegex = /\[\s*"([a-zA-Z0-9_]+)"\s*,\s*"?(?:[+-]?\d|[+-]?\.\d|\$)/g;
  let m;
  while ((m = nodeRowRegex.exec(text)) !== null) {
    const id = m[1];
    if (id && id !== 'id' && !id.endsWith(':')) {
      nodeIds.add(id);
    }
  }

  // Match $variable names
  const varRegex = /"\$([a-zA-Z0-9_]+)"/g;
  while ((m = varRegex.exec(text)) !== null) {
    varNames.add(`$${m[1]}`);
  }

  return {
    nodeIds: Array.from(nodeIds),
    varNames: Array.from(varNames)
  };
}

/**
 * Registers the JBeam CompletionItemProvider on a Monaco instance.
 */
export function registerJBeamCompletionProvider(monacoInstance) {
  if (!monacoInstance?.languages?.registerCompletionItemProvider) return null;

  return monacoInstance.languages.registerCompletionItemProvider('jbeam', {
    triggerCharacters: ['"', '|', '$'],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn
      };

      const fullText = model.getValue();
      const { nodeIds, varNames } = extractCompletionSymbols(fullText);
      const Kind = monacoInstance.languages.CompletionItemKind;

      const suggestions = [];

      for (const bType of JBEAM_BEAM_TYPES) {
        suggestions.push({
          label: bType.label,
          kind: Kind.EnumMember,
          detail: bType.detail,
          insertText: bType.label,
          range
        });
      }

      for (const sec of JBEAM_SECTIONS) {
        suggestions.push({
          label: sec,
          kind: Kind.Keyword,
          detail: 'JBeam Section',
          insertText: sec,
          range
        });
      }

      for (const prop of JBEAM_PROPERTIES) {
        suggestions.push({
          label: prop,
          kind: Kind.Property,
          detail: 'BeamNG Physics Property',
          insertText: prop,
          range
        });
      }

      for (const v of varNames) {
        suggestions.push({
          label: v,
          kind: Kind.Variable,
          detail: 'Declared JBeam $variable',
          insertText: v,
          range
        });
      }

      for (const nid of nodeIds) {
        suggestions.push({
          label: nid,
          kind: Kind.Reference,
          detail: 'JBeam Node ID',
          insertText: nid,
          range
        });
      }

      return { suggestions };
    }
  });
}
