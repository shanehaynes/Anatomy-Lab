import { useEffect, useState } from 'preact/hooks';
import * as st from '../store';
import { cmd } from '../controller';
import { isGroup, isLandmark, isStructure, sideLabel, type Atlas, type Definition, type Structure, type Landmark, type Group } from '../data/atlas';
import { SYSTEM_BY_KEY, LAYER_LABEL } from '../data/layers';
import { Icon } from './icons';

export function Inspector() {
  const a = st.atlas.value;
  const id = st.focusNode.value;
  if (!a || !id) return null;
  const n = a.get(id);
  if (!n) return null;
  const sel = st.selection.value;
  return (
    <aside class="panel right" aria-label="Structure details">
      <div class="panel-scroll">
        {isLandmark(n) ? <LandmarkView a={a} lm={n} /> : isGroup(n) ? <GroupView a={a} g={n} /> : <StructureView a={a} s={n} />}
        {sel.length > 1 && <MultiList a={a} ids={sel} />}
      </div>
    </aside>
  );
}

function Header({ kicker, color, name, chips, latin, ta2, onClose }: { kicker: string; color: string; name: string; chips?: preact.ComponentChildren; latin?: string; ta2?: number; onClose: () => void }) {
  return (
    <header class="insp-head">
      <div class="kicker"><span class="swatch" style={{ background: color }} />{kicker}
        <button class="icon-btn close" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
      </div>
      <h2>{name}</h2>
      {chips && <div class="chips-row">{chips}</div>}
      {latin && <div class="latin"><i>{latin}</i>{ta2 ? <span class="ta2" title="Terminologia Anatomica 2nd edition ID">TA2 {ta2}</span> : null}</div>}
    </header>
  );
}

function Crumbs({ a, id }: { a: Atlas; id: string }) {
  const anc = a.ancestors(id).filter((x) => !x.id.startsWith('r_'));
  const show = anc.length > 4 ? [anc[0], null, ...anc.slice(-2)] : anc;
  if (!show.length) return null;
  return (
    <nav class="crumbs" aria-label="Hierarchy">
      {show.map((x, i) => x ? (
        <button key={x.id} class="crumb" onClick={() => cmd.reveal(isStructure(x) ? [x.id] : a.descendants(x.id).slice(0, 600), x.id)} title={x.name}>{x.name}</button>
      ) : <span key={'e' + i} class="crumb-ellipsis">…</span>)}
    </nav>
  );
}

function StructureView({ a, s }: { a: Atlas; s: Structure }) {
  const sys = SYSTEM_BY_KEY[s.system];
  const isAttach = s.kind !== 'structure';
  const lms = a.landmarksByHost.get(s.id) ?? [];
  const other = s.side ? a.byName.get(s.name)?.find((x) => x.side && x.side !== s.side) : undefined;
  return (
    <>
      <Header
        kicker={LAYER_LABEL[s.layer] ?? sys?.label ?? s.system}
        color={sys?.color ?? '#999'}
        name={s.name}
        latin={s.latin}
        ta2={s.ta2}
        onClose={() => st.clearSelection()}
        chips={<>
          {s.side && <span class="chip-static">{sideLabel(s.side)}</span>}
          {s.variant && <span class="chip-static warn" title="Inconstant structure: present in some people only">Variant</span>}
          {s.superficial && <span class="chip-static">Superficial layer</span>}
        </>}
      />
      <Crumbs a={a} id={s.id} />
      <div class="actions">
        <Action icon="focus" label="Focus" k="F" run={() => cmd.focusSelection()} />
        {st.hidden.value.has(s.id)
          ? <Action icon="eye" label="Show" k="H" run={() => { st.unhide([s.id]); st.select([s.id]); }} />
          : <Action icon="eyeOff" label="Hide" k="H" run={() => cmd.hideSelection()} />}
        <Action icon="target" label={st.isolated.value && (!st.selection.value.length || (st.isolated.value.size === st.selection.value.length && st.selection.value.every((x) => st.isolated.value!.has(x)))) ? 'Exit isolate' : 'Isolate'} k="I" run={() => cmd.isolateSelection()} />
        {other && <Action icon="flip" label={`Add ${other.side === 'L' ? 'left' : 'right'}`} run={() => st.select([...new Set([...st.selection.value, other.id])], s.id)} />}
      </div>
      {isAttach && s.muscles && s.muscles.length > 0 && (
        <div class="block">
          <h4>{s.kind === 'origin' ? 'Origin of' : 'Insertion of'}</h4>
          {s.muscles.map((m) => <LinkRow key={m} a={a} id={m} />)}
          {s.parent && <><h4>On</h4><LinkRow a={a} id={s.parent} /></>}
        </div>
      )}
      {s.attach && s.attach.length > 0 && <Attachments a={a} s={s} />}
      {lms.length > 0 && <Landmarks lms={lms} bony={s.layer.startsWith('skeletal')} />}
      <Description a={a} defKey={s.def} />
    </>
  );
}

