/**
 * Mechanism Parser for BeamNG JBeam
 * Extracts thrusters, couplers (table & node-level), and cockpit/animated props
 * for dedicated 3D visualization.
 */

function normalizeArrayOrDictRows(section) {
  if (!section) return [];
  if (Array.isArray(section)) return section;
  if (typeof section === 'object') {
    return Object.entries(section)
      .filter(([k, v]) => k !== '__meta' && v && typeof v === 'object')
      .map(([k, v]) => ({ ...v, __key: k }));
  }
  return [];
}

/**
 * Extracts thrusters, couplers, props, and spotlights/lights from a single part or parts dictionary.
 *
 * @param {object} partsDictOrPart
 * @returns {{ thrusters: Array<object>, couplers: Array<object>, props: Array<object>, lights: Array<object> }}
 */
export function extractMechanisms(partsDictOrPart) {
  const thrusters = [];
  const couplers = [];
  const props = [];
  const lights = [];
  const triggers = [];

  if (!partsDictOrPart || typeof partsDictOrPart !== 'object') {
    return { thrusters, couplers, props, lights, triggers };
  }

  const isSinglePart =
    partsDictOrPart.thrusters !== undefined ||
    partsDictOrPart.couplers !== undefined ||
    partsDictOrPart.props !== undefined ||
    partsDictOrPart.spotlights !== undefined ||
    partsDictOrPart.lights !== undefined ||
    partsDictOrPart.triggers2 !== undefined ||
    partsDictOrPart.triggers !== undefined ||
    partsDictOrPart.nodes !== undefined;

  const parts = isSinglePart ? { _single: partsDictOrPart } : partsDictOrPart;

  for (const [partKey, part] of Object.entries(parts)) {
    if (partKey === '__meta' || !part || typeof part !== 'object') continue;
    const partOrigin = partKey === '_single' ? part.name || 'active_part' : partKey;

    // 1. Thrusters: ["id1:", "id2:", "factor", "thrustLimit", "control"]
    if (part.thrusters) {
      let header = null;
      let activeOpts = { factor: 1, thrustLimit: 0, control: 'thruster' };
      for (const row of normalizeArrayOrDictRows(part.thrusters)) {
        if (Array.isArray(row)) {
          if (typeof row[0] === 'string' && row[0].includes('id1')) {
            header = row.map((c) => String(c).replace(/:/g, '').trim());
            continue;
          }
          const idx1 = header ? header.indexOf('id1') : 0;
          const idx2 = header ? header.indexOf('id2') : 1;
          const id1 = String(row[idx1 >= 0 ? idx1 : 0] || '').trim();
          const id2 = String(row[idx2 >= 0 ? idx2 : 1] || '').trim();
          if (!id1 || !id2) continue;
          const last = row[row.length - 1];
          const inline = typeof last === 'object' && !Array.isArray(last) ? last : {};
          thrusters.push({
            id1,
            id2,
            factor: inline.factor ?? (typeof row[2] === 'number' ? row[2] : activeOpts.factor),
            thrustLimit:
              inline.thrustLimit ?? (typeof row[3] === 'number' ? row[3] : activeOpts.thrustLimit),
            control: inline.control ?? (typeof row[4] === 'string' ? row[4] : activeOpts.control),
            lineRange: row.__meta?.range || null,
            partOrigin
          });
        } else if (row && typeof row === 'object') {
          const id1 = row.id1 || row['id1:'];
          const id2 = row.id2 || row['id2:'];
          if (id1 && id2) {
            thrusters.push({
              id1: String(id1),
              id2: String(id2),
              factor: row.factor ?? activeOpts.factor,
              thrustLimit: row.thrustLimit ?? activeOpts.thrustLimit,
              control: row.control ?? activeOpts.control,
              lineRange: row.__meta?.range || null,
              partOrigin
            });
          } else {
            activeOpts = { ...activeOpts, ...row };
          }
        }
      }
    }

    // 2. Couplers (table + node-level couplerTag/couplerStrength)
    if (part.couplers) {
      let header = null;
      for (const row of normalizeArrayOrDictRows(part.couplers)) {
        if (Array.isArray(row)) {
          if (typeof row[0] === 'string' && row[0].includes('id1')) {
            header = row.map((c) => String(c).replace(/:/g, '').trim());
            continue;
          }
          const idx1 = header ? header.indexOf('id1') : 0;
          const idx2 = header ? header.indexOf('id2') : 1;
          const id1 = String(row[idx1 >= 0 ? idx1 : 0] || '').trim();
          const id2 = row[idx2 >= 0 ? idx2 : 1] ? String(row[idx2 >= 0 ? idx2 : 1]).trim() : null;
          if (!id1) continue;
          const last = row[row.length - 1];
          const inline = typeof last === 'object' && !Array.isArray(last) ? last : {};
          couplers.push({
            id1,
            id2,
            couplerTag: inline.couplerTag || null,
            couplerStrength: inline.couplerStrength ?? null,
            couplerRadius: inline.couplerRadius ?? 0.05,
            lineRange: row.__meta?.range || null,
            partOrigin
          });
        } else if (row && typeof row === 'object') {
          const id1 = row.id1 || row['id1:'] || row.id || row['id:'];
          const id2 = row.id2 || row['id2:'] || null;
          if (id1) {
            couplers.push({
              id1: String(id1),
              id2: id2 ? String(id2) : null,
              couplerTag: row.couplerTag || null,
              couplerStrength: row.couplerStrength ?? null,
              couplerRadius: row.couplerRadius ?? 0.05,
              lineRange: row.__meta?.range || null,
              partOrigin
            });
          }
        }
      }
    }
    if (part.nodes && typeof part.nodes === 'object' && !Array.isArray(part.nodes)) {
      for (const [nid, nodeObj] of Object.entries(part.nodes)) {
        if (nid === '__meta' || !nodeObj || typeof nodeObj !== 'object') continue;
        if (nodeObj.couplerStrength !== undefined || nodeObj.couplerTag !== undefined) {
          couplers.push({
            id1: nid,
            id2: null,
            couplerTag: nodeObj.couplerTag || 'node_coupler',
            couplerStrength: nodeObj.couplerStrength ?? null,
            couplerRadius: nodeObj.couplerRadius ?? 0.05,
            lineRange: nodeObj.__meta?.range || null,
            partOrigin
          });
        }
      }
    }

    // 3. Props: ["func", "mesh", "idRef:", "idX:", "idY:", ...]
    if (part.props) {
      let header = null;
      for (const row of normalizeArrayOrDictRows(part.props)) {
        if (Array.isArray(row)) {
          if (typeof row[0] === 'string' && row[0] === 'func') {
            header = row.map((c) => String(c).replace(/:/g, '').trim());
            continue;
          }
          const getCol = (name, fallbackIdx) => {
            const idx = header ? header.indexOf(name) : fallbackIdx;
            return idx >= 0 ? row[idx] : undefined;
          };
          const func = getCol('func', 0);
          const mesh = getCol('mesh', 1);
          const idRef = getCol('idRef', 2);
          const idX = getCol('idX', 3);
          const idY = getCol('idY', 4);
          if (!idRef || typeof idRef !== 'string') continue;
          props.push({
            func: String(func || 'prop'),
            mesh: String(mesh || ''),
            idRef: String(idRef).trim(),
            idX: idX ? String(idX).trim() : null,
            idY: idY ? String(idY).trim() : null,
            lineRange: row.__meta?.range || null,
            partOrigin
          });
        } else if (row && typeof row === 'object') {
          const idRef = row.idRef || row['idRef:'];
          if (!idRef) continue;
          props.push({
            func: String(row.func || 'prop'),
            mesh: String(row.mesh || ''),
            idRef: String(idRef).trim(),
            idX: row.idX || row['idX:'] ? String(row.idX || row['idX:']).trim() : null,
            idY: row.idY || row['idY:'] ? String(row.idY || row['idY:']).trim() : null,
            lineRange: row.__meta?.range || null,
            partOrigin
          });
        }
      }
    }

    // 4. Spotlights / Lights: ["id:", "idX:", "idY:", ...] or { idRef, func, lightColor, ... }
    for (const lightSecName of ['spotlights', 'lights']) {
      if (!part[lightSecName]) continue;
      let header = null;
      for (const row of normalizeArrayOrDictRows(part[lightSecName])) {
        if (Array.isArray(row)) {
          if (typeof row[0] === 'string' && (row[0].includes('id') || row[0] === 'func')) {
            header = row.map((c) => String(c).replace(/:/g, '').trim());
            continue;
          }
          const getCol = (names, fallbackIdx) => {
            if (header) {
              for (const n of names) {
                const idx = header.indexOf(n);
                if (idx >= 0) return row[idx];
              }
            }
            return row[fallbackIdx];
          };
          const idRef = getCol(['id', 'idRef'], 0);
          const idX = getCol(['idX'], 1);
          const idY = getCol(['idY'], 2);
          const func = getCol(['func', 'lightType'], 3) || lightSecName;
          if (!idRef || typeof idRef !== 'string') continue;
          const last = row[row.length - 1];
          const inline = typeof last === 'object' && !Array.isArray(last) ? last : {};
          lights.push({
            func: String(inline.func || func),
            idRef: String(idRef).trim(),
            idX: idX && typeof idX === 'string' ? idX.trim() : null,
            idY: idY && typeof idY === 'string' ? idY.trim() : null,
            lightColor: inline.lightColor || null,
            lineRange: row.__meta?.range || null,
            partOrigin
          });
        } else if (row && typeof row === 'object') {
          const idRef = row.idRef || row['idRef:'] || row.id || row['id:'];
          if (!idRef) continue;
          lights.push({
            func: String(row.func || row.lightType || row.__key || lightSecName),
            idRef: String(idRef).trim(),
            idX: row.idX || row['idX:'] ? String(row.idX || row['idX:']).trim() : null,
            idY: row.idY || row['idY:'] ? String(row.idY || row['idY:']).trim() : null,
            lightColor: row.lightColor || null,
            lineRange: row.__meta?.range || null,
            partOrigin
          });
        }
      }
    }

    // 5. Triggers2 & legacy Triggers
    for (const trigSecName of ['triggers2', 'triggers']) {
      if (!part[trigSecName]) continue;
      let header = null;
      for (const row of normalizeArrayOrDictRows(part[trigSecName])) {
        if (Array.isArray(row)) {
          if (typeof row[0] === 'string' && (row[0] === 'id' || row[0] === 'name')) {
            header = row.map((c) => String(c).replace(/:/g, '').trim());
            continue;
          }
          const rec = {};
          if (header) {
            for (let ci = 0; ci < header.length && ci < row.length; ci++) {
              rec[header[ci]] = row[ci];
            }
            const last = row[row.length - 1];
            if (
              row.length > header.length &&
              last &&
              typeof last === 'object' &&
              !Array.isArray(last)
            ) {
              Object.assign(rec, last);
            }
          } else {
            const isLegacy = trigSecName === 'triggers';
            rec.id = row[0];
            if (isLegacy) {
              rec.label = row[1];
              rec.idRef = row[2];
              rec.idX = row[3];
              rec.idY = row[4];
              rec.type = row[5];
              rec.size = row[6];
              rec.baseRotation = row[7];
              rec.baseTranslation = row[10];
            } else {
              rec.idRef = row[1];
              rec.idX = row[2];
              rec.idY = row[3];
              rec.type = row[4];
              rec.size = row[5];
              rec.baseRotation = row[6];
              rec.baseTranslation = row[9];
            }
            const last = row[row.length - 1];
            if (last && typeof last === 'object' && !Array.isArray(last)) {
              Object.assign(rec, last);
            }
          }
          if (rec.id && (rec.idRef || rec['idRef:'])) {
            triggers.push({
              ...rec,
              'idRef:': rec['idRef:'] || rec.idRef,
              'idX:': rec['idX:'] || rec.idX,
              'idY:': rec['idY:'] || rec.idY,
              lineRange: row.__meta?.range || null,
              partOrigin
            });
          }
        } else if (row && typeof row === 'object') {
          const idRef = row['idRef:'] || row.idRef;
          if (row.id && idRef) {
            triggers.push({
              ...row,
              'idRef:': idRef,
              'idX:': row['idX:'] || row.idX,
              'idY:': row['idY:'] || row.idY,
              lineRange: row.__meta?.range || null,
              partOrigin
            });
          }
        }
      }
    }
  }

  return { thrusters, couplers, props, lights, triggers };
}
