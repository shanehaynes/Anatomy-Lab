import { useState, useMemo, useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import * as st from '../store';
import { SYSTEMS, DEPTHS, REGION_FILTERS } from '../data/layers';
import { Icon } from './icons';
import { cmd } from '../controller';
import { isStructure, type Atlas } from '../data/atlas';
import { fold } from '../data/search';

const tab = signal<'layers' | 'browse'>('layers');

export function LayersPanel() {
  if (!st.panelOpen.value.layers) return null;
  return (
    <aside class="panel left" aria-label="Layers">
      <div class="seg tabs">
        <button class={tab.value === 'layers' ? 'on' : ''} onClick={() => (tab.value = 'layers')}><Icon name="layers" size={15} />Layers</button>
        <button class={tab.value === 'browse' ? 'on' : ''} onClick={() => (tab.value = 'browse')}><Icon name="tree" size={15} />Browse</button>
      </div>
      <div class="panel-scroll">{tab.value === 'layers' ? <LayersTab /> : <BrowseTab />}</div>
    </aside>
  );
}

function LayersTab() {
  return (
    <>
      <Section title="Dissection depth">
        <div class="depth">
          {DEPTHS.map((d, i) => (
            <button key={d.key} class={'depth-row' + (st.depth.value === d.key ? ' on' : '')} onClick={() => st.applyDepth(d.key)} title={`${d.hint}  ·  key ${i + 1}`}>
              <span class="depth-dot" />
              <span class="depth-label">{d.label}</span>
              <span class="kbd-mini">{i + 1}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Systems">
        {SYSTEMS.map((s) => <SystemRow key={s.key} sys={s} />)}
      </Section>
      <Section title="Focus">
        <div class="chips">
          {REGION_FILTERS.map((r) => (
            <button key={r.key} class={'chip' + (st.regionFilter.value === r.key ? ' on' : '')} onClick={() => st.setRegion(r.key)}>{r.label}</button>
          ))}
        </div>
        <div class="seg small" style={{ marginTop: '8px' }}>
          {(['R', 'both', 'L'] as const).map((s) => (
            <button key={s} class={st.sideFilter.value === s ? 'on' : ''} onClick={() => st.setSide(s)}>{s === 'both' ? 'Both sides' : s === 'L' ? 'Left only' : 'Right only'}</button>
          ))}
        </div>
      </Section>
      <Section title="Display">
        <div class="seg small">
          {([['natural', 'Natural'], ['parts', 'Distinct'], ['function', 'Muscle action']] as const).map(([k, l]) => (
            <button key={k} class={st.colorMode.value === k ? 'on' : ''} onClick={() => (st.colorMode.value = k)}>{l}</button>
          ))}
        </div>
        {st.colorMode.value === 'function' && <FunctionLegend />}
        <Toggle label="Labels" hint="L" value={st.labelsOn.value} onChange={(v) => (st.labelsOn.value = v)} />
        <Toggle label="Landmarks on selection" hint="B" value={st.landmarksOn.value} onChange={(v) => (st.landmarksOn.value = v)} />
        <Toggle label="Muscle attachments on selection" value={st.attachmentsOn.value} onChange={(v) => (st.attachmentsOn.value = v)} />
        <Toggle label="Ghost hidden context when isolating" value={st.isolateMode.value === 'ghost'} onChange={(v) => (st.isolateMode.value = v ? 'ghost' : 'hide')} />
      </Section>
    </>
  );
}

import { MUSCLE_FN_LEGEND } from '../engine/palette';
function FunctionLegend() {
  return (
    <div class="legend">
      {MUSCLE_FN_LEGEND.map(([k, c]) => (
        <span key={k} class="legend-item"><i style={{ background: c }} />{k}</span>
      ))}
      <p class="fine">Functional grouping from the Z-Anatomy source.</p>
    </div>
  );
}

function SystemRow({ sys }: { sys: (typeof SYSTEMS)[number] }) {
  const [open, setOpen] = useState(false);
  const on = st.systemOn.value[sys.key];
  const op = st.systemOpacity.value[sys.key] ?? 1;
  const toggle = () => st.setSystem(sys.key, !on);
  return (
    <div class={'sys' + (on ? '' : ' off')}>
      <div class="sys-row">
        <button class="sys-main" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name={open ? 'chevDown' : 'chevRight'} size={14} class="chev" />
          <span class="swatch" style={{ background: sys.color }} />
          <span class="sys-label">{sys.label}</span>
          {op < 1 && on && <span class="pill-mini">{Math.round(op * 100)}%</span>}
        </button>
        <button class="icon-btn" onClick={toggle} title={on ? 'Hide system' : 'Show system'} aria-pressed={on}>
          <Icon name={on ? 'eye' : 'eyeOff'} size={16} />
        </button>
      </div>
      {open && (
        <div class="sys-body">
          {sys.layers.map((l) => (
            <label key={l.key} class="check">
              <input type="checkbox" checked={!!st.layerOn.value[l.key]} onChange={(e) => st.setLayer(l.key, (e.target as HTMLInputElement).checked)} />
              <span class="box"><Icon name="check" size={12} /></span>
              {l.label}
            </label>
          ))}
          <div class="slider-row">
            <span>Opacity</span>
            <input type="range" min={0.08} max={1} step={0.01} value={op}
              onInput={(e) => (st.systemOpacity.value = { ...st.systemOpacity.value, [sys.key]: Number((e.target as HTMLInputElement).value) })} />
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: preact.ComponentChildren }) {
  return (
    <section class="sec">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label class="toggle">
      <span>{label}</span>
      {hint && <span class="kbd-mini">{hint}</span>}
      <input type="checkbox" checked={value} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
      <span class="sw" />
    </label>
  );
}

// ------------------------------------------------------------------ browse tree
function BrowseTab() {
  const a = st.atlas.value!;
  const [q, setQ] = useState('');
  const roots = useMemo(() => a.groups.filter((g) => !g.parent && (a.children.get(g.id)?.length ?? 0) > 0), [a]);
  const order = ['regions', 'muscular', 'skeletal', 'joints', 'cardiovascular', 'nervous', 'visceral', 'lymphoid'];
  const sorted = roots.filter((r) => r.system !== 'insertions').sort((x, y) => order.indexOf(x.system ?? '') - order.indexOf(y.system ?? ''));
  const matches = useMemo(() => {
    if (q.trim().length < 2) return null;
    const ql = fold(q);
    const set = new Set<string>();
    for (const n of [...a.structures, ...a.groups]) {
      if (isStructure(n) && n.kind !== 'structure') continue;
      if (ql && [n.name, ...(a.study.aliases[n.name] ?? [])].some((t) => fold(t).includes(ql))) {
        set.add(n.id);
        for (const anc of a.ancestors(n.id)) set.add(anc.id);
      }
    }
    return set;
  }, [q, a]);
  return (
    <div class="browse">
      <div class="input-wrap">
        <Icon name="search" size={15} />
        <input aria-label="Filter hierarchy" placeholder="Filter hierarchy…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      <div class="tree">
        {matches?.size === 0 && <div class="empty">No matches for “{q.trim()}”.</div>}
        {sorted.filter((r) => !matches || matches.has(r.id)).map((r) => <TreeNode key={r.id} atlas={a} id={r.id} depth={0} filter={matches} />)}
      </div>
    </div>
  );
}

function TreeNode({ atlas, id, depth, filter }: { atlas: Atlas; id: string; depth: number; filter: Set<string> | null }) {
  const n = atlas.byId.get(id)!;
  const kids = (atlas.children.get(id) ?? []).filter((k) => {
    const c = atlas.byId.get(k)!;
    if (isStructure(c) && c.kind !== 'structure') return false;
    return !filter || filter.has(k);
  });
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => setOpen(null), [filter]);
  const isOpen = open ?? (filter ? depth < 8 : depth < 1);
  const isS = isStructure(n);
  const selected = st.focusNode.value === id;
  const desc = atlas.descendants(id);
  const allHidden = desc.length > 0 && desc.every((d) => st.hidden.value.has(d));
  const label = isS && n.side ? `${n.name}` : n.name;
  const onSelect = () => {
    if (isS) cmd.reveal([id]);
    else cmd.reveal(desc.slice(0, 600), id);
  };
  return (
    <div class="tn">
      <div class={'tn-row' + (selected ? ' sel' : '')} style={{ paddingLeft: `${6 + depth * 12}px` }}>
        {kids.length ? (
          <button class="tn-chev" onClick={() => setOpen(!isOpen)} aria-label={isOpen ? 'Collapse' : 'Expand'}><Icon name={isOpen ? 'chevDown' : 'chevRight'} size={13} /></button>
        ) : <span class="tn-chev" />}
        <button class="tn-label" onClick={onSelect} title={n.name}>
          {label}
          {isS && n.side && <span class="side-mini">{n.side}</span>}
          {!isS && <span class="count">{desc.length}</span>}
        </button>
        {desc.length > 0 && (
          <button class="icon-btn tiny" title={allHidden ? 'Show' : 'Hide'} onClick={() => (allHidden ? st.unhide(desc) : st.hide(desc))}>
            <Icon name={allHidden ? 'eyeOff' : 'eye'} size={14} />
          </button>
        )}
      </div>
      {isOpen && kids.length > 0 && kids.slice(0, 400).map((k) => <TreeNode key={k} atlas={atlas} id={k} depth={depth + 1} filter={filter} />)}
    </div>
  );
}