function Attachments({ a, s }: { a: Atlas; s: Structure }) {
  const items = s.attach!.map((id) => a.byId.get(id) as Structure).filter(Boolean);
  const bones = (kind: 'origin' | 'insertion') => {
    const out = new Map<string, string>();
    for (const x of items) if (x.kind === kind && x.parent) {
      const host = a.byId.get(x.parent);
      if (host) out.set(host.id, host.name);
    }
    return [...out.entries()];
  };
  const o = bones('origin'), i = bones('insertion');
  return (
    <div class="block">
      <div class="block-head">
        <h4>Attachments</h4>
        <button class={'mini-toggle' + (st.attachmentsOn.value ? ' on' : '')} onClick={() => (st.attachmentsOn.value = !st.attachmentsOn.value)}>
          <Icon name={st.attachmentsOn.value ? 'eye' : 'eyeOff'} size={13} />{st.attachmentsOn.value ? 'Shown' : 'Hidden'}
        </button>
      </div>
      {o.length > 0 && <div class="att"><span class="att-dot origin" />Origin<div class="att-list">{o.map(([id, name]) => <LinkRow key={id} a={a} id={id} label={name} />)}</div></div>}
      {i.length > 0 && <div class="att"><span class="att-dot insertion" />Insertion<div class="att-list">{i.map(([id, name]) => <LinkRow key={id} a={a} id={id} label={name} />)}</div></div>}
      <p class="fine">Attachment areas are shown in red (origin) and blue (insertion) on the bone.</p>
    </div>
  );
}

