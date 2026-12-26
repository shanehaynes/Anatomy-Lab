import { signal, computed, batch } from '@preact/signals';
import { isStructure, type Atlas, type Structure, type SystemKey } from './data/atlas';
import { SYSTEMS, DEPTHS } from './data/layers';
import type { ColorMode } from './engine/palette';

export const atlas = signal<Atlas | null>(null);
export const loadState = signal<{ progress: number; label: string; done: boolean; error?: string }>({ progress: 0, label: 'Preparing', done: false });

// ---------------------------------------------------------------- layers
const defaultLayers = () => Object.fromEntries(SYSTEMS.flatMap((s) => s.layers.map((l) => [l.key, l.on])));
export const layerOn = signal<Record<string, boolean>>(defaultLayers());
export const systemOn = signal<Record<string, boolean>>(Object.fromEntries(SYSTEMS.map((s) => [s.key, s.key !== 'lymphoid'])));
export const systemOpacity = signal<Record<string, number>>(Object.fromEntries(SYSTEMS.map((s) => [s.key, 1])));
export const hideSuperficial = signal(false);
export const depth = signal<string>('superficial');
export const regionFilter = signal<string>('all');
export const sideFilter = signal<'both' | 'L' | 'R'>('both');

/** structures shown on demand (picked in search while their layer is off), until the layers are next changed */
export const revealed = signal<ReadonlySet<string>>(new Set());
function unreveal(off: (s: Structure) => boolean) {
  const keep = [...revealed.value].filter((id) => { const s = atlas.value?.byId.get(id); return !(isStructure(s) && off(s)); });
  if (keep.length !== revealed.value.size) revealed.value = new Set(keep);
}
export function setSystem(key: string, on: boolean) {
  batch(() => {
    systemOn.value = { ...systemOn.value, [key]: on };
    if (!on) unreveal((s) => s.system === key);
  });
}
export function setLayer(key: string, on: boolean) {
  batch(() => {
    layerOn.value = { ...layerOn.value, [key]: on };
    if (!on) unreveal((s) => s.layer === key);
  });
}
export function setRegion(key: string) {
  batch(() => { regionFilter.value = key; revealed.value = new Set(); });
}
export function setSide(side: 'both' | 'L' | 'R') {
  batch(() => {
    sideFilter.value = side;
    if (side !== 'both') unreveal((s) => !!s.side && s.side !== side);
  });
}

export function applyDepth(key: string) {
  const d = DEPTHS.find((x) => x.key === key)!;
  batch(() => {
    depth.value = key;
    revealed.value = new Set();
    hideSuperficial.value = !!d.hideSuperficial;
    const on: Record<string, boolean> = {};
    for (const s of SYSTEMS) on[s.key] = d.systems.includes(s.key as SystemKey);
    // lymphatics are clutter in the default dissection levels; keep the user's choice
    on.lymphoid = systemOn.value.lymphoid;
    systemOn.value = on;
  });
}

// ---------------------------------------------------------------- dissection state
export const hidden = signal<ReadonlySet<string>>(new Set());
export const isolated = signal<ReadonlySet<string> | null>(null);
export const isolateMode = signal<'ghost' | 'hide'>('ghost');

interface Snapshot { hidden: ReadonlySet<string>; isolated: ReadonlySet<string> | null }
const undoStack: Snapshot[] = [];
const redoStack: Snapshot[] = [];
export const historySize = signal({ undo: 0, redo: 0 });
const snap = (): Snapshot => ({ hidden: hidden.value, isolated: isolated.value });
function pushHistory() {
  undoStack.push(snap());
  if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
  historySize.value = { undo: undoStack.length, redo: 0 };
  dropToast();
}
/** A toast's "Undo" refers to the action that raised it; once the history has moved it would undo something else. */
function dropToast() {
  if (toast.value?.action) toast.value = null;
}
export function undo() {
  const s = undoStack.pop();
  if (!s) return;
  dropToast();
  redoStack.push(snap());
  batch(() => { hidden.value = s.hidden; isolated.value = s.isolated; });
  historySize.value = { undo: undoStack.length, redo: redoStack.length };
}
export function redo() {
  const s = redoStack.pop();
  if (!s) return;
  dropToast();
  undoStack.push(snap());
  batch(() => { hidden.value = s.hidden; isolated.value = s.isolated; });
  historySize.value = { undo: undoStack.length, redo: redoStack.length };
}
export function hide(ids: string[]) {
  if (!ids.length) return;
  pushHistory();
  const h = new Set(hidden.value);
  ids.forEach((i) => h.add(i));
  batch(() => {
    hidden.value = h;
    selection.value = selection.value.filter((x) => !h.has(x));
  });
}
export function unhide(ids: string[]) {
  pushHistory();
  const h = new Set(hidden.value);
  ids.forEach((i) => h.delete(i));
  hidden.value = h;
}
export function showAll() {
  if (!hidden.value.size && !isolated.value) return;
  pushHistory();
  batch(() => { hidden.value = new Set(); isolated.value = null; });
}
export function isolate(ids: string[] | null) {
  pushHistory();
  isolated.value = ids && ids.length ? new Set(ids) : null;
}

// ---------------------------------------------------------------- selection & inspection
/** structure ids that are highlighted in the scene */
export const selection = signal<string[]>([]);
/** the node shown in the inspector: structure, group or landmark id */
export const focusNode = signal<string | null>(null);
export const hovered = signal<{ id: string; x: number; y: number } | null>(null);
export const hoveredLandmark = signal<string | null>(null);

export function select(ids: string[], node?: string | null) {
  batch(() => {
    selection.value = ids;
    focusNode.value = node === undefined ? ids[0] ?? null : node;
  });
}
export function clearSelection() {
  batch(() => { selection.value = []; focusNode.value = null; });
}

// ---------------------------------------------------------------- tools & display
export const tool = signal<'select' | 'dissect'>('select');
export const labelsOn = signal(false);
export const landmarksOn = signal(true);
export const attachmentsOn = signal(true);
export const colorMode = signal<ColorMode>('natural');
export const section = signal<{ axis: 'none' | 'axial' | 'sagittal' | 'coronal'; pos: number; flip: boolean }>({ axis: 'none', pos: 0.5, flip: false });
export const explode = signal(0);
export const panelOpen = signal({ layers: true });
export const searchOpen = signal(false);
export const helpOpen = signal(false);
export const toast = signal<{ text: string; action?: { label: string; run: () => void }; t: number } | null>(null);

export function notify(text: string, action?: { label: string; run: () => void }) {
  toast.value = { text, action, t: performance.now() };
}

export const hiddenCount = computed(() => hidden.value.size);

// ---------------------------------------------------------------- quiz
export type QuizMode = 'identify' | 'locate' | 'landmark' | 'nerve';
export interface QuizState {
  mode: QuizMode;
  target: string; // structure id (for a landmark question, the bone it is on)
  landmark?: string; // landmark id
  subject: string; // name of the structure or landmark asked about
  name: string; // the correct answer
  choices: string[];
  answered: null | { correct: boolean; picked: string };
  score: number;
  total: number;
  streak: number;
  /** asked again because it was missed earlier */
  repeat: boolean;
}
export interface QuizMiss { key: string; subject: string; answer?: string; target: string; landmark?: string }
export const quiz = signal<QuizState | null>(null);
/** what this session got wrong, listed when the quiz ends */
export const quizMisses = signal<QuizMiss[]>([]);
export const quizSummary = signal<{ score: number; total: number; misses: QuizMiss[] } | null>(null);
