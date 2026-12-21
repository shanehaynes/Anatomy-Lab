import * as THREE from 'three';
import { effect, signal, batch } from '@preact/signals';
import { Viewer, type Entry, type Appearance } from './engine/viewer';
import { LabelLayer, type LabelItem } from './engine/labels';
import { isLandmark, isStructure, type Atlas, type Structure } from './data/atlas';
import { REGION_FILTERS } from './data/layers';
import * as st from './store';

export const contextMenu = signal<{ x: number; y: number; id: string } | null>(null);
export let viewer: Viewer;
export let labels: LabelLayer;
let atlasRef: Atlas;
const regionOf = new Map<string, Set<string>>();
const lastPick = new Map<string, THREE.Vector3>();
/** structures revealed on demand (selected from search while their layer is off) */
export const revealed = signal<ReadonlySet<string>>(new Set());

export const loadTick = signal(0);
export const insets = signal({ left: 0, right: 0, top: 64, bottom: 84 });

export function initController(container: HTMLElement, atlas: Atlas) {
  atlasRef = atlas;
  viewer = new Viewer(container);
  viewer.loadedListeners.add(() => loadTick.value++);
  viewer.setInsets(insets.value);
  computeRegions(atlas);
  labels = new LabelLayer(container, viewer, atlas, {
    onClick: (it) => {
      if (it.kind === 'landmark') {
        const lm = atlas.landmarkById.get(it.id)!;
        st.select([lm.host], lm.id);
      } else st.select([it.id]);
    },
    onHover: (it) => {
      st.hoveredLandmark.value = it?.kind === 'landmark' ? it.id : null;
      st.hovered.value = it && it.kind === 'structure' ? { id: it.id, x: -1, y: -1 } : null;
    },
    insets: () => insets.value,
  });
  if (import.meta.env.DEV) (window as any).__app = { viewer, st, cmd, atlas, labels };
  bindPointer(viewer.renderer.domElement);
  bindKeys();
  bindEffects();
  return viewer;
}

function computeRegions(atlas: Atlas) {
  const tag = (r: string) =>
    r === 'Head' || r === 'Neck' ? 'head' : r === 'Trunk' ? 'trunk' : /upper limb|hand/i.test(r) ? 'upper' : /lower limb|foot/i.test(r) ? 'lower' : null;
  for (const s of atlas.structures) {
    const set = new Set<string>();
    for (const r of s.regions) { const t = tag(r); if (t) set.add(t); }
    if (!set.size && s.bbox) {
      const cx = (s.bbox[0][0] + s.bbox[1][0]) / 2, cy = (s.bbox[0][1] + s.bbox[1][1]) / 2;
      set.add(cy > 1.44 ? 'head' : Math.abs(cx) > 0.16 && cy > 0.65 ? 'upper' : cy < 0.8 ? 'lower' : 'trunk');
    }
    regionOf.set(s.id, set);
  }
}

