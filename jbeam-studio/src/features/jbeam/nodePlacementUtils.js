/**
 * Pure utilities for smart JBeam node naming, mirror-mode pairing,
 * and Monaco cursor context detection inside `"nodes"` sections.
 */
import { decodeWithMeta } from './sjsonParser.js';

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes a user-typed node base name so lowercase `l` and `r`
 * (reserved strictly for left/right side suffixes) are converted to uppercase `L` / `R`.
 */
export function sanitizeNodeBaseName(rawName) {
  if (typeof rawName !== 'string') return '';
  return rawName.replace(/l/g, 'L').replace(/r/g, 'R');
}

/**
 * Extracts the base prefix from an existing node ID by stripping trailing
 * digits and strictly lowercase left/right side suffixes (l/r/ll/rr).
 * Uppercase L/R are treated as part of the base name, never as side suffixes.
 * Examples:
 *  - "r4rr"   -> "r"
 *  - "q9l"    -> "q"
 *  - "em1r"   -> "em"
 *  - "f3l"    -> "f"
 *  - "f3"     -> "f"
 *  - "fl"     -> "f"
 *  - "fr"     -> "f"
 *  - "fffflr" -> "ffff"
 *  - "fL1r"   -> "fL"
 */
export function extractNodeBaseName(nodeId) {
  if (!nodeId || typeof nodeId !== 'string') return '';
  const trimmed = nodeId.trim();
  if (!trimmed) return '';

  // 1. Numbered node ID (case-sensitive for l/r side suffix): e.g. "r4rr" -> "r", "fL1r" -> "fL"
  const numMatch = trimmed.match(/^(.+?)\d+[lr]*$/);
  if (numMatch) {
    return numMatch[1] || trimmed;
  }

  // 2. Unnumbered lowercase side suffix: e.g. "fl"/"fr" -> "f", "fffl" -> "fff", "fffflr" -> "ffff"
  const sideMatch = trimmed.match(/^(.+?)[lr]+$/);
  if (sideMatch && sideMatch[1].length > 0) {
    return sideMatch[1];
  }

  return trimmed;
}

/**
 * Resolves the next node ID for node placement, handling:
 *  - Custom base names (no premature number if the base name is unused)
 *  - Bidirectional mirror edge cases:
 *      n3l/n3r exist, mirror OFF -> places n3 (no increment)
 *      n3 exists, mirror ON -> places n3r/n3l (no increment)
 *  - Collision-free incrementing once both or the active mode's slot is occupied
 */
