import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import Fuse from 'fuse.js';
import * as st from '../store';
import { cmd } from '../controller';
import { SYSTEM_BY_KEY, LAYER_LABEL } from '../data/layers';
import type { Atlas } from '../data/atlas';
import { Icon } from './icons';

interface Item {
  key: string;
  type: 'structure' | 'group' | 'landmark';
  name: string;
  latin?: string;
  meta: string;
  color: string;
  ids: string[];
  node?: string;
  sides: string;
}

function buildIndex(a: Atlas): Item[] {
  const out: Item[] = [];
  for (const [name, list] of a.byName) {
    const s = list[0];
    const sys = SYSTEM_BY_KEY[s.system];
    out.push({
      key: 's:' + name, type: 'structure', name, latin: s.latin, meta: LAYER_LABEL[s.layer] ?? sys.label, color: sys.color,
      ids: list.map((x) => x.id), sides: list.map((x) => x.side).filter(Boolean).sort().join(''),
    });
  }
  for (const g of a.groups) {
    const d = a.descendants(g.id);
    if (d.length < 2 || g.id.startsWith('r_')) continue;
    if (a.byName.has(g.name)) continue; // same-named structure already listed
    const sys = g.system ? SYSTEM_BY_KEY[g.system] : undefined;
    out.push({ key: 'g:' + g.id, type: 'group', name: g.name, latin: g.latin, meta: `Group · ${d.length}`, color: sys?.color ?? '#888', ids: d, node: g.id, sides: '' });
  }
  const lmSeen = new Map<string, Item>();
  for (const l of a.landmarks) {
    const host = a.byId.get(l.host)!;
    const k = l.name + '|' + host.name;
    const ex = lmSeen.get(k);
    if (ex) { ex.ids.push(l.host); ex.sides += l.side; continue; }
    const it: Item = { key: 'l:' + l.id, type: 'landmark', name: l.name, latin: l.latin, meta: `Landmark · ${host.name}`, color: '#f6d365', ids: [l.host], node: l.id, sides: l.side };
    lmSeen.set(k, it);
    out.push(it);
  }
  return out;
}

export function SearchPalette() {
  const a = st.atlas.value;
  const open = st.searchOpen.value;
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const index = useMemo(() => (a ? buildIndex(a) : []), [a]);
  const fuse = useMemo(() => new Fuse(index, { keys: [{ name: 'name', weight: 3 }, { name: 'latin', weight: 1 }], threshold: 0.34, ignoreLocation: true, minMatchCharLength: 2 }), [index]);
  useEffect(() => { if (open) inputRef.current?.focus(); else { setQ(''); setI(0); } }, [open]);
  const results = useMemo(() => {
    const qq = q.trim();
    if (!qq) return [];
    const ql = qq.toLowerCase();
    const res = fuse.search(qq, { limit: 40 }).map((r) => r.item);
    // exact & prefix matches first, then structures before groups before landmarks
    const rank = (x: Item) => (x.name.toLowerCase() === ql ? 0 : x.name.toLowerCase().startsWith(ql) ? 1 : 2) * 3 + (x.type === 'structure' ? 0 : x.type === 'group' ? 1 : 2);
    return res.map((x, k) => ({ x, k })).sort((p, r) => rank(p.x) - rank(r.x) || p.k - r.k).map((p) => p.x).slice(0, 12);
  }, [q, fuse]);
  if (!open || !a) return null;
  const choose = (it: Item, side?: string) => {
    st.searchOpen.value = false;
    let ids = it.ids;
    if (side && it.type === 'structure') ids = ids.filter((id) => (a.byId.get(id) as any).side === side);
    if (it.type === 'landmark') {
      const lm = a.landmarkById.get(it.node!)!;
      cmd.reveal(ids, lm.id);
      return;
    }
    cmd.reveal(ids, it.node ?? ids[0]);
  };
  return (
    <div class="overlay" onClick={() => (st.searchOpen.value = false)}>
      <div class="palette" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Search">
        <div class="palette-input">
          <Icon name="search" size={18} />
          <input autoFocus ref={inputRef} placeholder="Search structures, groups, landmarks, Latin…" value={q}
            onInput={(e) => { setQ((e.target as HTMLInputElement).value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.min(i + 1, results.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(i - 1, 0)); }
              if (e.key === 'Enter' && results[i]) choose(results[i]);
              if (e.key === 'Escape') { e.stopPropagation(); st.searchOpen.value = false; }
            }} />
          <span class="kbd">esc</span>
        </div>
        {results.length > 0 && (
          <ul class="results" role="listbox">
            {results.map((r, k) => (
              <li key={r.key} class={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => choose(r)} role="option" aria-selected={k === i}>
                <span class={'res-ico ' + r.type}>{r.type === 'landmark' ? <Icon name="pin" size={14} /> : r.type === 'group' ? <Icon name="tree" size={14} /> : <span class="swatch" style={{ background: r.color }} />}</span>
                <span class="res-main">
                  <span class="res-name">{r.name}</span>
                  <span class="res-meta">{r.latin ? <i>{r.latin}</i> : null}{r.latin ? ' · ' : ''}{r.meta}</span>
                </span>
                {r.type === 'structure' && r.sides.length === 2 && (
                  <span class="res-sides" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => choose(r, 'R')} title="Right only">R</button>
                    <button onClick={() => choose(r, 'L')} title="Left only">L</button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {q.trim() && !results.length && <div class="empty">No matches for “{q}”.</div>}
        {!q.trim() && <div class="palette-hint">Try “brachial plexus”, “femur”, “gyrus”, “arteria”, or a bony landmark like “greater trochanter”.</div>}
      </div>
    </div>
  );
}
