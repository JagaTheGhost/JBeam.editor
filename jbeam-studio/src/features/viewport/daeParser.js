/**
 * Fast pure-JS COLLADA (.dae) parser for BeamNG meshes.
 * Runs in both Web Workers (no DOMParser) and headless Node/browser contexts.
 * Extracts triangle geometry per scene node name, baked into BeamNG document space (Z-up, metres).
 */

const ATTR_RE = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

/**
 * Small non-validating XML parser: elements, attributes and text; ignores comments/PIs/CDATA.
 */
export function parseXml(src) {
  const root = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) break;
    if (lt > i) {
      const top = stack[stack.length - 1];
      if (top.children.length === 0) top.text += src.slice(i, lt);
    }
    const c = src.charCodeAt(lt + 1);
    if (c === 33 /* ! */) {
      if (src.startsWith('<!--', lt)) {
        const e = src.indexOf('-->', lt + 4);
        i = e < 0 ? n : e + 3;
      } else if (src.startsWith('<![CDATA[', lt)) {
        const e = src.indexOf(']]>', lt + 9);
        i = e < 0 ? n : e + 3;
      } else {
        const e = src.indexOf('>', lt);
        i = e < 0 ? n : e + 1;
      }
      continue;
    }
    if (c === 63 /* ? */) {
      const e = src.indexOf('?>', lt);
      i = e < 0 ? n : e + 2;
      continue;
    }
    const gt = src.indexOf('>', lt);
    if (gt < 0) break;
    if (c === 47 /* / */) {
      if (stack.length > 1) stack.pop();
      i = gt + 1;
      continue;
    }
    const selfClose = src.charCodeAt(gt - 1) === 47;
    const inner = src.slice(lt + 1, selfClose ? gt - 1 : gt);
    let sp = 0;
    while (sp < inner.length && !/\s/.test(inner[sp])) sp++;
    const tag = inner.slice(0, sp);
    const attrs = {};
    if (sp < inner.length) {
      ATTR_RE.lastIndex = 0;
      let m;
      const rest = inner.slice(sp);
      while ((m = ATTR_RE.exec(rest))) {
        attrs[m[1]] = m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
      }
    }
    const el = { tag, attrs, children: [], text: '' };
    stack[stack.length - 1].children.push(el);
    if (!selfClose) stack.push(el);
    i = gt + 1;
  }
  return root;
}

function child(el, tag) {
  return el?.children.find((c) => c.tag === tag);
}

function childrenOf(el, tag) {
  return el ? el.children.filter((c) => c.tag === tag) : [];
}

function parseFloats(text) {
  const t = text.trim();
  if (!t) return new Float32Array(0);
  const parts = t.split(/\s+/);
  const out = new Float32Array(parts.length);
  for (let i = 0; i < parts.length; i++) out[i] = +parts[i];
  return out;
}

function parseInts(text) {
  const t = text.trim();
  if (!t) return new Int32Array(0);
  const parts = t.split(/\s+/);
  const out = new Int32Array(parts.length);
  for (let i = 0; i < parts.length; i++) out[i] = parts[i] | 0;
  return out;
}

function ident() {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

function mul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  }
  return o;
}

function fromRowMajor(v) {
  const m = new Float64Array(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      m[c * 4 + r] = v[r * 4 + c] || 0;
    }
  }
  return m;
}

function translate(x, y, z) {
  const m = ident();
  m[12] = x || 0;
  m[13] = y || 0;
  m[14] = z || 0;
  return m;
}

function scale(x, y, z) {
  const m = ident();
  m[0] = x ?? 1;
  m[5] = y ?? 1;
  m[10] = z ?? 1;
  return m;
}

function rotate(ax, ay, az, deg) {
  const l = Math.hypot(ax, ay, az) || 1;
  const x = ax / l,
    y = ay / l,
    z = az / l;
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r),
    s = Math.sin(r),
    t = 1 - c;
  const m = ident();
  m[0] = t * x * x + c;
  m[4] = t * x * y - s * z;
  m[8] = t * x * z + s * y;
  m[1] = t * x * y + s * z;
  m[5] = t * y * y + c;
  m[9] = t * y * z - s * x;
  m[2] = t * x * z - s * y;
  m[6] = t * y * z + s * x;
  m[10] = t * z * z + c;
  return m;
}

