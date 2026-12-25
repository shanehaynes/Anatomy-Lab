import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as st from '../store';
import { cmd } from '../controller';
import { SYSTEM_BY_KEY, LAYER_LABEL } from '../data/layers';
import type { Atlas } from '../data/atlas';
import { createSearch, fold, type SearchEntry } from '../data/search';
import { idsNamed } from '../data/study';
import { Icon } from './icons';

interface Item extends SearchEntry {
  key: string;
  meta: string;
  color: string;
  ids: string[];
  node?: string;
  sides: string;
}

function buildIndex(a: Atlas): Item[] {
  const out: Item[] = [];
  const { aliases, related, muscle, nerve } = a.study;
  const terms = (name: string) => ({ aliases: aliases[name], related: related[name], study: muscle.has(name) || nerve.has(name) });
  for (const [name, list] of a.byName) {
    const s = list[0];
    const sys = SYSTEM_BY_KEY[s.system];
    out.push({
      key: 's:' + name, type: 'structure', name, ...terms(name), latin: s.latin, meta: LAYER_LABEL[s.layer] ?? sys.label, color: sys.color,
      ids: list.map((x) => x.id), sides: list.map((x) => x.side).filter(Boolean).sort().join(''),
    });
  }
  for (const g of a.groups) {
    const d = a.descendants(g.id);
    if (d.length < 2 || g.id.startsWith('r_')) continue;
    if (a.byName.has(g.name)) continue; // same-named structure already listed
    const sys = g.system ? SYSTEM_BY_KEY[g.system] : undefined;
    out.push({ key: 'g:' + g.id, type: 'group', name: g.name, ...terms(g.name), latin: g.latin, meta: `Group · ${d.length}`, color: sys?.color ?? '#888', ids: d, node: g.id, sides: '' });
  }
  const lmSeen = new Map<string, Item>();
  for (const l of a.landmarks) {
    const host = a.byId.get(l.host)!;
    const k = l.name + '|' + host.name;
    const ex = lmSeen.get(k);
    if (ex) { ex.ids.push(l.host); ex.sides += l.side; continue; }
    const it: Item = { key: 'l:' + l.id, type: 'landmark', name: l.name, ...terms(l.name), latin: l.latin, meta: `Landmark · ${host.name}`, color: '#f6d365', ids: [l.host], node: l.id, sides: l.side };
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
  const listRef = useRef<HTMLUListElement>(null);
  const index = useMemo(() => (a ? buildIndex(a) : []), [a]);
  const search = useMemo(() => createSearch(index), [index]);
  useEffect(() => { if (open) inputRef.current?.focus(); else { setQ(''); setI(0); } }, [open]);
  // things students look for that this model does not have: say so instead of offering a look-alike
  const absent = useMemo(() => {
    const f = fold(q);
    if (!a || f.length < 2) return [];
    return a.study.absent.filter((x) => [x.name, ...x.terms].some((t) => { const n = fold(t); return n === f || (f.length > 3 && n.startsWith(f)); })).slice(0, 2);
  }, [q, a]);
  const hits = useMemo(() => search(q).filter((h) => !(h.guess && absent.length)), [q, search, absent]);
  const results = hits.map((h) => h.item);
  useEffect(() => { (listRef.current?.children[i] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' }); }, [i, q]);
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
      <div class="palette" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Search">
        <div class="palette-input">
          <Icon name="search" size={18} />
          <input autoFocus ref={inputRef} aria-label="Search structures" role="combobox" aria-expanded={results.length > 0} aria-controls="search-results" aria-activedescendant={results.length ? `search-result-${i}` : undefined}
            placeholder="Search names, abbreviations, landmarks, Latin…" value={q}
            onInput={(e) => { setQ((e.target as HTMLInputElement).value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(Math.max(0, Math.min(i + 1, results.length - 1))); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI(Math.max(i - 1, 0)); }
              if (e.key === 'Enter' && results[i]) choose(results[i]);
              if (e.key === 'Escape') { e.stopPropagation(); st.searchOpen.value = false; }
            }} />
          <span class="kbd">esc</span>
        </div>
        {results.length > 0 && (
          <ul ref={listRef} id="search-results" class="results" role="listbox">
            {results.map((r, k) => (
              <li key={r.key} class={k === i ? 'on' : ''} id={`search-result-${k}`}
                // not mouseenter: scrolling the list under a resting pointer would steal the selection
                onMouseMove={(e) => { if (k !== i && (e.movementX || e.movementY)) setI(k); }} onClick={() => choose(r)} role="option" aria-selected={k === i}>
                <span class={'res-ico ' + r.type}>{r.type === 'landmark' ? <Icon name="pin" size={14} /> : r.type === 'group' ? <Icon name="tree" size={14} /> : <span class="swatch" style={{ background: r.color }} />}</span>
                <span class="res-main">
                  <span class="res-name">{r.name}</span>
                  <span class="res-meta">{hits[k].via ? <b>{hits[k].via}</b> : r.latin ? <i>{r.latin}</i> : null}{hits[k].via || r.latin ? ' · ' : ''}{r.meta}</span>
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
        {absent.map((x) => (
          <div key={x.name} class="absent">
            <b>{x.name}</b> {x.merged ? 'is not labelled separately here. It is drawn as part of:' : 'is not in this 3D model.'}
            {x.see.length > 0 && <>{x.merged ? '' : ' Related: '}{x.see.map((n) => (
              <button key={n} class="link" onClick={() => { const t = idsNamed(a, n); st.searchOpen.value = false; if (t) cmd.reveal(t.ids, t.node); }}>{n}</button>
            ))}</>}
          </div>
        ))}
        {q.trim() && !results.length && !absent.length && <div class="empty">No matches for “{q}”.</div>}
        {!q.trim() && <div class="palette-hint">Try “ACL”, “LAD”, “CN VII”, “hamstrings”, a landmark like “greater trochanter”, or a Latin term.</div>}
      </div>
    </div>
  );
}