// ------------------------------------------------------------------ appearance
function bindEffects() {
  effect(() => {
    void loadTick.value;
    const lo = st.layerOn.value, so = st.systemOn.value, sop = st.systemOpacity.value, hs = st.hideSuperficial.value;
    const rf = REGION_FILTERS.find((r) => r.key === st.regionFilter.value)!;
    const sf = st.sideFilter.value;
    const hid = st.hidden.value, iso = st.isolated.value, ghost = st.isolateMode.value === 'ghost';
    const sel = new Set(st.selection.value);
    const hov = st.hovered.value?.id;
    const rev = revealed.value;
    const q = st.quiz.value;
    const att = new Set<string>();
    if (st.attachmentsOn.value) for (const id of sel) for (const a of (atlasRef.byId.get(id) as Structure | undefined)?.attach ?? []) att.add(a);
    const rkeys = rf.key === 'all' ? null : rf.key;

    viewer.applyAppearance((e: Entry): Appearance => {
      const s = e.s, id = s.id;
      let vis: boolean;
      if (s.system === 'insertions') vis = !!lo['insertions.attachments'] || att.has(id);
      else vis = !!so[s.system] && !!lo[s.layer] && !(hs && s.superficial);
      if (vis && rkeys && !regionOf.get(id)?.has(rkeys)) vis = false;
      if (vis && sf !== 'both' && s.side && s.side !== sf) vis = false;
      if (rev.has(id) || att.has(id)) vis = true;
      if (hid.has(id)) vis = false;
      let state: Appearance['state'] = vis ? 'normal' : 'hidden';
      if (iso) {
        if (iso.has(id) || att.has(id)) state = hid.has(id) ? 'hidden' : 'normal';
        // only the skeleton stays as context: thousands of stacked translucent layers would bury deep structures
        else state = vis && ghost && s.system === 'skeletal' ? 'ghost' : 'hidden';
      }
      let highlight: Appearance['highlight'] = 0;
      if (q && q.target === id && q.mode === 'identify') highlight = 2;
      else if (q?.answered && q.target === id) highlight = 3;
      else if (sel.has(id)) highlight = 2;
      else if (hov === id) highlight = 1;
      const opacity = s.system === 'insertions' ? 1 : sop[s.system] ?? 1;
      return { state, opacity, highlight };
    });
    if (st.explode.peek() > 0) viewer.setExplode(st.explode.peek(), st.selection.peek().length > 1 ? st.selection.peek() : null);
    labels?.refresh();
  });

  effect(() => viewer.setColorMode(st.colorMode.value));
  let lastCut = 'none:false';
  effect(() => {
    const s = st.section.value;
    viewer.setSection(s.axis, s.pos, s.flip);
    // turning a cut on (or switching plane/side) swings the camera round so the cut face is in view
    const key = `${s.axis}:${s.flip}`;
    if (key !== lastCut && s.axis !== 'none') viewer.viewCut();
    lastCut = key;
    labels?.refresh();
  });
  effect(() => {
    const f = st.explode.value;
    viewer.setExplode(f, st.selection.peek().length > 1 ? st.selection.peek() : null);
    labels?.refresh();
  });

  // labels: callouts for the selection, landmark pins for selected bones, auto labels
  effect(() => {
    labels.autoOn = st.labelsOn.value && !st.quiz.value;
    const sel = st.selection.value;
    const focus = st.focusNode.value;
    const q = st.quiz.value;
    const callouts: LabelItem[] = [];
    if (!q) {
      for (const id of sel.slice(0, 8)) {
        const s = atlasRef.byId.get(id);
        if (!isStructure(s)) continue;
        // a bone showing its landmark column is already named by the inspector; its callout would collide
        if (st.landmarksOn.value && sel.length <= 4 && atlasRef.landmarksByHost.get(id)?.length) continue;
        const e = viewer.entries.get(id);
        if (!e) continue;
        const picked = lastPick.get(id);
        const a = picked ? picked.clone() : e.center.clone();
        callouts.push({ key: 'c:' + id, id, kind: 'structure', text: s.name, anchor: a, owner: id, dynamic: !picked });
      }
    }
    labels.setCallouts(callouts);
    const pins = [];
    if (st.landmarksOn.value && !q) {
      const focusLm = focus ? atlasRef.landmarkById.get(focus) : undefined;
      if (focusLm) pins.push(focusLm);
      else for (const id of sel.slice(0, 4)) pins.push(...(atlasRef.landmarksByHost.get(id) ?? []));
    }
    labels.setPins(pins);
  });
}

