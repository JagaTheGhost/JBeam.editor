/**
 * JBeam Studio - Lossless AST Helpers for Vehicle Systems
 * Handles adding, moving/rotating (3D TransformControls sync), editing, and deleting
 * Triggers (triggers2 / triggers), Spotlights / Pointlights, Modular Bulbs (slots2),
 * Props, and Internal Cameras cleanly in .jbeam files.
 */
import {
  replaceRangeInText,
  insertRowsIntoSectionLossless,
  deleteRowFromSectionLossless
} from '../jbeam/astUpdater.js';
import {
  triggerRow,
  triggerLinkRows,
  bulbSlotRow,
  needsActionsEnabled
} from '../jbeam/systemPlacers.js';

function fmtN(n, dec = 4) {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(dec));
}

function fmtVecObj(arr, dec = 4) {
  return `{"x":${fmtN(arr[0], dec)}, "y":${fmtN(arr[1], dec)}, "z":${fmtN(arr[2], dec)}}`;
}

/**
 * Inserts a new trigger (plus optional triggerEventLinks2 action binding) into a JBeam part.
 */
export function insertTriggerLossless(sourceText, partName, triggerDef) {
  if (!sourceText || !triggerDef?.id) {
    return { updatedText: sourceText, error: 'Missing trigger definition' };
  }
  const rowStr = triggerRow({
    id: triggerDef.id,
    idRef: triggerDef.idRef || 'main',
    idX: triggerDef.idX || 'main',
    idY: triggerDef.idY || 'main',
    type: triggerDef.type === 'sphere' ? 'sphere' : 'box',
    size: triggerDef.size || { x: 0.14, y: 0.04, z: 0.08 },
    pos: triggerDef.pos || { x: 0, y: 0, z: 0.85 },
    color: triggerDef.color || [1, 0.5, 0, 1]
  });

  const sec = triggerDef.sectionName || 'triggers2';
  let res = insertRowsIntoSectionLossless(
    sourceText,
    partName,
    sec,
    [rowStr],
    '["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"]'
  );
  if (res.error) return res;

  if (triggerDef.action) {
    const linkRows = triggerLinkRows({
      id: triggerDef.id,
      action: triggerDef.action,
      action2: triggerDef.action2
    });
    if (linkRows.length > 0) {
      const linkSec = sec === 'triggers2' ? 'triggerEventLinks2' : 'triggerEventLinks';
      const linkHeader =
        linkSec === 'triggerEventLinks2'
          ? '["triggerId:triggers2", "triggerInput", "inputAction"]'
          : '["triggerId:triggers", "triggerInput", "inputAction"]';
      const linkRes = insertRowsIntoSectionLossless(
        res.updatedText,
        partName,
        linkSec,
        linkRows,
        linkHeader
      );
      if (!linkRes.error && linkRes.updatedText) {
        res = linkRes;
      }
    }
    const actRowStr = `[${JSON.stringify(triggerDef.action)}]`;
    if (needsActionsEnabled(triggerDef.action) && !res.updatedText.includes(actRowStr)) {
      const actRes = insertRowsIntoSectionLossless(
        res.updatedText,
        partName,
        'actionsEnabled',
        [actRowStr],
        '["id"]'
      );
      if (!actRes.error && actRes.updatedText) {
        res = actRes;
      }
    }
  }
  return res;
}

/**
 * Inserts a new Spotlight / Pointlight or standard Prop row into `props`.
 */