export function resolveNextNodeId({
  baseName = '',
  existingNodeIds = new Set(),
  isSymmetric = false,
  xCoord = 0
}) {
  const existing =
    existingNodeIds instanceof Set ? existingNodeIds : new Set(existingNodeIds || []);
  const rawBase = String(baseName || '').trim();
  const base = rawBase || 'n';
  const isDefaultBase = rawBase === '';
  const side = xCoord < 0 ? 'r' : 'l';
  const esc = escapeRegex(base);

  const numRegex = new RegExp(`^${esc}(\\d+)(?:l|r|ll|rr)?$`);
  let maxNum = 0;
  for (const nid of existing) {
    const m = String(nid).match(numRegex);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  const hasBareBase = existing.has(base);
  const hasBasePair = existing.has(`${base}r`) || existing.has(`${base}l`);

  // No numbered variants exist yet for this base name
  if (maxNum === 0) {
    if (!isDefaultBase) {
      if (!isSymmetric && !hasBareBase) {
        return base;
      }
      if (isSymmetric && !hasBasePair) {
        return `${base}${side}`;
      }
    }
    // Start numbering at 1
    let num = 1;
    if (isSymmetric) {
      while (existing.has(`${base}${num}r`) || existing.has(`${base}${num}l`)) {
        num++;
      }
      return `${base}${num}${side}`;
    }
    while (existing.has(`${base}${num}`)) {
      num++;
    }
    return `${base}${num}`;
  }

  // Numbered variants exist (maxNum >= 1): check current maxNum slot first for bidirectional parity
  if (isSymmetric) {
    const rightId = `${base}${maxNum}r`;
    const leftId = `${base}${maxNum}l`;
    if (!existing.has(rightId) && !existing.has(leftId)) {
      return `${base}${maxNum}${side}`;
    }
    let num = maxNum + 1;
    while (existing.has(`${base}${num}r`) || existing.has(`${base}${num}l`)) {
      num++;
    }
    return `${base}${num}${side}`;
  } else {
    const bareId = `${base}${maxNum}`;
    if (!existing.has(bareId)) {
      return bareId;
    }
    let num = maxNum + 1;
    while (existing.has(`${base}${num}`)) {
      num++;
    }
    return `${base}${num}`;
  }
}

/**
 * Inspects the JBeam document around the Monaco cursor line (1-based).
 * If the cursor is inside a `"nodes"` section, returns:
 *  - inNodesSection: true
 *  - partName: containing part name
 *  - insertAfterLine: 0-based line index to insert after
 *  - activeGroup: active {"group": ...} at cursor line
 *  - detectedBaseName: inferred node prefix from nearby node rows
 */
export function detectCursorNodeContext(sourceText, cursorLine1Based, preferredPartName = null) {
  const empty = {
    inNodesSection: false,
    partName: preferredPartName || null,
    insertAfterLine: null,
    activeGroup: '',
    activeGroupLine: null,
    activeGroupIndent: '',
    activeGroupText: '',
    activeComment: '',
    activeCommentLine: null,
    activeCommentIndent: '',
    detectedBaseName: ''
  };

  if (!sourceText || typeof cursorLine1Based !== 'number' || cursorLine1Based < 1) {
    return empty;
  }

  let dataBundle;
  try {
    dataBundle = decodeWithMeta(sourceText, 'document.jbeam', false);
  } catch {
    return empty;
  }

  const parts = dataBundle?.data;
  if (!parts || typeof parts !== 'object') return empty;

  const cursorLine = cursorLine1Based - 1; // 0-based
  const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
  const orderedKeys =
    preferredPartName && partKeys.includes(preferredPartName)
      ? [preferredPartName, ...partKeys.filter((k) => k !== preferredPartName)]
      : partKeys;

  let matchedPart = null;
  let nodesRange = null;
  for (const pk of orderedKeys) {
    const r = parts[pk]?.nodes?.__meta?.range;
    if (Array.isArray(r) && cursorLine >= r[0] && cursorLine <= r[2]) {
      matchedPart = pk;
      nodesRange = r;
      break;
    }
  }

  if (!matchedPart || !nodesRange) {
    return empty;
  }

  const lines = sourceText.split('\n');
  const startLine = nodesRange[0];
  const endLine = nodesRange[2];

  // Clamp insertAfterLine inside [startLine, endLine - 1]
  // If cursor is on the closing ']' line (endLine), insert at the end of the section (before ']')
  const scanEnd = Math.min(cursorLine, endLine - 1);

  let activeGroup = '';
  let activeGroupLine = null;
  let activeGroupIndent = '';
  let activeGroupText = '';
  let activeComment = '';
  let activeCommentLine = null;
  let activeCommentIndent = '';
  let lastRowLine = startLine;
  let lastNodeIdAbove = '';

  const groupRegex = /\{\s*"group"\s*:\s*(?:"([^"]*)"|\[\s*([^\]]*)\]|null)/;
  const nodeRowRegex = /^\s*\[\s*"([^"]+)"\s*,/;

  for (let i = startLine; i <= scanEnd; i++) {
    const raw = lines[i] || '';
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('//')) {
      const cText = trimmed.replace(/^\/\/\s*/, '').trim();
      if (cText) {
        activeComment = cText;
        activeCommentLine = i + 1;
        const indentMatch = raw.match(/^(\s*)/);
        activeCommentIndent = indentMatch ? indentMatch[1] : '';
      }
      lastRowLine = i;
      continue;
    }

    // Skip the table header row ["id", "posX", "posY", "posZ"]
    if (
      trimmed.startsWith('[') &&
      trimmed.includes('"id"') &&
      (trimmed.includes('"posX"') || trimmed.includes('"posY"'))
    ) {
      lastRowLine = i;
      continue;
    }

    const gm = trimmed.match(groupRegex);
    if (gm) {
      let nextGroup = '';
      if (gm[1] !== undefined) {
        nextGroup = gm[1].trim();
      } else if (gm[2] !== undefined) {
        const firstMatch = gm[2].match(/"([^"]*)"/);
        nextGroup = firstMatch ? firstMatch[1].trim() : '';
      }
      if (!nextGroup) {
        // {"group": ""}, {"group": []}, or {"group": null} resets the active group
        activeGroup = '';
        activeGroupLine = null;
        activeGroupIndent = '';
        activeGroupText = '';
      } else {
        activeGroup = nextGroup;
        activeGroupLine = i + 1;
        const indentMatch = raw.match(/^(\s*)/);
        activeGroupIndent = indentMatch ? indentMatch[1] : '';
        activeGroupText = trimmed.replace(/,\s*$/, '');
      }
      lastRowLine = i;
      continue;
    }

    const nm = trimmed.match(nodeRowRegex);
    if (nm) {
      lastNodeIdAbove = nm[1];
      lastRowLine = i;
      continue;
    }

    if (trimmed.startsWith('{')) {
      lastRowLine = i;
    }
  }

  // If no node row was found above cursor, peek below cursor within the same nodes section
  let nearestNodeId = lastNodeIdAbove;
  if (!nearestNodeId) {
    for (let i = scanEnd + 1; i < endLine; i++) {
      const trimmed = (lines[i] || '').trim();
      const nm = trimmed.match(nodeRowRegex);
      if (nm && nm[1] !== 'id') {
        nearestNodeId = nm[1];
        break;
      }
    }
  }

  const detectedBaseName = nearestNodeId ? extractNodeBaseName(nearestNodeId) : '';

  return {
    inNodesSection: true,
    partName: matchedPart,
    insertAfterLine: cursorLine === endLine ? null : lastRowLine,
    activeGroup,
    activeGroupLine,
    activeGroupIndent,
    activeGroupText,
    activeComment,
    activeCommentLine,
    activeCommentIndent,
    detectedBaseName
  };
}