// ------------------------------------------------------------------ pointer
function bindPointer(el: HTMLCanvasElement) {
  let down: { x: number; y: number; t: number; b: number } | null = null;
  let raf = 0;
  let last: PointerEvent | null = null;
  el.addEventListener('pointermove', (ev) => {
    last = ev;
    if (ev.buttons) { if (st.hovered.value) st.hovered.value = null; return; }
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!last || viewer.isMoving) return;
      const hit = viewer.pick(last.clientX, last.clientY);
      const cur = st.hovered.value;
      if (!hit) { if (cur) st.hovered.value = null; return; }
      hoverPos.value = { x: last.clientX, y: last.clientY };
      if (!cur || cur.id !== hit.id) st.hovered.value = { id: hit.id, x: last.clientX, y: last.clientY };
    });
  });
  el.addEventListener('pointerleave', () => { st.hovered.value = null; });
  el.addEventListener('pointerdown', (ev) => {
    down = { x: ev.clientX, y: ev.clientY, t: performance.now(), b: ev.button };
    contextMenu.value = null;
  });
  el.addEventListener('contextmenu', (ev) => ev.preventDefault());
  el.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5;
    const quick = performance.now() - down.t < 500;
    const b = down.b;
    down = null;
    if (moved || !quick) return;
    const hit = viewer.pick(ev.clientX, ev.clientY);
    if (b === 2) {
      if (st.quiz.value && !st.quiz.value.answered) return; // the context menu title would give the answer away
      if (hit) {
        storePick(hit.id, hit.point);
        if (!st.selection.value.includes(hit.id)) st.select([hit.id]);
        contextMenu.value = { x: ev.clientX, y: ev.clientY, id: hit.id };
      }
      return;
    }
    if (b !== 0) return;
    const q = st.quiz.value;
    if (q && q.mode === 'locate' && !q.answered) {
      if (hit) quizAnswer(hit.id);
      return;
    }
    if (q && !q.answered) return; // selecting would open the inspector with the answer
    if (!hit) {
      if (!ev.shiftKey) st.clearSelection();
      return;
    }
    storePick(hit.id, hit.point);
    if (st.tool.value === 'dissect' || ev.altKey) {
      const s = atlasRef.byId.get(hit.id) as Structure;
      st.hide([hit.id]);
      st.notify(`Removed ${s.name}${s.side ? ` (${s.side === 'L' ? 'left' : 'right'})` : ''}`, { label: 'Undo', run: st.undo });
      return;
    }
    if (ev.shiftKey || ev.metaKey) {
      const cur = st.selection.value;
      if (cur.includes(hit.id)) {
        const next = cur.filter((x) => x !== hit.id);
        const f = st.focusNode.value;
        st.select(next, f && next.includes(f) ? f : next[next.length - 1]);
      } else st.select([...cur, hit.id], hit.id);
    } else st.select([hit.id]);
  });
  el.addEventListener('dblclick', (ev) => {
    const hit = viewer.pick(ev.clientX, ev.clientY);
    if (hit) {
      viewer.controls.setOrbitPoint(hit.point.x, hit.point.y, hit.point.z);
      frameIds([hit.id]);
    }
  });
}
export const hoverPos = signal({ x: 0, y: 0 });

/** Remember where a structure was clicked, in un-exploded coordinates (the label layer re-applies explode). */
function storePick(id: string, p: THREE.Vector3) {
  const e = viewer.entries.get(id);
  lastPick.set(id, e ? p.clone().sub(e.root.position).add(e.basePos) : p.clone());
}

/** What the inspector's actions apply to: the selection, or the structure it is showing. */
function targets(): string[] {
  const sel = st.selection.value;
  if (sel.length) return sel;
  const f = st.focusNode.value;
  return f && isStructure(atlasRef.byId.get(f)) ? [f] : [];
}

