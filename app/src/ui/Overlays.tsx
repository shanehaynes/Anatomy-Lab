import { useEffect, useRef, useState } from 'preact/hooks';
import * as st from '../store';
import { contextMenu, cmd, hoverPos, viewer } from '../controller';
import { sideLabel, type Structure } from '../data/atlas';
import { SYSTEM_BY_KEY } from '../data/layers';
import { Icon } from './icons';

export function Tooltip() {
  const h = st.hovered.value;
  const a = st.atlas.value;
  if (!h || !a || h.x < 0 || st.quiz.value) return null;
  const s = a.byId.get(h.id) as Structure | undefined;
  if (!s) return null;
  const p = hoverPos.value;
  const dissect = st.tool.value === 'dissect';
  return (
    <div class={'tooltip' + (dissect ? ' dissect' : '')} style={{ transform: `translate(${p.x + 14}px, ${p.y + 16}px)` }}>
      <span class="swatch sm" style={{ background: SYSTEM_BY_KEY[s.system]?.color }} />
      {s.name}{s.side && <span class="tt-side">{sideLabel(s.side)}</span>}
      {dissect && <span class="tt-hint">click to remove</span>}
    </div>
  );
}

export function ContextMenu() {
  const m = contextMenu.value;
  const a = st.atlas.value;
  if (!m || !a) return null;
  const s = a.byId.get(m.id) as Structure;
  const close = () => (contextMenu.value = null);
  const item = (icon: string, label: string, run: () => void, k?: string) => (
    <button onClick={() => { run(); close(); }}><Icon name={icon} size={15} /><span>{label}</span>{k && <span class="kbd-mini">{k}</span>}</button>
  );
  const parent = s.parent ? a.byId.get(s.parent) : undefined;
  return (
    <div class="ctx" style={{ left: `${Math.min(m.x, window.innerWidth - 230)}px`, top: `${Math.min(m.y, window.innerHeight - 260)}px` }} onPointerDown={(e) => e.stopPropagation()}>
      <div class="ctx-title">{s.name}{s.side && <span class="tt-side">{sideLabel(s.side)}</span>}</div>
      {item('eyeOff', 'Hide', () => cmd.hideSelection(), 'H')}
      {item('target', 'Isolate', () => cmd.isolateSelection(), 'I')}
      {item('focus', 'Focus', () => cmd.focusSelection(), 'F')}
      {parent && item('tree', `Select “${parent.name}”`, () => cmd.reveal(a.descendants(parent.id).slice(0, 600), parent.id))}
      {item('scalpel', 'Uncover (remove what is in front)', () => cmd.uncover(), 'U')}
    </div>
  );
}

export function Toast() {
  const t = st.toast.value;
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => { if (st.toast.value === t) st.toast.value = null; }, 3800);
    return () => clearTimeout(h);
  }, [t]);
  if (!t) return null;
  return (
    <div class="toast" role="status">
      <span>{t.text}</span>
      {t.action && <button class="link" onClick={() => { t.action!.run(); st.toast.value = null; }}>{t.action.label}</button>}
    </div>
  );
}

export function Loader() {
  const l = st.loadState.value;
  if (l.done) return null;
  return (
    <div class="loader">
      <div class="loader-card">
        <div class="brand big"><Logo />AnatomyLab</div>
        <div class="bar"><i style={{ width: `${Math.round(l.progress * 100)}%` }} /></div>
        <div class="fine">{l.error ? l.error : `Loading ${l.label}…`}</div>
      </div>
    </div>
  );
}

export function Logo() {
  return (
    <svg class="logo" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
      <circle cx="12" cy="4.5" r="2.3" />
      <path d="M12 7.5v7M12 14.5l-3.5 7M12 14.5l3.5 7M6 10.5c2 .8 4 1 6 1s4-.2 6-1" />
    </svg>
  );
}

const SHORTCUTS: [string, string][] = [
  ['⌘K  or  /', 'Search'],
  ['Click', 'Select · Shift-click adds'],
  ['Double-click', 'Zoom to structure'],
  ['Right-click', 'Actions menu'],
  ['Alt-click', 'Remove structure'],
  ['D', 'Dissect tool (click to remove)'],
  ['H  /  ⇧H', 'Hide selection / restore all'],
  ['I', 'Isolate selection'],
  ['F', 'Focus selection'],
  ['U', 'Uncover: remove what is in front'],
  ['1 – 6', 'Dissection depth'],
  ['L', 'Labels'],
  ['B', 'Landmarks'],
  ['X', 'Cross-section'],
  ['⌘Z  /  ⇧⌘Z', 'Undo / redo'],
  ['0', 'Reset view'],
  ['Esc', 'Clear / exit'],
  ['1 – 4, Enter', 'In a quiz: answer, next'],
];