export function insertPropLossless(sourceText, partName, propDef) {
  if (!sourceText || !propDef?.mesh) {
    return { updatedText: sourceText, error: 'Missing prop mesh/type' };
  }
  const idRef = propDef.idRef || 'f1r';
  const idX = propDef.idX || 'f1l';
  const idY = propDef.idY || 'f2r';
  const func = propDef.func || (propDef.mesh === 'SPOTLIGHT' ? 'lowhighbeam' : 'steering');
  const pos = propDef.pos || { x: 0, y: -1.8, z: 0.72 };
  const rot =
    propDef.rot || (propDef.mesh === 'SPOTLIGHT' ? { x: 0, y: 0, z: 180 } : { x: 0, y: 0, z: 0 });
  const opts = {
    baseTranslationGlobal: { x: fmtN(pos.x), y: fmtN(pos.y), z: fmtN(pos.z) }
  };

  if (propDef.mesh === 'SPOTLIGHT' || propDef.mesh === 'POINTLIGHT') {
    opts.baseRotationGlobal = { x: fmtN(rot.x, 2), y: fmtN(rot.y, 2), z: fmtN(rot.z, 2) };
    opts.lightColor = propDef.lightColor || { r: 255, g: 245, b: 220, a: 255 };
    opts.lightBrightness = Number(propDef.brightness) || 0.8;
    opts.lightRange = Number(propDef.range) || 70;
    if (propDef.mesh === 'SPOTLIGHT') {
      opts.lightOuterAngle = Number(propDef.outerAngle) || 55;
      opts.lightInnerAngle = Number(propDef.innerAngle) || 28;
    }
    opts.flareName = 'vehicleHeadLightFlare';
    opts.flareScale = 0.09;
  }

  const rowStr =
    `[${JSON.stringify(func)}, ${JSON.stringify(propDef.mesh)}, ${JSON.stringify(idRef)}, ${JSON.stringify(idX)}, ${JSON.stringify(idY)}, ` +
    `${fmtVecObj(propDef.baseRotation || [0, 0, 0], 2)}, ${fmtVecObj(propDef.rotation || [0, 0, 0], 2)}, ` +
    `${fmtVecObj(propDef.translation || [0, 0, 0], 3)}, ${fmtN(propDef.min ?? 0)}, ${fmtN(propDef.max ?? 1)}, ${fmtN(propDef.offset ?? 0)}, ${fmtN(propDef.multiplier ?? 1)}, ${JSON.stringify(opts)}]`;

  return insertRowsIntoSectionLossless(
    sourceText,
    partName,
    'props',
    [rowStr],
    '["func", "mesh", "idRef:", "idX:", "idY:", "baseRotation", "rotation", "translation", "min", "max", "offset", "multiplier"]'
  );
}

/**
 * Inserts a modular 0.40 slots2 bulb entry using systemPlacers.bulbSlotRow().
 */
export function insertBulbSlotLossless(sourceText, partName, bulbDef) {
  if (!sourceText || !bulbDef?.slotName) {
    return { updatedText: sourceText, error: 'Missing bulb slot definition' };
  }
  const rowStr = bulbSlotRow(bulbDef);
  return insertRowsIntoSectionLossless(
    sourceText,
    partName,
    'slots2',
    [rowStr],
    '["name", "allowTypes", "denyTypes", "default", "description"]'
  );
}

/**
 * Inserts a new internal camera into `camerasInternal`.
 */
export function insertCameraLossless(sourceText, partName, camDef) {
  if (!sourceText || !camDef?.camType) {
    return { updatedText: sourceText, error: 'Missing camera definition' };
  }
  const refs = camDef.refNodes || ['f6r', 'f6l', 'f5r', 'f5l', 'p1r', 'p1l'];
  const rowStr =
    `[${JSON.stringify(camDef.camType)}, ${fmtN(camDef.x ?? 0, 3)}, ${fmtN(camDef.y ?? -0.5, 3)}, ${fmtN(camDef.z ?? 1.22, 3)}, ` +
    `${fmtN(camDef.fov ?? 65, 1)}, ${refs
      .slice(0, 6)
      .map((r) => JSON.stringify(r))
      .join(', ')}]`;

  return insertRowsIntoSectionLossless(
    sourceText,
    partName,
    'camerasInternal',
    [rowStr],
    '["type", "x", "y", "z", "fov", "id1:", "id2:", "id3:", "id4:", "id5:", "id6:"]'
  );
}

/**
 * Inserts a new mirror row into `mirrors`.
 */
export function insertMirrorLossless(sourceText, partName, mirrorDef) {
  const mesh = String(mirrorDef?.mesh || '').trim();
  if (!sourceText || !partName || !mesh) {
    return { updatedText: sourceText, error: 'Missing mirror mesh name or part' };
  }
  const idRef = String(mirrorDef?.idRef || 'main').trim() || 'main';
  const idX = String(mirrorDef?.idX || idRef).trim() || idRef;
  const idY = String(mirrorDef?.idY || idRef).trim() || idRef;
  const t = mirrorDef?.refBaseTranslation || [0, 0, 0];
  const r = mirrorDef?.baseRotationGlobal || [0, 0, 0];
  const rowStr =
    `[${JSON.stringify(mesh)}, ${JSON.stringify(idRef)}, ${JSON.stringify(idX)}, ${JSON.stringify(idY)}, ` +
    `{"refBaseTranslation":${fmtVecObj(t, 4)}, "baseRotationGlobal":${fmtVecObj(r, 2)}}]`;

  return insertRowsIntoSectionLossless(
    sourceText,
    partName,
    'mirrors',
    [rowStr],
    '["mesh", "idRef:", "idX:", "idY:", "options"]'
  );
}