function Landmarks({ lms, bony }: { lms: Landmark[]; bony: boolean }) {
  const [open, setOpen] = useState(false);
  const all = [...lms].sort((x, y) => x.name.localeCompare(y.name));
  const sorted = open ? all : all.slice(0, 6);
  return (
    <div class="block">
      <div class="block-head">
        <h4>{bony ? 'Bony landmarks' : 'Landmarks'} <span class="count">{lms.length}</span></h4>
        <button class={'mini-toggle' + (st.landmarksOn.value ? ' on' : '')} onClick={() => (st.landmarksOn.value = !st.landmarksOn.value)}>
          <Icon name="pin" size={13} />{st.landmarksOn.value ? 'Pinned' : 'Off'}
        </button>
      </div>
      <div class="lm-list">
        {sorted.map((l) => (
          <button key={l.id} class={'lm' + (st.hoveredLandmark.value === l.id ? ' hover' : '')} onClick={() => st.select([l.host], l.id)}
            onMouseEnter={() => (st.hoveredLandmark.value = l.id)} onMouseLeave={() => (st.hoveredLandmark.value = null)}>
            <span class="lm-dot" />{l.name}{l.variant && <span class="sub">variant</span>}
          </button>
        ))}
      </div>
      {lms.length > 6 && <button class="link" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${lms.length}`}</button>}
    </div>
  );
}

function LandmarkView({ a, lm }: { a: Atlas; lm: Landmark }) {
  const host = a.byId.get(lm.host) as Structure;
  return (
    <>
      <Header kicker="Bony landmark" color="#f6d365" name={lm.name} latin={lm.latin} ta2={lm.ta2} onClose={() => st.clearSelection()}
        chips={<>{lm.side && <span class="chip-static">{sideLabel(lm.side)}</span>}{lm.variant && <span class="chip-static warn">Variant</span>}</>} />
      <div class="block">
        <h4>On</h4>
        <LinkRow a={a} id={host.id} />
      </div>
      <Description a={a} defKey={lm.def} />
    </>
  );
}

function GroupView({ a, g }: { a: Atlas; g: Group }) {
  const desc = a.descendants(g.id);
  const kids = (a.children.get(g.id) ?? []).filter((k) => { const n = a.byId.get(k); return !(isStructure(n) && n.kind !== 'structure'); });
  const sys = g.system ? SYSTEM_BY_KEY[g.system] : undefined;
  return (
    <>
      <Header kicker={`Group · ${desc.length} structures`} color={sys?.color ?? '#999'} name={g.name} latin={g.latin} ta2={g.ta2} onClose={() => st.clearSelection()} />
      <Crumbs a={a} id={g.id} />
      <div class="actions">
        <Action icon="focus" label="Focus" run={() => cmd.frame(desc)} />
        <Action icon="target" label="Isolate" run={() => { st.isolate(desc); cmd.frame(desc); }} />
        {desc.length > 0 && desc.every((d) => st.hidden.value.has(d))
          ? <Action icon="eye" label="Show all" run={() => st.unhide(desc)} />
          : <Action icon="eyeOff" label="Hide all" run={() => { st.hide(desc); st.notify(`Hid ${g.name}`, { label: 'Undo', run: st.undo }); }} />}
      </div>
      <div class="block">
        <h4>Contains</h4>
        <div class="link-list">{kids.slice(0, 60).map((k) => <LinkRow key={k} a={a} id={k} />)}</div>
        {kids.length > 60 && <p class="fine">+{kids.length - 60} more — use Browse to see all.</p>}
      </div>
      <Description a={a} defKey={g.def} />
    </>
  );
}

function MultiList({ a, ids }: { a: Atlas; ids: string[] }) {
  return (
    <div class="block">
      <h4>Selected <span class="count">{ids.length}</span></h4>
      <div class="link-list">{ids.slice(0, 40).map((id) => <LinkRow key={id} a={a} id={id} />)}</div>
    </div>
  );
}

function LinkRow({ a, id, label }: { a: Atlas; id: string; label?: string }) {
  const n = a.byId.get(id);
  if (!n) return null;
  const s = isStructure(n) ? n : null;
  const sys = SYSTEM_BY_KEY[(s?.system ?? (n as Group).system ?? 'skeletal') as keyof typeof SYSTEM_BY_KEY];
  return (
    <button class="link-row" onClick={() => (s ? cmd.reveal([id]) : cmd.reveal(a.descendants(id).slice(0, 600), id))}
      onMouseEnter={() => s && (st.hovered.value = { id, x: -1, y: -1 })} onMouseLeave={() => (st.hovered.value = null)}>
      <span class="swatch sm" style={{ background: sys?.color }} />
      <span class="lr-name">{label ?? n.name}</span>
      {s?.side && <span class="side-mini">{s.side}</span>}
      {!s && <span class="count">{a.descendants(id).length}</span>}
    </button>
  );
}

function Action({ icon, label, run, k }: { icon: string; label: string; run: () => void; k?: string }) {
  return (
    <button class="action" onClick={run} title={k ? `${label} (${k})` : label}>
      <Icon name={icon} size={16} />
      <span>{label}</span>
    </button>
  );
}

function Description({ a, defKey }: { a: Atlas; defKey?: string }) {
  const [def, setDef] = useState<Definition | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    setMore(false);
    setDef(null);
    if (!defKey) return;
    let live = true;
    a.definitions().then((d) => live && setDef(d[defKey] ?? null));
    return () => { live = false; };
  }, [defKey]);
  if (!defKey) return null;
  if (!def) return <div class="block desc"><div class="skeleton" /><div class="skeleton short" /></div>;
  const first = def.s[0];
  const lead = first?.p.slice(0, 2) ?? [];
  const rest = [...(first?.p.slice(2) ?? []).map((p) => ({ h: null as string | null, p: [p] })), ...def.s.slice(1)];
  return (
    <div class="block desc">
      <h4>Description</h4>
      {lead.map((p, i) => <p key={i}>{p}</p>)}
      {more && rest.map((sec, i) => (
        <div key={i}>
          {sec.h && <h5>{sec.h}</h5>}
          {sec.p.map((p, j) => <p key={j}>{p}</p>)}
        </div>
      ))}
      <div class="desc-foot">
        {rest.length > 0 && <button class="link" onClick={() => setMore(!more)}>{more ? 'Show less' : 'Read more'}</button>}
        {def.url && <a class="link src" href={def.url} target="_blank" rel="noreferrer">Wikipedia · CC BY-SA <Icon name="link" size={12} /></a>}
      </div>
    </div>
  );
}
