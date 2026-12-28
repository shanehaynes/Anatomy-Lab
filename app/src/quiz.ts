import * as THREE from 'three';
import * as st from './store';
import type { QuizMiss, QuizMode, QuizState } from './store';
import { frameIds, insets, regionOf, viewer } from './controller';
import type { Atlas, Structure } from './data/atlas';
import type { NerveRef } from './data/study';
import { fairOption, type Spot } from './data/landmarks';

const WRONG_ANSWERS = 3;

// ---------------------------------------------------------------- what to ask again
/** Missed items, kept between launches: key -> correct answers still needed before it is dropped. */
const STORE_KEY = 'anatomylab.missed';
const RIGHT_ANSWERS_TO_CLEAR = 2;
let missed: Record<string, number> = {};
try { missed = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') ?? {}; } catch { /* storage unavailable or corrupt: start clean */ }
function recordAnswer(key: string, correct: boolean) {
  if (!correct) missed[key] = RIGHT_ANSWERS_TO_CLEAR;
  else if (missed[key] && --missed[key] <= 0) delete missed[key];
  try { localStorage.setItem(STORE_KEY, JSON.stringify(missed)); } catch { /* keep going in memory */ }
}
/** Naming and finding a structure test the same knowledge; its nerve is a separate fact. */
const keyOf = (mode: QuizMode, subject: string) => (mode === 'nerve' ? 'n:' : mode === 'landmark' ? 'l:' : 's:') + subject;

const recent: string[] = [];

// ---------------------------------------------------------------- the view being quizzed
/**
 * Questions zoom in on small targets. The view the student chose is remembered so the next question is drawn
 * from that, not from the close-up; moving the camera by hand makes the new view the chosen one.
 */
type Pose = [THREE.Vector3, THREE.Vector3];
let chosen: Pose | null = null;
let watching = false;
const pose = (): Pose => [viewer.controls.getPosition(new THREE.Vector3()), viewer.controls.getTarget(new THREE.Vector3())];
const goTo = ([p, t]: Pose, animate: boolean) => { viewer.controls.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, animate); };
/** The student picked a new view: draw the next question from there. */
export function forgetView() { chosen = null; }
function closeUp(move: () => void) {
  // 'control' is a real drag or scroll; 'controlstart' also fires on a plain click and never on the wheel
  if (!watching) { viewer.controls.addEventListener('control', forgetView); watching = true; }
  chosen ??= pose();
  move();
}
/** Run fn with the camera at the chosen view, then put it back where it was. */
function fromChosenView<T>(fn: () => T): T {
  const sync = () => { viewer.controls.update(0); viewer.camera.updateMatrixWorld(); }; // a pending jump only lands on update
  if (!chosen) { sync(); return fn(); }
  const here = pose();
  const at = (p: Pose) => { goTo(p, false); sync(); };
  at(chosen);
  try { return fn(); } finally { at(here); }
}

interface Candidate { subject: string; answer: string; id: string; landmark?: string; weight: number; layer: string; system: string; small?: boolean }