// ------------------------------------------------------------------ commands
export const cmd = {
  focusSelection() {
    const sel = targets();
    if (sel.length) frameIds(sel);
    else viewer.home();
  },
  hideSelection() {
    let sel = st.selection.value;
    // the inspector keeps showing a structure after it is hidden; 'h' on it toggles it back
    const f = st.focusNode.value;
    if (!sel.length && f && st.hidden.value.has(f)) { st.unhide([f]); st.select([f]); return; }
    if (!sel.length && f && isStructure(atlasRef.byId.get(f))) sel = [f];
    if (!sel.length) return;
    const name = (atlasRef.byId.get(sel[0]) as Structure).name;
    st.hide(sel);
    st.notify(sel.length > 1 ? `Hid ${sel.length} structures` : `Hid ${name}`, { label: 'Undo', run: st.undo });
  },
  isolateSelection() {
    const sel = targets();
    if (st.isolated.value && (!sel.length || sameSet(st.isolated.value, sel))) {
      st.isolate(null);
      return;
    }
    if (!sel.length) return;
    st.isolate(sel);
    frameIds(sel);
  },
  /** select from search / tree: make sure it is visible, then fly to it */
  reveal(ids: string[], node?: string) {
    const hiddenByUser = ids.filter((i) => st.hidden.value.has(i));
    // unhide first and let the appearance effect run, so what is still hidden is hidden by filters only
    if (hiddenByUser.length) st.unhide(hiddenByUser);
    const iso = st.isolated.value;
    if (iso && ids.some((i) => !iso.has(i))) st.isolate([...iso, ...ids]);
    batch(() => {
      const notShown = ids.filter((i) => viewer.entries.get(i)?.state === 'hidden');
      if (notShown.length) revealed.value = new Set([...revealed.value, ...notShown]);
      st.select(ids, node ?? ids[0]);
    });
    requestAnimationFrame(() => frameIds(ids));
  },
  frame(ids: string[]) {
    frameIds(ids);
  },
  resetAll() {
    batch(() => {
      st.showAll();
      revealed.value = new Set();
      st.explode.value = 0;
      st.section.value = { ...st.section.value, axis: 'none' };
      st.regionFilter.value = 'all';
      st.sideFilter.value = 'both';
      st.clearSelection();
    });
    // closing the inspector changes the free area; fit once the new insets have been applied
    setTimeout(() => viewer.home(), 60);
  },
};

function sameSet(a: ReadonlySet<string>, b: string[]) {
  return a.size === b.length && b.every((x) => a.has(x));
}

// ------------------------------------------------------------------ quiz
const recentQuiz: string[] = [];
export function quizStart(mode: 'identify' | 'locate') {
  const prev = st.quiz.value;
  const ins = insets.value;
  const W = viewer.container.clientWidth, H = viewer.container.clientHeight;
  const free = Math.max(1, (W - ins.left - ins.right) * (H - ins.top - ins.bottom));
  // ask only about what the student can actually see from here, weighted toward prominent structures
  const vis = viewer.visibilityScan();
  const seen = new Map<string, { id: string; area: number; layer: string; system: string }>();
  for (const [id, r] of vis) {
    const e = viewer.entries.get(id);
    if (!e || e.state !== 'normal' || e.s.kind !== 'structure' || e.s.layer.startsWith('regions')) continue;
    if (r.x < ins.left || r.x > W - ins.right || r.y < ins.top || r.y > H - ins.bottom) continue;
    if (r.area < Math.max(400, free * 0.0015)) continue;
    const cur = seen.get(e.s.name);
    if (!cur || cur.area < r.area) seen.set(e.s.name, { id, area: r.area, layer: e.s.layer, system: e.s.system });
  }
  const cands = [...seen.entries()].map(([name, v]) => ({ name, ...v }));
  if (cands.length < 4) {
    st.notify('Show more of the body (zoom out or add layers) to start a quiz');
    return;
  }
  const fresh = cands.filter((c) => !recentQuiz.includes(c.name));
  const pool = fresh.length >= 4 ? fresh : cands;
  let r = Math.random() * pool.reduce((a, c) => a + Math.sqrt(c.area), 0);
  const target = pool.find((c) => (r -= Math.sqrt(c.area)) <= 0) ?? pool[0];
  recentQuiz.push(target.name);
  if (recentQuiz.length > 12) recentQuiz.shift();
  // distractors: same layer first (visible ones, then the rest of that layer), then same system
  const byLayer = (l: string) => [...new Set(atlasRef.structures.filter((x) => x.kind === 'structure' && x.layer === l).map((x) => x.name))];
  const tiers = [
    cands.filter((c) => c.layer === target.layer).map((c) => c.name),
    byLayer(target.layer),
    cands.filter((c) => c.system === target.system).map((c) => c.name),
    cands.map((c) => c.name),
  ];
  const picks: string[] = [];
  for (const t of tiers) {
    for (const n of shuffle(t)) {
      if (picks.length >= 3) break;
      if (n !== target.name && !picks.includes(n)) picks.push(n);
    }
  }
  st.quiz.value = {
    mode, target: target.id, name: target.name, choices: shuffle([target.name, ...picks]), answered: null,
    score: prev?.score ?? 0, total: prev?.total ?? 0, streak: prev?.streak ?? 0,
  };
  st.clearSelection();
  // small targets: move closer along the current viewing direction so the highlight is unmistakable
  if (mode === 'identify' && target.area < free * 0.01) {
    const e = viewer.entries.get(target.id)!;
    const c = e.center.clone().add(e.root.position).sub(e.basePos);
    viewer.controls.fitToSphere(new THREE.Sphere(c, Math.max(e.radius * 3, 0.1)), true);
  }
}
export function quizAnswer(pickedIdOrName: string) {
  const q = st.quiz.value;
  if (!q || q.answered) return;
  const pickedName = q.mode === 'locate' ? (atlasRef.byId.get(pickedIdOrName) as Structure).name : pickedIdOrName;
  const correct = pickedName === q.name;
  st.quiz.value = { ...q, answered: { correct, picked: pickedName }, score: q.score + (correct ? 1 : 0), total: q.total + 1, streak: correct ? q.streak + 1 : 0 };
  if (q.mode === 'locate') frameIds([q.target]);
}
export function quizStop() {
  st.quiz.value = null;
}
function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/** Frame a selection; leave room beside bones whose landmark labels will be shown. */
export function frameIds(ids: string[]) {
  const pins = st.landmarksOn.value && ids.some((id) => atlasRef.landmarksByHost.get(id)?.length);
  viewer.frame(ids, true, pins ? 190 : 0);
}