/**
 * Extracts all comment-delimited sections inside `"nodes"` for a part,
 * along with the unique node base prefixes used in each section and the
 * last line index of that section (for targeted insertion).
 */
export function extractNodeCommentSections(sourceText, preferredPartName = null) {
  if (!sourceText || typeof sourceText !== 'string') return [];

  let dataBundle;
  try {
    dataBundle = decodeWithMeta(sourceText, 'document.jbeam', false);
  } catch {
    return [];
  }

  const parts = dataBundle?.data;
  if (!parts || typeof parts !== 'object') return [];
  const partKeys = Object.keys(parts).filter((k) => k !== '__meta');
  const targetPart =
    preferredPartName && parts[preferredPartName] ? preferredPartName : partKeys[0];
  const nodesRange = targetPart ? parts[targetPart]?.nodes?.__meta?.range : null;
  if (!Array.isArray(nodesRange)) return [];

  const lines = sourceText.split('\n');
  const startLine = nodesRange[0];
  const endLine = nodesRange[2];
  const groupRegex = /\{\s*"group"\s*:\s*(?:"([^"]*)"|\[\s*"([^"]*)"|null)/;
  const nodeRowRegex = /^\s*\[\s*"([^"]+)"\s*,/;

  const sectionsMap = new Map();
  let currentGroup = '';
  let currentSection = null;

  for (let i = startLine; i < endLine; i++) {
    const trimmed = (lines[i] || '').trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('//')) {
      const cText = trimmed.replace(/^\/\/\s*/, '').trim();
      if (!cText) continue;
      if (!sectionsMap.has(cText)) {
        sectionsMap.set(cText, {
          comment: cText,
          group: currentGroup,
          baseNames: [],
          lastLine: i
        });
      }
      currentSection = sectionsMap.get(cText);
      currentSection.lastLine = i;
      continue;
    }

    const gm = trimmed.match(groupRegex);
    if (gm) {
      currentGroup = gm[1] !== undefined ? gm[1] : gm[2] !== undefined ? gm[2] : '';
      if (currentSection && currentSection.baseNames.length === 0) {
        currentSection.group = currentGroup;
        currentSection.lastLine = i;
      } else {
        // A group can contain multiple sections; entering a new group ends the previous section
        currentSection = null;
      }
      continue;
    }

    const nm = trimmed.match(nodeRowRegex);
    if (nm && nm[1] !== 'id') {
      if (currentSection) {
        const base = extractNodeBaseName(nm[1]);
        if (base && !currentSection.baseNames.includes(base)) {
          currentSection.baseNames.push(base);
        }
        currentSection.lastLine = i;
      }
    }
  }

  return Array.from(sectionsMap.values());
}