/** A new quiz, or a new mode, wants a few things to choose from. A running one goes on while anything else is left to ask. */
export function quizStart(mode: QuizMode) {
  const a = st.atlas.value;
  if (!a) return;
  if (!st.quiz.value) chosen = null;
  const prev = st.quiz.value;
  const cands = fromChosenView(() => (mode === 'landmark' ? landmarkCandidates(a) : structureCandidates(a, mode === 'nerve')));
  const continuing = prev?.mode === mode;
  // asking again what was just answered would test nothing, and would clear it from the missed items
  const askable = continuing && prev.answered ? cands.filter((c) => c.subject !== prev.subject) : cands;
  if (askable.length < (continuing ? 1 : 4)) {
    st.notify(
      continuing ? 'Nothing else to ask in this view. Show more of the body to go on' : mode === 'landmark' ? 'Landmark questions need bones or organs in view' : mode === 'nerve' ? 'Nerve questions need muscles in view' : 'Show more of the body (zoom out or add layers) to start a quiz',
      mode === 'landmark' ? { label: 'Show bones', run: () => showThen('bones', mode) } : mode === 'nerve' ? { label: 'Show muscles', run: () => showThen('superficial', mode) } : undefined,
    );
    return;
  }
  if (!prev) st.quizMisses.value = [];
  st.quizSummary.value = null;
  if (mode === 'nerve') {
    // one nerve can supply most of what is on screen: share its weight out, so its name is not a safe guess
    const muscles = new Map<string, number>();
    for (const c of cands) muscles.set(c.answer, (muscles.get(c.answer) ?? 0) + 1);
    for (const c of cands) c.weight /= muscles.get(c.answer)!;
  }
  const others = askable.filter((c) => c.answer !== prev?.name);
  const fresh = (others.length ? others : askable).filter((c) => !recent.includes(c.subject));
  // bring back a missed item about every other question, but never straight away
  const due = fresh.filter((c) => missed[keyOf(mode, c.subject)]);
  const pool = due.length && Math.random() < 0.5 ? due : fresh.length ? fresh : others.length ? others : askable;
  const target = weighted(pool);
  recent.push(target.subject);
  if (recent.length > Math.min(12, cands.length - 3)) recent.splice(0, recent.length - Math.min(12, cands.length - 3));

  const wrong = mode === 'nerve' ? nerveDistractors(a, target) : mode === 'landmark' ? landmarkDistractors(a, target, cands) : nameDistractors(a, target, cands);
  st.clearSelection();
  st.quiz.value = {
    mode, target: target.id, landmark: target.landmark, subject: target.subject, name: target.answer,
    choices: shuffle([target.answer, ...wrong]), answered: null, repeat: !!missed[keyOf(mode, target.subject)],
    score: prev?.score ?? 0, total: prev?.total ?? 0, streak: prev?.streak ?? 0,
  };
  // small targets: move closer along the current viewing direction so the highlight is unmistakable
  if (target.landmark) {
    const p = viewer.placed(new THREE.Vector3(...a.landmarkById.get(target.landmark)!.p), target.id);
    const r = viewer.entries.get(target.id)?.radius ?? 0.2;
    closeUp(() => viewer.controls.fitToSphere(new THREE.Sphere(p, THREE.MathUtils.clamp(r, 0.05, 0.16)), true));
  } else if (mode !== 'locate' && target.small) {
    const e = viewer.entries.get(target.id)!;
    const c = viewer.placed(e.center, target.id);
    closeUp(() => viewer.controls.fitToSphere(new THREE.Sphere(c, Math.max(e.radius * 3, 0.1)), true));
  } else if (chosen) goTo(chosen, true);
}

function showThen(depth: string, mode: QuizMode) {
  st.applyDepth(depth);
  requestAnimationFrame(() => quizStart(mode));
}

export function quizAnswer(picked: string) {
  const q = st.quiz.value;
  if (!q || q.answered) return;
  const pickedName = q.mode === 'locate' ? (st.atlas.value!.byId.get(picked) as Structure).name : picked;
  const correct = pickedName === q.name;
  const key = keyOf(q.mode, q.subject);
  recordAnswer(key, correct);
  if (!correct && !st.quizMisses.value.some((m) => m.key === key)) {
    const miss: QuizMiss = { key, subject: q.subject, answer: q.mode === 'nerve' ? q.name : undefined, target: q.target, landmark: q.landmark };
    st.quizMisses.value = [...st.quizMisses.value, miss];
  }
  // either side is right, so show the one that was clicked
  const target = correct && q.mode === 'locate' ? picked : q.target;
  st.quiz.value = { ...q, target, answered: { correct, picked: pickedName }, score: q.score + (correct ? 1 : 0), total: q.total + 1, streak: correct ? q.streak + 1 : 0 };
  if (q.mode === 'locate') closeUp(() => frameIds([target]));
}

