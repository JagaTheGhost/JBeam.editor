import { readDae, buildAllDaeMeshes } from './daeParser.js';

const parsed = new Map();
const order = [];

function getParsed(key, text) {
  let f = parsed.get(key);
  if (f) return f;
  if (text === undefined) return null;
  f = readDae(text);
  parsed.set(key, f);
  order.push(key);
  while (order.length > 6) {
    parsed.delete(order.shift());
  }
  return f;
}

self.onmessage = (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'buildAll') {
      const { names, meshes } = buildAllDaeMeshes(m.text, Boolean(m.local));
      const transfer = [];
      for (const mesh of meshes) {
        transfer.push(mesh.pos.buffer, mesh.nrm.buffer);
        if (mesh.uv) transfer.push(mesh.uv.buffer);
        if (mesh.uv2) transfer.push(mesh.uv2.buffer);
        if (mesh.col) transfer.push(mesh.col.buffer);
      }
      self.postMessage({ id: m.id, names, meshes }, transfer);
    } else if (m.type === 'build') {
      const f = getParsed(m.key, m.text);
      if (!f) {
        self.postMessage({ id: m.id, needText: true });
        return;
      }
      const meshes = [];
      const transfer = [];
      for (const name of m.names || []) {
        const mesh = f.build(name, Boolean(m.local));
        if (mesh) {
          meshes.push(mesh);
          transfer.push(mesh.pos.buffer, mesh.nrm.buffer);
          if (mesh.uv) transfer.push(mesh.uv.buffer);
          if (mesh.uv2) transfer.push(mesh.uv2.buffer);
          if (mesh.col) transfer.push(mesh.col.buffer);
        }
      }
      self.postMessage({ id: m.id, meshes }, transfer);
    }
  } catch (err) {
    self.postMessage({ id: m.id, error: String(err?.message || err) });
  }
};