/**
 * Inserts a new GlowMap entry into `glowMap` dictionary of a JBeam part.
 */
export function insertGlowMapLossless(sourceText, partName, glowDef) {
  const materialKey = String(glowDef?.materialKey || '').trim();
  if (!sourceText || !partName || !materialKey) {
    return { updatedText: sourceText, error: 'Missing GlowMap material key or part' };
  }
  const fnVal = String(glowDef?.simpleFunction || 'lowhighbeam').trim() || 'lowhighbeam';
  const entryObj = {
    simpleFunction: fnVal,
    off: String(glowDef?.off ?? ''),
    on: String(glowDef?.on ?? ''),
    on_intense: String(glowDef?.on_intense ?? '')
  };
  const entryStr = `${JSON.stringify(materialKey)}: ${JSON.stringify(entryObj)}`;

  // Check if glowMap section already exists in this part
  const partRe = new RegExp(
    `(["']${partName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']\\s*:\\s*\\{)`,
    'i'
  );
  const partMatch = partRe.exec(sourceText);
  if (!partMatch) {
    return { updatedText: sourceText, error: `Part "${partName}" not found in source` };
  }

  const afterPart = sourceText.slice(partMatch.index + partMatch[0].length);
  const gmRe = /("glowMap"\s*:\s*\{)/;
  const gmMatch = gmRe.exec(afterPart);
  if (gmMatch) {
    const insertAt = partMatch.index + partMatch[0].length + gmMatch.index + gmMatch[0].length;
    const rest = sourceText.slice(insertAt).trimStart();
    const needsComma = !rest.startsWith('}');
    const updatedText =
      sourceText.slice(0, insertAt) +
      `\n        ${entryStr}${needsComma ? ',' : ''}` +
      sourceText.slice(insertAt);
    return { updatedText, error: null };
  }

  const insertAt = partMatch.index + partMatch[0].length;
  const updatedText =
    sourceText.slice(0, insertAt) +
    `\n    "glowMap": {\n        ${entryStr}\n    },` +
    sourceText.slice(insertAt);
  return { updatedText, error: null };
}

/**
 * Replaces a top-level element inside a JSON/SJSON array row `[c0, c1, ...]` while preserving formatting.
 */
function replaceRowArrayCell(slice, colIndex, replacementText) {
  const openIdx = slice.indexOf('[');
  const closeIdx = slice.lastIndexOf(']');
  if (openIdx === -1 || closeIdx <= openIdx) return slice;

  const cells = [];
  let cellStart = openIdx + 1;
  let inString = false;
  let escaped = false;
  let depthBrace = 0;
  let depthBracket = 1;

  for (let i = openIdx + 1; i <= closeIdx; i++) {
    const ch = slice[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depthBrace++;
    } else if (ch === '}') {
      if (depthBrace > 0) depthBrace--;
    } else if (ch === '[') {
      depthBracket++;
    } else if (ch === ']') {
      depthBracket--;
      if (depthBracket === 0) {
        cells.push([cellStart, i]);
        break;
      }
    } else if (ch === ',' && depthBracket === 1 && depthBrace === 0) {
      cells.push([cellStart, i]);
      cellStart = i + 1;
    }
  }

  if (colIndex < 0 || colIndex >= cells.length) return slice;
  const [rawStart, rawEnd] = cells[colIndex];
  const rawToken = slice.slice(rawStart, rawEnd);
  const leadingWs = (rawToken.match(/^\s*/) || [''])[0];
  const trailingWs = (rawToken.match(/\s*$/) || [''])[0];
  return slice.slice(0, rawStart) + leadingWs + replacementText + trailingWs + slice.slice(rawEnd);
}

/**
 * Replaces or inserts any JSON value (string, number, boolean, or single-level {...}) for a key inside a JBeam row/object snippet.
 */
function upsertAnyValueKeyInSlice(slice, keyName, valueLiteralStr) {
  const escapedKey = keyName.replace('$', '\\$');
  const re = new RegExp(
    `("${escapedKey}"\\s*:\\s*)(?:"(?:[^"\\\\]|\\\\.)*"|\\{[^}]*\\}|true|false|null|[-\\d.eE+]+)`,
    'i'
  );
  if (re.test(slice)) {
    return slice.replace(re, `$1${valueLiteralStr}`);
  }
  const optObjClose = /\}(\s*\]?\s*)$/;
  if (optObjClose.test(slice)) {
    return slice.replace(optObjClose, `, "${keyName}": ${valueLiteralStr}}$1`);
  }
  return slice;
}