let stuck: string | null = null;
function canBeSeen(q: QuizState): boolean {
  if (viewer.entries.get(q.target)?.state !== 'normal') return false;
  if (!q.landmark) return !viewer.isWhollyCutAway(q.target);
  return !viewer.isCutAway(viewer.placed(new THREE.Vector3(...st.atlas.value!.landmarkById.get(q.landmark)!.p), q.target));
}
/** Changing depth, region, side or cross-section can hide what is being asked about: ask something else, unscored. */
export function quizRecheck() {
  const q = st.quiz.value;
  if (!q || q.answered || canBeSeen(q)) { stuck = null; return; }
  if (stuck === q.target) return; // already said there is nothing else to ask
  stuck = q.target;
  quizStart(q.mode);
}
let settling = 0;
/** For sliders: wait for the drag and the camera to settle, so passing over a structure does not use up questions. */
export function quizRecheckSoon() {
  clearTimeout(settling);
  settling = window.setTimeout(() => {
    if (!viewer.hasArrived) return quizRecheckSoon();
    stuck = null; // a new cut may have uncovered something to ask
    quizRecheck();
  }, 300);
}

export function quizStop() {
  const q = st.quiz.value;
  st.quiz.value = null;
  if (q?.total) st.quizSummary.value = { score: q.score, total: q.total, misses: st.quizMisses.value };
}

/** Number keys answer, Enter or Space moves on. Returns true when the key was used. */
export function quizKey(k: string, held = false): boolean {
  const q = st.quiz.value;
  if (!q) return false;
  if (/^[1-9]$/.test(k)) {
    const c = q.mode === 'locate' ? undefined : q.choices[Number(k) - 1];
    if (c) quizAnswer(c);
    return true; // never let a number change the dissection depth under a question
  }
  if ((k === 'Enter' || k === ' ') && q.answered) { if (!held) quizStart(q.mode); return true; }
  return false;
}

// ---------------------------------------------------------------- candidates: only what can be seen from here
function freeRect() {
  const i = insets.value, W = viewer.container.clientWidth, H = viewer.container.clientHeight;
  return {
    area: Math.max(1, (W - i.left - i.right) * (H - i.top - i.bottom)),
    has: (x: number, y: number) => x >= i.left && x <= W - i.right && y >= i.top && y <= H - i.bottom,
  };
}

function structureCandidates(a: Atlas, nerves: boolean): Candidate[] {
  const free = freeRect();
  // a nerve question names its muscle and zooms to it, so small muscles are fair game
  const minArea = nerves ? 150 : Math.max(400, free.area * 0.0015);
  const seen = new Map<string, Candidate & { area: number }>();
  for (const [id, r] of viewer.visibilityScan()) {
    const e = viewer.entries.get(id);
    if (!e || e.state !== 'normal' || e.s.kind !== 'structure' || e.s.layer.startsWith('regions')) continue;
    if (!free.has(r.x, r.y) || r.area < minArea) continue;
    const answer = nerves ? soleNerve(a, e.s.name)?.name : e.s.name;
    if (!answer) continue;
    const cur = seen.get(e.s.name);
    // weighted toward prominent structures
    if (!cur || cur.area < r.area) seen.set(e.s.name, { subject: e.s.name, answer, id, area: r.area, weight: Math.sqrt(r.area), layer: e.s.layer, system: e.s.system, small: r.area < free.area * 0.01 });
  }
  return [...seen.values()];
}