export function Help() {
  const open = st.helpOpen.value;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector('button')?.focus();
    return () => before?.focus?.();
  }, [open]);
  if (!open) return null;
  const keepFocus = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const stops = box.current!.querySelectorAll<HTMLElement>('button, a[href]');
    const first = stops[0], last = stops[stops.length - 1];
    if (e.shiftKey ? document.activeElement === first : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  };
  return (
    <div class="overlay" onClick={() => (st.helpOpen.value = false)}>
      <div class="help" ref={box} role="dialog" aria-modal="true" aria-labelledby="help-title" onKeyDown={keepFocus} onClick={(e) => e.stopPropagation()}>
        <header><h2 id="help-title">Using AnatomyLab</h2><button class="icon-btn" title="Close" aria-label="Close help" onClick={() => (st.helpOpen.value = false)}><Icon name="x" /></button></header>
        <div class="help-grid">
          <div>
            <h4>Navigate</h4>
            <p>Drag to rotate · right-drag to pan · scroll to zoom toward the cursor.</p>
            <h4>Keyboard</h4>
            <dl>{SHORTCUTS.map(([k, v]) => <><dt key={k}>{k}</dt><dd>{v}</dd></>)}</dl>
          </div>
          <div>
            <h4>Dissecting</h4>
            <p>Use <b>Dissection depth</b> to peel the body layer by layer, the scalpel to remove single structures, <b>Isolate</b> to study one structure in context, and <b>Cross-section</b> to cut through the body in a standard plane. Undo (⌘Z) reverses removing, restoring and isolating.</p>
            <h4>Accuracy</h4>
            <p>Structure names follow <i>Terminologia Anatomica</i> (TA2); Latin terms and TA2 IDs are shown where the name matches TA2 exactly. Models are from a single adult male body and show typical anatomy; normal variation exists. Structures marked <b>Variant</b> are inconstant.</p>
            <p style={{ marginTop: '8px' }}>Muscle and nerve facts were drafted and cross-checked with AI against standard anatomy teaching, not reviewed by an anatomist. Where they differ from your course, follow your course.</p>
            <h4>Imaging convention</h4>
            <p>Axial sections are viewed from the feet, as on CT and MRI: the patient's right is on the left of the screen. The compass at the bottom right shows the current orientation.</p>
            <h4>Credits</h4>
            <p class="fine">3D models: <a href="https://www.z-anatomy.com" target="_blank" rel="noreferrer">Z-Anatomy</a> (CC BY-SA 4.0), derived from <a href="https://lifesciencedb.jp/bp3d/" target="_blank" rel="noreferrer">BodyParts3D</a> © The Database Center for Life Science (CC BY-SA 2.1 JP). Descriptions: Wikipedia (CC BY-SA). Terminology: TA2, FIPAT.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Which way is which: the letters printed at the edges of every CT and MRI. */
export function Compass() {
  const [d, setD] = useState({ left: 'R', right: 'L', top: 'S', bottom: 'I' });
  const ready = !!st.atlas.value;
  useEffect(() => {
    if (!viewer) return;
    const off = viewer.onRender(() => {
      const n = viewer.screenDirections();
      setD((o) => (o.left === n.left && o.top === n.top && o.right === n.right && o.bottom === n.bottom ? o : n));
    });
    return () => { off(); };
  }, [ready]);
  if (!ready) return null;
  const word: Record<string, string> = { L: "patient's left", R: "patient's right", S: 'superior', I: 'inferior', A: 'anterior', P: 'posterior' };
  return (
    <div class="compass" role="img" aria-label={`Screen left is ${word[d.left]}, screen top is ${word[d.top]}`} title={`Screen left: ${word[d.left]} · top: ${word[d.top]}`}>
      <span class="n">{d.top}</span><span class="w">{d.left}</span><span class="e">{d.right}</span><span class="s">{d.bottom}</span>
    </div>
  );
}