function nodeLocal(el) {
  let m = ident();
  for (const c of el.children) {
    if (c.tag === 'matrix') {
      m = mul(m, fromRowMajor(parseFloats(c.text)));
    } else if (c.tag === 'translate') {
      const v = parseFloats(c.text);
      m = mul(m, translate(v[0], v[1], v[2]));
    } else if (c.tag === 'rotate') {
      const v = parseFloats(c.text);
      m = mul(m, rotate(v[0], v[1], v[2], v[3]));
    } else if (c.tag === 'scale') {
      const v = parseFloats(c.text);
      m = mul(m, scale(v[0], v[1], v[2]));
    }
  }
  return m;
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function readGeometry(geo) {
  const mesh = child(geo, 'mesh');
  if (!mesh) return null;

  const sources = new Map();
  for (const s of childrenOf(mesh, 'source')) {
    const fa = child(s, 'float_array');
    if (!fa) continue;
    const acc = child(child(s, 'technique_common'), 'accessor');
    sources.set(s.attrs.id, {
      data: parseFloats(fa.text),
      stride: acc ? +acc.attrs.stride || 3 : 3
    });
  }

  const vertices = child(mesh, 'vertices');
  let posSrc;
  let vertNrm;
  if (vertices) {
    for (const inp of childrenOf(vertices, 'input')) {
      const sid = (inp.attrs.source || '').replace(/^#/, '');
      if (inp.attrs.semantic === 'POSITION') posSrc = sources.get(sid);
      else if (inp.attrs.semantic === 'NORMAL') vertNrm = sources.get(sid);
    }
  }

  const out = { tris: [] };
  for (const prim of mesh.children) {
    if (prim.tag !== 'triangles' && prim.tag !== 'polylist' && prim.tag !== 'polygons') continue;
    const inputs = childrenOf(prim, 'input');
    let stride = 0;
    let vOff = 0;
    let src = posSrc;
    let nOff = -1,
      tOff = -1,
      t2Off = -1;
    let nSrc, tSrc, t2Src;

    // Texture coordinate sets sorted by set index: first -> uv0, second -> uv1
    const texInputs = inputs
      .filter((inp) => inp.attrs.semantic === 'TEXCOORD')
      .sort((a, b) => (+(a.attrs.set ?? 0) || 0) - (+(b.attrs.set ?? 0) || 0));

    const colInput = inputs.find((inp) => inp.attrs.semantic === 'COLOR');
    const cOff = colInput ? +colInput.attrs.offset || 0 : -1;
    const cSrc = colInput
      ? sources.get((colInput.attrs.source || '').replace(/^#/, ''))
      : undefined;

    if (texInputs[1]) {
      t2Off = +texInputs[1].attrs.offset || 0;
      t2Src = sources.get((texInputs[1].attrs.source || '').replace(/^#/, ''));
    }

    for (const inp of inputs) {
      const off = +inp.attrs.offset || 0;
      stride = Math.max(stride, off + 1);
      const sem = inp.attrs.semantic;
      const sid = (inp.attrs.source || '').replace(/^#/, '');
      if (sem === 'VERTEX') {
        vOff = off;
      } else if (sem === 'POSITION') {
        vOff = off;
        src = sources.get(sid);
      } else if (sem === 'NORMAL' && nOff < 0) {
        nOff = off;
        nSrc = sources.get(sid);
      } else if (sem === 'TEXCOORD' && (tOff < 0 || (inp.attrs.set ?? '0') === '0')) {
        if (tOff >= 0 && (inp.attrs.set ?? '0') !== '0') continue;
        tOff = off;
        tSrc = sources.get(sid);
      }
    }

    if (nOff < 0 && vertNrm) {
      nOff = vOff;
      nSrc = vertNrm;
    }
    if (!src || stride <= 0) continue;

    const ps =
      prim.tag === 'polygons'
        ? childrenOf(prim, 'p').map((p) => parseInts(p.text))
        : [parseInts(child(prim, 'p')?.text ?? '')];
    const vcount = prim.tag === 'polylist' ? parseInts(child(prim, 'vcount')?.text ?? '') : null;

    const verts = [];
    const norms = [];
    const uvs = [];
    const uv2s = [];
    const cols = [];

    const pushV = (p, k) => {
      const vi = p[k * stride + vOff];
      const o = vi * src.stride;
      verts.push(src.data[o] || 0, src.data[o + 1] || 0, src.data[o + 2] || 0);
      if (nSrc) {
        const ni = p[k * stride + nOff] * nSrc.stride;
        norms.push(nSrc.data[ni] || 0, nSrc.data[ni + 1] || 0, nSrc.data[ni + 2] || 0);
      }
      if (tSrc) {
        const ti = p[k * stride + tOff] * tSrc.stride;
        uvs.push(tSrc.data[ti] || 0, 1 - (tSrc.data[ti + 1] || 0));
      }
      if (t2Src) {
        const ti = p[k * stride + t2Off] * t2Src.stride;
        uv2s.push(t2Src.data[ti] || 0, 1 - (t2Src.data[ti + 1] || 0));
      }
      if (cSrc) {
        const ci = p[k * stride + cOff] * cSrc.stride;
        cols.push(
          srgbToLinear(cSrc.data[ci] ?? 1),
          srgbToLinear(cSrc.data[ci + 1] ?? 1),
          srgbToLinear(cSrc.data[ci + 2] ?? 1)
        );
      }
    };

    if (prim.tag === 'triangles') {
      const p = ps[0];
      const nv = Math.floor(p.length / stride);
      for (let k = 0; k + 2 < nv; k += 3) {
        pushV(p, k);
        pushV(p, k + 1);
        pushV(p, k + 2);
      }
    } else if (vcount) {
      const p = ps[0];
      let base = 0;
      for (let f = 0; f < vcount.length; f++) {
        const c = vcount[f];
        for (let k = 1; k + 1 < c; k++) {
          pushV(p, base);
          pushV(p, base + k);
          pushV(p, base + k + 1);
        }
        base += c;
      }
    } else {
      for (const p of ps) {
        const c = Math.floor(p.length / stride);
        for (let k = 1; k + 1 < c; k++) {
          pushV(p, 0);
          pushV(p, k);
          pushV(p, k + 1);
        }
      }
    }

    if (verts.length === 0) continue;

    out.tris.push({
      material: prim.attrs.material ?? '',
      idx: new Float32Array(verts),
      nrm: nSrc && norms.length === verts.length ? new Float32Array(norms) : null,
      uv: tSrc && uvs.length === (verts.length / 3) * 2 ? new Float32Array(uvs) : null,
      uv2: t2Src && uv2s.length === (verts.length / 3) * 2 ? new Float32Array(uv2s) : null,
      col: cSrc && cols.length === verts.length ? new Float32Array(cols) : null
    });
  }
  return out;
}

/**
 * Parses a COLLADA (.dae) text and returns mesh names + builder into BeamNG Z-up metres.
 */
export function readDae(text) {
  const doc = parseXml(text);
  const collada = child(doc, 'COLLADA') ?? doc.children[0];
  if (!collada) {
    return { names: [], build: () => null };
  }

  const asset = child(collada, 'asset');
  const unit = +(child(asset, 'unit')?.attrs.meter ?? 1) || 1;
  const up = (child(asset, 'up_axis')?.text ?? 'Z_UP').trim().toUpperCase();
  let root = scale(unit, unit, unit);
  if (up === 'Y_UP') {
    root = mul(root, rotate(1, 0, 0, 90));
  } else if (up === 'X_UP') {
    root = mul(root, rotate(0, 1, 0, -90));
  }

  const geomEls = new Map();
  for (const lib of childrenOf(collada, 'library_geometries')) {
    for (const g of childrenOf(lib, 'geometry')) {
      if (g.attrs.id) geomEls.set(g.attrs.id, g);
    }
  }

  const matName = new Map();
  for (const lib of childrenOf(collada, 'library_materials')) {
    for (const m of childrenOf(lib, 'material')) {
      if (m.attrs.id) matName.set(m.attrs.id, (m.attrs.name ?? m.attrs.id).trim());
    }
  }

  const libNodes = new Map();
  for (const lib of childrenOf(collada, 'library_nodes')) {
    for (const nd of childrenOf(lib, 'node')) {
      if (nd.attrs.id) libNodes.set(nd.attrs.id, nd);
    }
  }

  // Fallback global symbol map (used only if geometry-local bind_material didn't specify symbol)
  const globalSymbolTarget = new Map();
  const collectBindMap = (el, targetMap) => {
    for (const c of el.children) {
      if (c.tag === 'instance_material' && c.attrs.symbol && c.attrs.target) {
        targetMap.set(c.attrs.symbol, c.attrs.target.replace(/^#/, ''));
      }
      collectBindMap(c, targetMap);
    }
  };
  for (const lib of childrenOf(collada, 'library_visual_scenes'))
    collectBindMap(lib, globalSymbolTarget);
  for (const lib of childrenOf(collada, 'library_nodes')) collectBindMap(lib, globalSymbolTarget);

  const resolveMaterial = (symbol, localSymbols) => {
    if (!symbol) return '';
    const id = localSymbols?.get(symbol) ?? globalSymbolTarget.get(symbol) ?? symbol;
    return matName.get(id) ?? id.replace(/-material$/i, '');
  };

  const geoCache = new Map();
  const geo = (id) => {
    if (!geoCache.has(id)) {
      const el = geomEls.get(id);
      geoCache.set(id, el ? readGeometry(el) : null);
    }
    return geoCache.get(id);
  };

  const nodes = new Map();
  const instancedGeoIds = new Set();
  const visit = (el, parent, depth) => {
    if (depth > 64) return;
    const nm = (el.attrs.name ?? el.attrs.id ?? '').trim();
    if (/^(colmesh|nulldetail)/i.test(nm)) return;
    const m = mul(parent, nodeLocal(el));
    const geos = [];
    for (const ig of childrenOf(el, 'instance_geometry')) {
      const gid = (ig.attrs.url || '').replace(/^#/, '');
      if (!gid) continue;
      instancedGeoIds.add(gid);
      const localSymbols = new Map();
      collectBindMap(ig, localSymbols);
      geos.push({ gid, localSymbols });
    }
    if (nm && geos.length > 0) {
      let list = nodes.get(nm);
      if (!list) nodes.set(nm, (list = []));
      list.push({ m, geos });
    }
    for (const c of el.children) {
      if (c.tag === 'node') {
        visit(c, m, depth + 1);
      } else if (c.tag === 'instance_node') {
        const ref = libNodes.get((c.attrs.url || '').replace(/^#/, ''));
        if (ref) visit(ref, m, depth + 1);
      }
    }
  };

  for (const lib of childrenOf(collada, 'library_visual_scenes')) {
    for (const vs of childrenOf(lib, 'visual_scene')) {
      for (const nd of childrenOf(vs, 'node')) {
        visit(nd, root, 0);
      }
    }
  }

  // Geometry names fallback ONLY for unreferenced <geometry> elements (never re-emit instanced geometries unscaled!)
  const geoByName = new Map();
  for (const [id, el] of geomEls) {
    if (instancedGeoIds.has(id)) continue;
    const nm = (el.attrs.name ?? '').trim();
    if (nm && !nodes.has(nm)) geoByName.set(nm, id);
  }

  const withScaleOf = (m) => {
    const len = (idx) => Math.hypot(m[idx], m[idx + 1], m[idx + 2]) / unit;
    return mul(root, scale(len(0), len(4), len(8)));
  };

  const build = (name, local = false) => {
    const entries = nodes.get(name);
    const parts = [];
    if (entries) {
      for (const e of entries) {
        for (const { gid, localSymbols } of e.geos) {
          const g = geo(gid);
          if (g && g.tris.length > 0) {
            parts.push({ m: local ? withScaleOf(e.m) : e.m, g, localSymbols });
          }
        }
      }
    }
    if (!parts.length) {
      const gid = geoByName.get(name);
      const g = gid ? geo(gid) : null;
      if (g && g.tris.length > 0) {
        parts.push({ m: root, g, localSymbols: null });
      }
    }
    if (!parts.length) return null;

    let total = 0;
    for (const p of parts) {
      for (const t of p.g.tris) total += t.idx.length;
    }
    if (total === 0) return null;

    const pos = new Float32Array(total);
    const nrm = new Float32Array(total);
    const hasUv = parts.some((p) => p.g.tris.some((t) => t.uv));
    const uv = hasUv ? new Float32Array((total / 3) * 2) : null;
    const hasUv2 = parts.some((p) => p.g.tris.some((t) => t.uv2));
    const uv2 = hasUv2 ? new Float32Array((total / 3) * 2) : null;
    const hasCol = parts.some((p) => p.g.tris.some((t) => t.col));
    const col = hasCol ? new Float32Array(total).fill(1) : null;
    const groups = [];
    let o = 0;

    for (const p of parts) {
      const m = p.m;
      for (const t of p.g.tris) {
        const src = t.idx;
        const start = o / 3;
        for (let i = 0; i < src.length; i += 3) {
          const x = src[i],
            y = src[i + 1],
            z = src[i + 2];
          pos[o + i] = m[0] * x + m[4] * y + m[8] * z + m[12];
          pos[o + i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
          pos[o + i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        }
        if (uv && t.uv) uv.set(t.uv, (o / 3) * 2);
        if (uv2 && t.uv2) uv2.set(t.uv2, (o / 3) * 2);
        if (col && t.col) col.set(t.col, o);

        if (t.nrm) {
          const n = t.nrm;
          for (let i = 0; i < n.length; i += 3) {
            const nx = m[0] * n[i] + m[4] * n[i + 1] + m[8] * n[i + 2];
            const ny = m[1] * n[i] + m[5] * n[i + 1] + m[9] * n[i + 2];
            const nz = m[2] * n[i] + m[6] * n[i + 1] + m[10] * n[i + 2];
            const l = Math.hypot(nx, ny, nz) || 1;
            nrm[o + i] = nx / l;
            nrm[o + i + 1] = ny / l;
            nrm[o + i + 2] = nz / l;
          }
        } else {
          for (let i = 0; i < src.length; i += 9) {
            const ax = pos[o + i],
              ay = pos[o + i + 1],
              az = pos[o + i + 2];
            const ux = pos[o + i + 3] - ax,
              uy = pos[o + i + 4] - ay,
              uz = pos[o + i + 5] - az;
            const vx = pos[o + i + 6] - ax,
              vy = pos[o + i + 7] - ay,
              vz = pos[o + i + 8] - az;
            let nx = uy * vz - uz * vy,
              ny = uz * vx - ux * vz,
              nz = ux * vy - uy * vx;
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l;
            ny /= l;
            nz /= l;
            for (let k = 0; k < 3; k++) {
              nrm[o + i + k * 3] = nx;
              nrm[o + i + k * 3 + 1] = ny;
              nrm[o + i + k * 3 + 2] = nz;
            }
          }
        }

        groups.push({
          material: resolveMaterial(t.material, p.localSymbols),
          start,
          count: src.length / 3
        });
        o += src.length;
      }
    }

    return { name, pos, nrm, uv, uv2, col, groups };
  };

  return { names: [...nodes.keys(), ...geoByName.keys()], build };
}

const daeMeshesCache = new Map();

export function buildAllDaeMeshes(text, local = false) {
  if (typeof text === 'string' && text.length > 0) {
    const key = `${local ? 1 : 0}:${text.length}:${text.slice(0, 128)}:${text.slice(-128)}`;
    const cached = daeMeshesCache.get(key);
    if (cached) {
      daeMeshesCache.delete(key);
      daeMeshesCache.set(key, cached);
      return cached;
    }
    const f = readDae(text);
    const meshes = [];
    for (const name of f.names) {
      const m = f.build(name, local);
      if (m) meshes.push(m);
    }
    const res = { names: f.names, meshes };
    if (daeMeshesCache.size >= 3) {
      const oldest = daeMeshesCache.keys().next().value;
      daeMeshesCache.delete(oldest);
    }
    daeMeshesCache.set(key, res);
    return res;
  }
  const f = readDae(text);
  const meshes = [];
  for (const name of f.names) {
    const m = f.build(name, local);
    if (m) meshes.push(m);
  }
  return { names: f.names, meshes };
}
