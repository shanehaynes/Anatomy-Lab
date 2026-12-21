// Pre-optimisation fixes on the raw Blender export: build/raw/*.glb -> build/prep/*.glb
//  1. Material names carry meaning (e.g. muscle action "Flexion"); gltf-transform's dedup would merge
//     identically-styled materials and keep one name, so each material gets its name in extras.
//  2. Z-Anatomy cuts a display window through the stomach wall and mucosa; cap those boundary loops.
// Run: node tools/prep_raw.mjs   (from the repo root; uses app/node_modules)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(path.resolve('app/package.json'));
const { NodeIO } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');

const CAP = new Set(['Stomach', 'Mucosa of stomach']);
const atlas = JSON.parse(fs.readFileSync('build/atlas_raw.json', 'utf8'));
const capIds = new Set(Object.values(atlas.structures).filter((s) => CAP.has(s.name ?? s.src)).map((s) => s.id));

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync('build/prep', { recursive: true });

function capHoles(prim) {
  const posA = prim.getAttribute('POSITION');
  const pos = posA.getArray();
  const idx = Array.from(prim.getIndices().getArray());
  const key = (i) => `${Math.round(pos[3 * i] * 1e5)},${Math.round(pos[3 * i + 1] * 1e5)},${Math.round(pos[3 * i + 2] * 1e5)}`;
  // weld by position so seams do not read as holes
  const canon = new Map(), rep = [];
  for (let i = 0; i < pos.length / 3; i++) { const k = key(i); if (!canon.has(k)) canon.set(k, i); rep[i] = canon.get(k); }
  // directed boundary edges: an edge whose reverse never appears
  const dir = new Map();
  for (let t = 0; t < idx.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) dir.set(`${rep[idx[t + a]]}>${rep[idx[t + b]]}`, true);
  const next = new Map();
  for (const k of dir.keys()) { const [a, b] = k.split('>').map(Number); if (!dir.has(`${b}>${a}`)) next.set(a, b); }
  const seen = new Set(), loops = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let v = start;
    while (v !== undefined && !seen.has(v)) { seen.add(v); loop.push(v); v = next.get(v); }
    if (v === start && loop.length >= 3) loops.push(loop);
  }
  if (!loops.length) return 0;
  // append one centroid vertex per loop and fan-triangulate (winding continues the surface's orientation)
  const extra = [];
  const nv = pos.length / 3;
  const nrm = prim.getAttribute('NORMAL')?.getArray();
  const capN = [];
  loops.forEach((loop, li) => {
    const c = [0, 0, 0], n = [0, 0, 0];
    for (const v of loop) for (let k = 0; k < 3; k++) { c[k] += pos[3 * v + k] / loop.length; if (nrm) n[k] += nrm[3 * v + k]; }
    // bulge the cap to follow the surrounding curvature: spherical cap with rim radius r and rim
    // normals tilted by theta from the mean normal has sagitta r * tan(theta / 2)
    const nl = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] /= nl;
    if (nrm) {
      let r = 0, th = 0;
      for (const v of loop) {
        r += Math.hypot(pos[3 * v] - c[0], pos[3 * v + 1] - c[1], pos[3 * v + 2] - c[2]) / loop.length;
        th += Math.acos(Math.min(1, Math.max(-1, nrm[3 * v] * n[0] + nrm[3 * v + 1] * n[1] + nrm[3 * v + 2] * n[2]))) / loop.length;
      }
      const h = r * Math.tan(th / 2);
      for (let k = 0; k < 3; k++) c[k] += n[k] * h;
    }
    capN.push(n);
    extra.push(...c);
    const ci = nv + li;
    for (let i = 0; i < loop.length; i++) idx.push(loop[(i + 1) % loop.length], loop[i], ci);
  });
  const np = new Float32Array(pos.length + extra.length);
  np.set(pos); np.set(extra, pos.length);
  posA.setArray(np);
  for (const sem of prim.listSemantics()) {
    if (sem === 'POSITION') continue;
    const a = prim.getAttribute(sem), arr = a.getArray(), sz = a.getElementSize();
    const out = new arr.constructor(arr.length + loops.length * sz);
    out.set(arr);
    for (let li = 0; li < loops.length; li++) for (let k = 0; k < sz; k++) out[arr.length + li * sz + k] = sem === 'NORMAL' ? capN[li][k] : arr[loops[li][0] * sz + k];
    a.setArray(out);
  }
  const IdxT = np.length / 3 > 65535 ? Uint32Array : prim.getIndices().getArray().constructor;
  prim.getIndices().setArray(new IdxT(idx));
  return loops.length;
}

for (const f of fs.readdirSync('build/raw').filter((f) => f.endsWith('.glb'))) {
  const doc = await io.read(path.join('build/raw', f));
  for (const m of doc.getRoot().listMaterials()) m.setExtras({ ...m.getExtras(), src: m.getName() });
  for (const n of doc.getRoot().listNodes()) {
    if (!capIds.has(n.getName()) || !n.getMesh()) continue;
    for (const p of n.getMesh().listPrimitives()) console.log(f, n.getName(), 'capped loops:', capHoles(p));
  }
  await io.write(path.join('build/prep', f), doc);
}
