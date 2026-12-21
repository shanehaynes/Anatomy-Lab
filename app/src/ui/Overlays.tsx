import { useEffect } from 'preact/hooks';
import * as st from '../store';
import { contextMenu, cmd, hoverPos, quizAnswer, quizStart, quizStop } from '../controller';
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
      {item('eyeOff', 'Hide everything in front', () => hideInFront(s.id))}
    </div>
  );
}

/** Remove every visible structure that occludes the chosen one from the current viewpoint. */
import { viewer } from '../controller';
import * as THREE from 'three';
function hideInFront(id: string) {
  const e = viewer.entries.get(id);
  if (!e) return;
  const blockers = new Set<string>();
  const ray = new THREE.Raycaster();
  const pts = [e.center];
  const pos = e.meshes[0].geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 40))) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(e.meshes[0].matrixWorld));
  for (const p of pts) {
    const dir = p.clone().sub(viewer.camera.position);
    const d = dir.length();
    ray.set(viewer.camera.position, dir.normalize());
    ray.far = d - 0.002;
    for (const h of ray.intersectObjects(viewer.pickables, false)) {
      if (viewer.sectionActive && viewer.clipPlane.distanceToPoint(h.point) < 0) continue;
      const hid = viewer.meshToId.get(h.object);
      if (hid && hid !== id) blockers.add(hid);
    }
  }
  if (blockers.size) {
    st.hide([...blockers]);
    st.notify(`Removed ${blockers.size} overlying structure${blockers.size > 1 ? 's' : ''}`, { label: 'Undo', run: st.undo });
  } else st.notify('Nothing in front');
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
  ['1 – 6', 'Dissection depth'],
  ['L', 'Labels'],
  ['B', 'Landmarks'],
  ['X', 'Cross-section'],
  ['⌘Z  /  ⇧⌘Z', 'Undo / redo'],
  ['0', 'Reset view'],
  ['Esc', 'Clear / exit'],
];

export function Help() {
  if (!st.helpOpen.value) return null;
  return (
    <div class="overlay" onClick={() => (st.helpOpen.value = false)}>
      <div class="help" onClick={(e) => e.stopPropagation()}>
        <header><h2>Using AnatomyLab</h2><button class="icon-btn" onClick={() => (st.helpOpen.value = false)}><Icon name="x" /></button></header>
        <div class="help-grid">
          <div>
            <h4>Navigate</h4>
            <p>Drag to rotate · right-drag to pan · scroll to zoom toward the cursor.</p>
            <h4>Keyboard</h4>
            <dl>{SHORTCUTS.map(([k, v]) => <><dt key={k}>{k}</dt><dd>{v}</dd></>)}</dl>
          </div>
          <div>
            <h4>Dissecting</h4>
            <p>Use <b>Dissection depth</b> to peel the body layer by layer, the scalpel to remove single structures, <b>Isolate</b> to study one structure in context, and <b>Cross-section</b> to cut through the body in a standard plane. Everything is undoable.</p>
            <h4>Accuracy</h4>
            <p>Structure names follow <i>Terminologia Anatomica</i> (TA2); Latin terms and TA2 IDs are shown where the name matches TA2 exactly. Models are from a single adult male body and show typical anatomy; normal variation exists. Structures marked <b>Variant</b> are inconstant.</p>
            <h4>Credits</h4>
            <p class="fine">3D models: <a href="https://www.z-anatomy.com" target="_blank" rel="noreferrer">Z-Anatomy</a> (CC BY-SA 4.0), derived from <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/" target="_blank" rel="noreferrer">BodyParts3D</a> © The Database Center for Life Science (CC BY-SA 2.1 JP). Descriptions: Wikipedia (CC BY-SA). Terminology: TA2, FIPAT.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function QuizPanel() {
  const q = st.quiz.value;
  const a = st.atlas.value;
  if (!q || !a) return null;
  const target = a.byId.get(q.target) as Structure;
  return (
    <div class="quiz">
      <div class="quiz-head">
        <div class="seg small">
          <button class={q.mode === 'identify' ? 'on' : ''} onClick={() => quizStart('identify')}>Name it</button>
          <button class={q.mode === 'locate' ? 'on' : ''} onClick={() => quizStart('locate')}>Find it</button>
        </div>
        <span class="score">{q.score}/{q.total}{q.streak > 1 ? ` · ${q.streak} in a row` : ''}</span>
        <button class="icon-btn" onClick={quizStop} aria-label="End quiz"><Icon name="x" size={16} /></button>
      </div>
      {q.mode === 'identify' ? (
        <>
          <p class="quiz-q">What is the highlighted structure?</p>
          <div class="choices">
            {q.choices.map((c) => {
              const state = q.answered ? (c === q.name ? ' right' : c === q.answered.picked ? ' wrong' : ' dim') : '';
              return <button key={c} class={'choice' + state} disabled={!!q.answered} onClick={() => quizAnswer(c)}>{c}</button>;
            })}
          </div>
        </>
      ) : (
        <p class="quiz-q">Click the <b>{q.name}</b>{target.side ? ' (either side)' : ''}.</p>
      )}
      {q.answered && (
        <div class={'quiz-fb ' + (q.answered.correct ? 'ok' : 'bad')}>
          <span>{q.answered.correct ? 'Correct.' : q.mode === 'locate' ? `That was the ${q.answered.picked}.` : `It is the ${q.name}.`}</span>
          <button class="btn primary" onClick={() => quizStart(q.mode)} autoFocus>Next</button>
        </div>
      )}
    </div>
  );
}