// ------------------------------------------------------------------ keyboard
function bindKeys() {
  window.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && ev.key !== 'Escape') return;
    const k = ev.key;
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && k.toLowerCase() === 'k') { ev.preventDefault(); st.searchOpen.value = true; return; }
    if (mod && k.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? st.redo() : st.undo(); return; }
    if (mod) return;
    switch (k) {
      case '/': ev.preventDefault(); st.searchOpen.value = true; break;
      case 'Escape':
        if (st.searchOpen.value) st.searchOpen.value = false;
        else if (st.helpOpen.value) st.helpOpen.value = false;
        else if (contextMenu.value) contextMenu.value = null;
        else if (st.quiz.value) quizStop();
        else if (st.tool.value === 'dissect') st.tool.value = 'select';
        else if (st.selection.value.length) st.clearSelection();
        else if (st.isolated.value) st.isolate(null);
        break;
      case 'h': cmd.hideSelection(); break;
      case 'Backspace': case 'Delete': cmd.hideSelection(); break;
      case 'H': st.showAll(); break;
      case 'i': cmd.isolateSelection(); break;
      case 'f': cmd.focusSelection(); break;
      case 'l': st.labelsOn.value = !st.labelsOn.value; break;
      case 'b': st.landmarksOn.value = !st.landmarksOn.value; break;
      case 'd': st.tool.value = st.tool.value === 'dissect' ? 'select' : 'dissect'; break;
      case 'x': st.section.value = { ...st.section.value, axis: st.section.value.axis === 'none' ? 'axial' : 'none' }; break;
      case '0': viewer.home(); break;
      case '?': st.helpOpen.value = !st.helpOpen.value; break;
      case '1': case '2': case '3': case '4': case '5': case '6': {
        const keys = ['skin', 'superficial', 'deep', 'organs', 'skeleton', 'bones'];
        st.applyDepth(keys[Number(k) - 1]);
        break;
      }
    }
  });
}

export function nodeName(id: string): string {
  const n = atlasRef.get(id);
  return n ? (isLandmark(n) ? n.name : n.name) : id;
}