/**
 * Replaces or inserts an `{...}` object literal key inside a single JBeam row/object snippet.
 */
function upsertObjectKeyInSlice(slice, keyName, objLiteralStr) {
  return upsertAnyValueKeyInSlice(slice, keyName, objLiteralStr);
}

/**
 * Replaces or inserts an `{x, y, z}` vector key inside a single JBeam row snippet.
 */
function upsertVectorKeyInSlice(slice, keyName, vecArr, dec = 4) {
  return upsertObjectKeyInSlice(slice, keyName, fmtVecObj(vecArr, dec));
}

/**
 * Replaces or inserts a `$variable` inside a slots2 `"variables": { ... }` object block.
 */
function upsertBulbVarInSlice(slice, keyName, val) {
  const formatted = typeof val === 'string' ? JSON.stringify(val) : String(fmtN(val, 4));
  const escapedKey = keyName.replace('$', '\\$');
  const re = new RegExp(`("${escapedKey}"\\s*:\\s*)(?:"[^"]*"|[-\\d.eE+]+)`, 'i');
  if (re.test(slice)) {
    return slice.replace(re, `$1${formatted}`);
  }
  const varsMatch = slice.match(/("variables"\s*:\s*\{)/i);
  if (varsMatch && varsMatch.index !== undefined) {
    const startBrace = varsMatch.index + varsMatch[1].length - 1;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = startBrace; i < slice.length; i++) {
      const ch = slice[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const inner = slice.slice(startBrace + 1, i).trim();
          const sep = inner.length > 0 && !inner.endsWith(',') ? ', ' : '';
          return slice.slice(0, i) + `${sep}"${keyName}":${formatted}` + slice.slice(i);
        }
      }
    }
  }
  return upsertScalarKeyInSlice(slice, keyName, val);
}

/**
 * Replaces or sets a scalar numeric key inside a single JBeam row/object snippet.
 */
function upsertScalarKeyInSlice(slice, keyName, val) {
  const formatted = typeof val === 'string' ? JSON.stringify(val) : String(fmtN(val, 4));
  const re = new RegExp(`("${keyName.replace('$', '\\$')}"\\s*:\\s*)(?:"[^"]*"|[-\\d.eE+]+)`, 'i');
  if (re.test(slice)) {
    return slice.replace(re, `$1${formatted}`);
  }
  const optObjClose = /\}(\s*\]?\s*)$/;
  if (optObjClose.test(slice)) {
    return slice.replace(optObjClose, `, "${keyName}": ${formatted}}$1`);
  }
  return slice;
}

/**
 * Losslessly updates placement / rotation / properties on an existing system item using its AST range.
 */