function landmarkCandidates(a: Atlas): Candidate[] {
  const free = freeRect();
  const out = new Map<string, Candidate>();
  const inView = a.landmarks.filter((l) => {
    if (l.variant || /^(Rib|Vertebra|Cervical vertebra|Thoracic vertebra)$/.test(l.name) || viewer.entries.get(l.host)?.state !== 'normal') return false;
    const s = viewer.project(viewer.placed(new THREE.Vector3(...l.p), l.host));
    return !s.behind && free.has(s.x, s.y);
  });
  // each visibility test is a raycast, so stop once there is plenty to choose from; missed ones are tested first
  const order = shuffle(inView).sort((x, y) => Number(!!missed['l:' + y.name]) - Number(!!missed['l:' + x.name]));
  for (const l of order) {
    if (out.size >= 40) break;
    if (out.has(l.name) || !viewer.isPointVisible(viewer.placed(new THREE.Vector3(...l.p), l.host), l.host, 0.0035)) continue;
    const host = a.byId.get(l.host) as Structure;
    out.set(l.name, { subject: l.name, answer: l.name, id: l.host, landmark: l.id, weight: 1, layer: host.layer, system: host.system });
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- wrong answers
/** The supplying nerve, for muscles with exactly one: split supply has no single right answer. */
function soleNerve(a: Atlas, muscle: string): NerveRef | undefined {
  const n = a.study.muscle.get(muscle)?.nerve;
  return n?.length === 1 && !/ via |\((?!CN)/.test(n[0].name) ? n[0] : undefined;
}

function nerveDistractors(a: Atlas, t: Candidate): string[] {
  const right = soleNerve(a, t.subject)!;
  const c = viewer.entries.get(t.id)!.center;
  const home = regionOf.get(t.id) ?? new Set<string>();
  const elsewhere = (id: string) => ![...(regionOf.get(id) ?? [])].some((r) => home.has(r));
  // nerves of nearby muscles in the same region are the plausible ones (the hand hangs beside the hip, so distance alone is not enough)
  const near = a.structures
    .filter((s) => s.layer === 'muscular.muscles' && viewer.entries.has(s.id))
    .map((s) => ({ n: soleNerve(a, s.name), d: viewer.entries.get(s.id)!.center.distanceTo(c) + (elsewhere(s.id) ? 10 : 0) }))
    .filter((x): x is { n: NerveRef; d: number } => !!x.n && !a.study.sameNerve(x.n, right))
    .sort((x, y) => x.d - y.d);
  const names: NerveRef[] = [];
  for (const { n } of near) {
    if (names.length >= 6) break;
    if (!names.some((m) => a.study.sameNerve(m, n))) names.push(n);
  }
  return shuffle(names.map((n) => n.name)).slice(0, WRONG_ANSWERS);
}

function landmarkDistractors(a: Atlas, t: Candidate, cands: Candidate[]): string[] {
  const spot = (id: string): Spot => { const l = a.landmarkById.get(id)!; return { name: l.name, host: (a.byId.get(l.host) as Structure).name, p: l.p }; };
  const target = spot(t.landmark!);
  const near = Math.min(0.008, (viewer.entries.get(t.id)?.radius ?? 0.1) * 0.1);
  const fair = (ids: string[]) => ids.map(spot).filter((s) => fairOption(target, s, near)).map((s) => s.name);
  const host = (a.landmarksByHost.get(t.id) ?? []).filter((l) => !l.variant).map((l) => l.id);
  return pickFrom(t.answer, [
    fair(host),
    fair(cands.filter((c) => c.layer === t.layer).map((c) => c.landmark!)),
    fair(cands.map((c) => c.landmark!)),
    fair(a.landmarks.filter((l) => !l.variant).map((l) => l.id)),
  ]);
}

function nameDistractors(a: Atlas, t: Candidate, cands: Candidate[]): string[] {
  // same layer first (visible ones, then the rest of that layer), then same system
  return pickFrom(t.answer, [
    cands.filter((c) => c.layer === t.layer).map((c) => c.answer),
    (a.byLayer.get(t.layer) ?? []).filter((x) => x.kind === 'structure').map((x) => x.name),
    cands.filter((c) => c.system === t.system).map((c) => c.answer),
    cands.map((c) => c.answer),
  ]);
}

function pickFrom(right: string, tiers: string[][]): string[] {
  const out: string[] = [];
  for (const tier of tiers) for (const n of shuffle([...new Set(tier)])) {
    if (out.length >= WRONG_ANSWERS) return out;
    if (n !== right && !out.includes(n)) out.push(n);
  }
  return out;
}

function weighted(pool: Candidate[]): Candidate {
  let r = Math.random() * pool.reduce((s, c) => s + c.weight, 0);
  return pool.find((c) => (r -= c.weight) <= 0) ?? pool[0];
}

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