export function updateSystemItemInText(sourceText, item, updates = {}) {
  if (!sourceText || !item?.__meta?.range) {
    return { updatedText: sourceText, modified: false, error: 'Missing item AST source range' };
  }

  const range = item.__meta.range;
  const lines = sourceText.split('\n');
  const slice =
    range[0] === range[2]
      ? lines[range[0]].slice(range[1], range[3])
      : [
          lines[range[0]].slice(range[1]),
          ...lines.slice(range[0] + 1, range[2]),
          lines[range[2]].slice(0, range[3])
        ].join('\n');

  let nextSlice = slice;

  if (item.kind === 'bulb') {
    if (updates.origin) {
      nextSlice = upsertBulbVarInSlice(nextSlice, '$posX', updates.origin[0]);
      nextSlice = upsertBulbVarInSlice(nextSlice, '$posY', updates.origin[1]);
      nextSlice = upsertBulbVarInSlice(nextSlice, '$posZ', updates.origin[2]);
    }
    if (updates.rot) {
      nextSlice = upsertBulbVarInSlice(nextSlice, '$rotX', updates.rot[0]);
      nextSlice = upsertBulbVarInSlice(nextSlice, '$rotY', updates.rot[1]);
      nextSlice = upsertBulbVarInSlice(nextSlice, '$rotZ', updates.rot[2]);
    }
    if (updates.electric !== undefined)
      nextSlice = upsertBulbVarInSlice(nextSlice, '$electric', String(updates.electric));
    if (updates.range !== undefined && Number.isFinite(Number(updates.range)))
      nextSlice = upsertBulbVarInSlice(nextSlice, '$lightRange', Number(updates.range));
    if (updates.outerAngle !== undefined && Number.isFinite(Number(updates.outerAngle)))
      nextSlice = upsertBulbVarInSlice(nextSlice, '$lightOuterAngle', Number(updates.outerAngle));
    if (updates.idRef !== undefined)
      nextSlice = upsertBulbVarInSlice(nextSlice, '$nodeRef', String(updates.idRef));
    if (updates.idX !== undefined)
      nextSlice = upsertBulbVarInSlice(nextSlice, '$nodeX', String(updates.idX));
    if (updates.idY !== undefined)
      nextSlice = upsertBulbVarInSlice(nextSlice, '$nodeY', String(updates.idY));
    if (updates.deformGroup !== undefined)
      nextSlice = upsertBulbVarInSlice(nextSlice, '$deformGroup', String(updates.deformGroup));
  } else if (item.kind === 'mirror') {
    if (updates.mesh !== undefined && String(updates.mesh).trim()) {
      nextSlice = replaceRowArrayCell(nextSlice, 0, JSON.stringify(String(updates.mesh).trim()));
    }
    if (updates.idRef !== undefined && String(updates.idRef).trim()) {
      nextSlice = replaceRowArrayCell(nextSlice, 1, JSON.stringify(String(updates.idRef).trim()));
    }
    if (updates.idX !== undefined && String(updates.idX).trim()) {
      nextSlice = replaceRowArrayCell(nextSlice, 2, JSON.stringify(String(updates.idX).trim()));
    }
    if (updates.idY !== undefined && String(updates.idY).trim()) {
      nextSlice = replaceRowArrayCell(nextSlice, 3, JSON.stringify(String(updates.idY).trim()));
    }
    if (updates.refBaseTranslation) {
      nextSlice = upsertObjectKeyInSlice(
        nextSlice,
        'refBaseTranslation',
        fmtVecObj(updates.refBaseTranslation, 4)
      );
    }
    if (updates.baseRotationGlobal) {
      nextSlice = upsertObjectKeyInSlice(
        nextSlice,
        'baseRotationGlobal',
        fmtVecObj(updates.baseRotationGlobal, 2)
      );
    }
  } else if (item.kind === 'hydro') {
    if (updates.inputSource !== undefined)
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'inputSource', String(updates.inputSource));
    if (updates.inLimit !== undefined && Number.isFinite(Number(updates.inLimit)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'inLimit', Number(updates.inLimit));
    if (updates.outLimit !== undefined && Number.isFinite(Number(updates.outLimit)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'outLimit', Number(updates.outLimit));
    if (updates.inRate !== undefined && Number.isFinite(Number(updates.inRate)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'inRate', Number(updates.inRate));
    if (updates.outRate !== undefined && Number.isFinite(Number(updates.outRate)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'outRate', Number(updates.outRate));
  } else if (item.kind === 'glowMap') {
    if (updates.off !== undefined) {
      nextSlice = upsertAnyValueKeyInSlice(nextSlice, 'off', JSON.stringify(String(updates.off)));
    }
    if (updates.on !== undefined) {
      nextSlice = upsertAnyValueKeyInSlice(nextSlice, 'on', JSON.stringify(String(updates.on)));
    }
    if (updates.on_intense !== undefined) {
      nextSlice = upsertAnyValueKeyInSlice(
        nextSlice,
        'on_intense',
        JSON.stringify(String(updates.on_intense))
      );
    }
    if (updates.simpleFunction !== undefined) {
      nextSlice = upsertAnyValueKeyInSlice(
        nextSlice,
        'simpleFunction',
        JSON.stringify(updates.simpleFunction)
      );
    }
  } else if (item.kind === 'camera') {
    if (updates.pos) {
      const m = nextSlice.match(
        /^(\[\s*"[^"]*"\s*,\s*)([-\d.]+)(\s*,\s*)([-\d.]+)(\s*,\s*)([-\d.]+)(\s*,\s*)([-\d.]+)/
      );
      if (m) {
        const fovVal =
          updates.fov !== undefined && Number.isFinite(Number(updates.fov))
            ? fmtN(updates.fov, 1)
            : m[8];
        nextSlice = nextSlice.replace(
          m[0],
          `${m[1]}${fmtN(updates.pos[0], 3)}${m[3]}${fmtN(updates.pos[1], 3)}${m[5]}${fmtN(updates.pos[2], 3)}${m[7]}${fovVal}`
        );
      }
    } else if (updates.fov !== undefined && Number.isFinite(Number(updates.fov))) {
      const m = nextSlice.match(
        /^(\[\s*"[^"]*"\s*,\s*[-\d.]+\s*,\s*[-\d.]+\s*,\s*[-\d.]+\s*,\s*)([-\d.]+)/
      );
      if (m) {
        nextSlice = nextSlice.replace(m[0], `${m[1]}${fmtN(updates.fov, 1)}`);
      }
    }
  } else if (item.kind === 'trigger') {
    const isLegacy = item.sectionName === 'triggers';
    const refOffset = isLegacy ? 2 : 1;
    if (updates.id !== undefined && String(updates.id).trim()) {
      nextSlice = replaceRowArrayCell(nextSlice, 0, JSON.stringify(String(updates.id).trim()));
    }
    if (updates.idRef !== undefined)
      nextSlice = replaceRowArrayCell(nextSlice, refOffset, JSON.stringify(String(updates.idRef)));
    if (updates.idX !== undefined)
      nextSlice = replaceRowArrayCell(
        nextSlice,
        refOffset + 1,
        JSON.stringify(String(updates.idX))
      );
    if (updates.idY !== undefined)
      nextSlice = replaceRowArrayCell(
        nextSlice,
        refOffset + 2,
        JSON.stringify(String(updates.idY))
      );

    if (updates.baseTranslationGlobal) {
      nextSlice = upsertVectorKeyInSlice(
        nextSlice,
        'baseTranslationGlobal',
        updates.baseTranslationGlobal,
        4
      );
    } else if (updates.baseTranslation) {
      if (/"baseTranslation"\s*:/i.test(nextSlice)) {
        nextSlice = upsertVectorKeyInSlice(
          nextSlice,
          'baseTranslation',
          updates.baseTranslation,
          4
        );
      } else {
        const objMatches = [...nextSlice.matchAll(/\{[^}]*\}/g)];
        const baseTransIdx = item.type === 'sphere' ? 3 : 4;
        if (objMatches.length > baseTransIdx) {
          const targetObj = objMatches[baseTransIdx];
          const replacement = fmtVecObj(updates.baseTranslation, 4);
          nextSlice =
            nextSlice.slice(0, targetObj.index) +
            replacement +
            nextSlice.slice(targetObj.index + targetObj[0].length);
        }
      }
    }
    if (updates.baseRotation) {
      if (/"baseRotation"\s*:/i.test(nextSlice)) {
        nextSlice = upsertVectorKeyInSlice(nextSlice, 'baseRotation', updates.baseRotation, 2);
      } else {
        const objMatches = [...nextSlice.matchAll(/\{[^}]*\}/g)];
        const targetIdx = item.type === 'sphere' ? 0 : 1;
        if (
          objMatches.length > targetIdx &&
          !/"baseRotationGlobal"/i.test(objMatches[targetIdx][0])
        ) {
          const targetObj = objMatches[targetIdx];
          nextSlice =
            nextSlice.slice(0, targetObj.index) +
            fmtVecObj(updates.baseRotation, 2) +
            nextSlice.slice(targetObj.index + targetObj[0].length);
        }
      }
    }
    if (updates.size) {
      if (item.type === 'sphere') {
        const numSz = Array.isArray(updates.size) ? updates.size[0] : updates.size;
        nextSlice = nextSlice.replace(/("sphere"\s*,\s*)([-\d.]+)/i, `$1${fmtN(numSz, 4)}`);
      } else {
        const objMatches = [...nextSlice.matchAll(/\{[^}]*\}/g)];
        if (objMatches.length > 0) {
          const targetObj = objMatches[0];
          nextSlice =
            nextSlice.slice(0, targetObj.index) +
            fmtVecObj(updates.size, 4) +
            nextSlice.slice(targetObj.index + targetObj[0].length);
        }
      }
    }
  } else if (item.kind === 'light' || item.kind === 'prop') {
    if (updates.func !== undefined)
      nextSlice = replaceRowArrayCell(nextSlice, 0, JSON.stringify(String(updates.func)));
    if (updates.idRef !== undefined)
      nextSlice = replaceRowArrayCell(nextSlice, 2, JSON.stringify(String(updates.idRef)));
    if (updates.idX !== undefined)
      nextSlice = replaceRowArrayCell(nextSlice, 3, JSON.stringify(String(updates.idX)));
    if (updates.idY !== undefined)
      nextSlice = replaceRowArrayCell(nextSlice, 4, JSON.stringify(String(updates.idY)));

    if (updates.baseTranslationGlobal) {
      nextSlice = upsertVectorKeyInSlice(
        nextSlice,
        'baseTranslationGlobal',
        updates.baseTranslationGlobal,
        4
      );
    } else if (updates.baseTranslation) {
      nextSlice = upsertVectorKeyInSlice(nextSlice, 'baseTranslation', updates.baseTranslation, 4);
    }
    if (updates.baseRotationGlobal) {
      nextSlice = upsertVectorKeyInSlice(
        nextSlice,
        'baseRotationGlobal',
        updates.baseRotationGlobal,
        2
      );
    } else if (updates.baseRotation) {
      if (/"baseRotation"\s*:/i.test(nextSlice)) {
        nextSlice = upsertVectorKeyInSlice(nextSlice, 'baseRotation', updates.baseRotation, 2);
      } else {
        const objMatches = [...nextSlice.matchAll(/\{[^}]*\}/g)];
        if (objMatches.length > 0) {
          nextSlice =
            nextSlice.slice(0, objMatches[0].index) +
            fmtVecObj(updates.baseRotation, 2) +
            nextSlice.slice(objMatches[0].index + objMatches[0][0].length);
        }
      }
    }
    if (updates.rotation) {
      if (/"rotation"\s*:/i.test(nextSlice))
        nextSlice = upsertVectorKeyInSlice(nextSlice, 'rotation', updates.rotation, 2);
      else nextSlice = replaceRowArrayCell(nextSlice, 6, fmtVecObj(updates.rotation, 2));
    }
    if (updates.translation) {
      if (/"translation"\s*:/i.test(nextSlice))
        nextSlice = upsertVectorKeyInSlice(nextSlice, 'translation', updates.translation, 3);
      else nextSlice = replaceRowArrayCell(nextSlice, 7, fmtVecObj(updates.translation, 3));
    }
    if (updates.min !== undefined && Number.isFinite(Number(updates.min))) {
      if (/"min"\s*:/i.test(nextSlice))
        nextSlice = upsertScalarKeyInSlice(nextSlice, 'min', Number(updates.min));
      else nextSlice = replaceRowArrayCell(nextSlice, 8, String(fmtN(updates.min, 4)));
    }
    if (updates.max !== undefined && Number.isFinite(Number(updates.max))) {
      if (/"max"\s*:/i.test(nextSlice))
        nextSlice = upsertScalarKeyInSlice(nextSlice, 'max', Number(updates.max));
      else nextSlice = replaceRowArrayCell(nextSlice, 9, String(fmtN(updates.max, 4)));
    }
    if (updates.offset !== undefined && Number.isFinite(Number(updates.offset))) {
      if (/"offset"\s*:/i.test(nextSlice))
        nextSlice = upsertScalarKeyInSlice(nextSlice, 'offset', Number(updates.offset));
      else nextSlice = replaceRowArrayCell(nextSlice, 10, String(fmtN(updates.offset, 4)));
    }
    if (updates.multiplier !== undefined && Number.isFinite(Number(updates.multiplier))) {
      if (/"multiplier"\s*:/i.test(nextSlice))
        nextSlice = upsertScalarKeyInSlice(nextSlice, 'multiplier', Number(updates.multiplier));
      else nextSlice = replaceRowArrayCell(nextSlice, 11, String(fmtN(updates.multiplier, 4)));
    }
    if (Array.isArray(updates.lightColor) && updates.lightColor.length >= 3) {
      const r = Math.max(0, Math.min(255, Math.round(Number(updates.lightColor[0]) || 0)));
      const g = Math.max(0, Math.min(255, Math.round(Number(updates.lightColor[1]) || 0)));
      const b = Math.max(0, Math.min(255, Math.round(Number(updates.lightColor[2]) || 0)));
      nextSlice = upsertObjectKeyInSlice(
        nextSlice,
        'lightColor',
        `{"r":${r}, "g":${g}, "b":${b}, "a":255}`
      );
    }
    if (updates.range !== undefined && Number.isFinite(Number(updates.range)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'lightRange', updates.range);
    if (updates.outerAngle !== undefined && Number.isFinite(Number(updates.outerAngle)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'lightOuterAngle', updates.outerAngle);
    if (updates.innerAngle !== undefined && Number.isFinite(Number(updates.innerAngle)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'lightInnerAngle', updates.innerAngle);
    if (updates.brightness !== undefined && Number.isFinite(Number(updates.brightness)))
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'lightBrightness', updates.brightness);
    if (updates.deformGroup !== undefined)
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'deformGroup', String(updates.deformGroup));
    if (updates.cookieName !== undefined)
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'cookieName', String(updates.cookieName));
    if (updates.flareName !== undefined)
      nextSlice = upsertScalarKeyInSlice(nextSlice, 'flareName', String(updates.flareName));
  }

  let updatedText =
    nextSlice !== slice ? replaceRangeInText(sourceText, range, nextSlice) : sourceText;

  // Sync Trigger event action binding in triggerEventLinks2 / triggerEventLinks
  if (item.kind === 'trigger' && updates.action !== undefined && item.partName) {
    const linkSec = item.sectionName === 'triggers' ? 'triggerEventLinks' : 'triggerEventLinks2';
    const linkHeader =
      linkSec === 'triggerEventLinks2'
        ? '["triggerId:triggers2", "triggerInput", "inputAction"]'
        : '["triggerId:triggers", "triggerInput", "inputAction"]';
    const oldTid = String(item.id);
    const newTid = String(updates.id ?? item.id);
    const delRes = deleteRowFromSectionLossless(
      updatedText,
      item.partName,
      linkSec,
      (row) => String(row[0] ?? row['0']) === oldTid
    );
    if (!delRes.error && delRes.updatedText) {
      updatedText = delRes.updatedText;
    }
    const cleanAct = String(updates.action || '').trim();
    if (cleanAct) {
      const linkRows = triggerLinkRows({ id: newTid, action: cleanAct });
      if (linkRows.length > 0) {
        const insRes = insertRowsIntoSectionLossless(
          updatedText,
          item.partName,
          linkSec,
          linkRows,
          linkHeader
        );
        if (!insRes.error && insRes.updatedText) {
          updatedText = insRes.updatedText;
        }
      }
      const actRowStr = `[${JSON.stringify(cleanAct)}]`;
      if (needsActionsEnabled(cleanAct) && !updatedText.includes(actRowStr)) {
        const actRes = insertRowsIntoSectionLossless(
          updatedText,
          item.partName,
          'actionsEnabled',
          [actRowStr],
          '["id"]'
        );
        if (!actRes.error && actRes.updatedText) {
          updatedText = actRes.updatedText;
        }
      }
    }
  }

  return { updatedText, modified: updatedText !== sourceText, error: null };
}

/**
 * Deletes a system item row by its AST range cleanly (removing trailing comma & blank newline if clean).
 */
export function deleteSystemItemInText(sourceText, item) {
  if (!sourceText || !item?.__meta?.range) {
    return { updatedText: sourceText, modified: false, error: 'Missing AST range for deletion' };
  }
  const [sl, sc, el, ec] = item.__meta.range;
  const lines = sourceText.split('\n');
  if (sl >= lines.length || el >= lines.length) {
    return { updatedText: sourceText, modified: false, error: 'Range out of bounds' };
  }

  let startLine = sl;
  let startCol = sc;
  if (item.kind === 'glowMap' && item.materialKey) {
    const prefix = lines[sl].slice(0, sc);
    const keyMatch = prefix.match(/"[^"]+"\s*:\s*$/);
    if (keyMatch) {
      startCol = sc - keyMatch[0].length;
    }
  }

  // Expand through trailing comma and whitespace on same line if whole line is just this row
  const before = lines[startLine].slice(0, startCol).trim();
  let after = lines[el].slice(ec).trim();
  if (after.startsWith(',')) after = after.slice(1).trim();

  let updatedText = sourceText;
  if (before === '' && after === '') {
    lines.splice(startLine, el - startLine + 1);
    updatedText = lines.join('\n');
  } else {
    // Otherwise blank only the exact slice + optional trailing comma
    let endCol = ec;
    if (lines[el].slice(ec).trimStart().startsWith(',')) {
      const commaIdx = lines[el].indexOf(',', ec);
      if (commaIdx !== -1) endCol = commaIdx + 1;
    }
    updatedText = replaceRangeInText(sourceText, [startLine, startCol, el, endCol], '');
  }

  // Clean up any associated triggerEventLinks2 / triggerEventLinks rows when deleting a trigger
  if (item.kind === 'trigger' && item.id) {
    for (const linkSec of ['triggerEventLinks2', 'triggerEventLinks']) {
      const linkDel = deleteRowFromSectionLossless(
        updatedText,
        item.partName,
        linkSec,
        (row) => (row[0] ?? row['0']) === item.id
      );
      if (!linkDel.error && linkDel.updatedText) {
        updatedText = linkDel.updatedText;
      }
    }
  }

  return { updatedText, modified: updatedText !== sourceText, error: null };
}
