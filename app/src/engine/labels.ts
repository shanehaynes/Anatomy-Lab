import * as THREE from 'three';
import type { Viewer } from './viewer';
import type { Atlas, Landmark } from '../data/atlas';
import { sideLabel } from '../data/atlas';

export interface LabelItem {
  key: string;
  id: string; // structure id or landmark id
  kind: 'structure' | 'landmark';
  text: string;
  sub?: string;
  anchor: THREE.Vector3;
  owner?: string; // structure id the anchor lies on
  visible?: boolean;
  priority?: number;
  /** re-anchor to the most visible point of the structure whenever the view settles */
  dynamic?: boolean;
}

export interface LabelHandlers {
  onClick(item: LabelItem): void;
  onHover(item: LabelItem | null): void;
  insets(): { left: number; right: number; top: number; bottom: number };
}

const ROW = 24;

/**
 * Atlas-plate style annotation: anchor dots on the surface, leader lines,
 * labels stacked in left/right columns so they never overlap the anatomy or each other.
 */
export class LabelLayer {
  el: HTMLDivElement;
  svg: SVGSVGElement;
  private viewer: Viewer;
  private atlas: Atlas;
  private h: LabelHandlers;
  private columnItems: LabelItem[] = [];
  private pins: LabelItem[] = [];
  private callouts: LabelItem[] = [];
  private nodes = new Map<string, HTMLDivElement>();
  private moving = false;
  autoOn = false;
  hoverKey: string | null = null;

  constructor(parent: HTMLElement, viewer: Viewer, atlas: Atlas, h: LabelHandlers) {
    this.viewer = viewer;
    this.atlas = atlas;
    this.h = h;
    this.el = document.createElement('div');
    this.el.className = 'label-layer';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.classList.add('label-lines');
    this.el.appendChild(this.svg);
    parent.appendChild(this.el);
    viewer.onRender(() => this.draw());
    viewer.onMoving((m) => {
      this.moving = m;
      this.el.classList.toggle('moving', m);
      if (!m) this.refresh();
    });
  }

  /** Recompute which labels to show (call after visibility / selection / camera rest). */
  private marker: { p: THREE.Vector3; owner: string } | null = null;
  /** A bare ring on one point: the quiz pointing at a landmark without naming it. */
  setMarker(m: { p: THREE.Vector3; owner: string } | null) {
    this.marker = m;
    this.refresh();
  }

  private pending = 0;
  refresh() {
    cancelAnimationFrame(this.pending);
    this.pending = requestAnimationFrame(() => {
      this.compute();
      this.draw();
    });
  }

  setCallouts(items: LabelItem[]) {
    this.callouts = items;
    this.refresh();
  }

  setPins(lms: Landmark[]) {
    this.pins = lms.map((l) => ({
      key: 'lm:' + l.id, id: l.id, kind: 'landmark', text: l.name, anchor: new THREE.Vector3(...l.p), owner: l.host,
      sub: l.variant ? 'variant' : undefined,
      // explicit pins outrank automatic labels; canonical (non-variant, TA-listed) landmarks first
      priority: 1e9 + (l.variant ? 0 : 2) + (l.ta2 ? 1 : 0),
    }));
    this.refresh();
  }

  private compute() {
    const v = this.viewer;
    const W = v.container.clientWidth, H = v.container.clientHeight;
    const ins = this.h.insets();
    // --- explode offset for pins
    for (const p of this.pins) {
      const e = p.owner ? v.entries.get(p.owner) : undefined;
      p.visible = !!e && e.state !== 'hidden' && v.isPointVisible(p.anchor.clone().add(e.root.position.clone().sub(e.basePos)), p.owner, 0.0035);
    }
    let vis: Map<string, { area: number; x: number; y: number }> | undefined;
    const scan = () => (vis ??= v.visibilityScan());
    for (const c of this.callouts) {
      const e = c.owner ? v.entries.get(c.owner) : undefined;
      c.visible = !!e && e.state !== 'hidden';
      if (c.visible && c.dynamic && e) {
        const r = scan().get(c.id);
        const a = r && v.pointAt(r.x, r.y, c.id);
        if (a) c.anchor = a.sub(e.root.position).add(e.basePos);
      }
    }
    // --- auto labels: most prominent visible structures in view
    const items: LabelItem[] = [];
    if (this.autoOn) {
      const vis = scan();
      const cands: { id: string; area: number; x: number; y: number }[] = [];
      const free = Math.max(1, (W - ins.left - ins.right) * (H - ins.top - ins.bottom));
      const minArea = Math.max(260, free * 0.0012);
      for (const [id, r] of vis) {
        const e = v.entries.get(id);
        if (!e || e.state !== 'normal' || e.s.kind !== 'structure') continue;
        if (r.x < ins.left + 30 || r.x > W - ins.right - 30 || r.y < ins.top + 8 || r.y > H - ins.bottom - 8) continue;
        if (r.area < minArea) continue;
        cands.push({ id, ...r });
      }
      cands.sort((a, b) => b.area - a.area);
      const maxItems = Math.max(6, Math.floor((H - ins.top - ins.bottom) / ROW) * 2 - 4);
      const seenName = new Set<string>();
      for (const c of cands) {
        if (items.length >= maxItems) break;
        const s = this.atlas.byId.get(c.id) as any;
        // label one side of a bilateral pair; the larger visible one wins
        if (seenName.has(s.name)) continue;
        const a = v.pointAt(c.x, c.y, c.id);
        if (!a) continue;
        const e = v.entries.get(c.id)!;
        a.sub(e.root.position).add(e.basePos); // store un-exploded; draw() re-applies the offset
        seenName.add(s.name);
        items.push({ key: 's:' + c.id, id: c.id, kind: 'structure', text: s.name, anchor: a, owner: c.id, priority: c.area });
      }
    }
    for (const p of this.pins) if (p.visible) items.push(p);
    this.columnItems = items;
  }

  private draw() {
    const v = this.viewer;
    const W = v.container.clientWidth, H = v.container.clientHeight;
    const ins = this.h.insets();
    const used = new Set<string>();
    let lines = '';
    let dots = '';

    // ---------- columns
    const proj = this.columnItems.map((it) => {
      const e = it.owner ? v.entries.get(it.owner) : undefined;
      const p = e ? it.anchor.clone().add(e.root.position.clone().sub(e.basePos)) : it.anchor;
      return { it, s: v.project(p) };
    }).filter((x) => !x.s.behind);
    if (proj.length) {
      const top = ins.top + 10, bottom = H - ins.bottom - 10;
      const cap = Math.max(1, Math.floor((bottom - top) / ROW));
      const xs = proj.map((p) => p.s.x);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const mid = (minX + maxX) / 2;
      const GAP = 36;
      const leftX = minX - GAP, rightX = maxX + GAP;
      const room = { l: leftX - (ins.left + 12), r: W - ins.right - 12 - rightX };
      const cols: Record<'l' | 'r', typeof proj> = { l: [], r: [] };
      // highest priority first; a label that fits on neither side (or exceeds the column) stays a hover pin
      for (const c of [...proj].sort((a, b) => (b.it.priority ?? 0) - (a.it.priority ?? 0))) {
        const w = this.node(c.it).offsetWidth;
        const pref: 'l' | 'r' = c.s.x < mid ? 'l' : 'r';
        const alt: 'l' | 'r' = pref === 'l' ? 'r' : 'l';
        const fits = (k: 'l' | 'r') => room[k] >= w && cols[k].length < cap;
        const side = fits(pref) ? pref : fits(alt) ? alt : null;
        if (side) cols[side].push(c);
      }
      const place = (col: typeof proj) => {
        col.sort((a, b) => a.s.y - b.s.y);
        const ys = col.map((c) => c.s.y);
        for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + ROW : top);
        for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i < ys.length - 1 ? ys[i + 1] - ROW : bottom);
        for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + ROW : top);
        return ys;
      };
      const ly = place(cols.l), ry = place(cols.r);
      const emit = (c: (typeof proj)[0], y: number, side: 'l' | 'r') => {
        const it = c.it;
        used.add(it.key);
        const node = this.node(it);
        node.className = `lbl col ${side} ${it.kind}${this.hoverKey === it.key ? ' hover' : ''}${this.moving ? ' dim' : ''}`;
        const x = side === 'l' ? leftX : rightX;
        node.style.transform = side === 'l' ? `translate(${x}px, ${y}px) translate(-100%, -50%)` : `translate(${x}px, ${y}px) translate(0, -50%)`;
        const lx = side === 'l' ? x + 6 : x - 6;
        const bend = side === 'l' ? lx + 14 : lx - 14;
        lines += `<path d="M${lx},${y} L${bend},${y} L${c.s.x},${c.s.y}" class="${it.kind}${this.hoverKey === it.key ? ' hover' : ''}"/>`;
        dots += `<circle cx="${c.s.x}" cy="${c.s.y}" r="${it.kind === 'landmark' ? 3.2 : 2.6}" class="${it.kind}${this.hoverKey === it.key ? ' hover' : ''}"/>`;
      };
      cols.l.forEach((c, i) => emit(c, ly[i], 'l'));
      cols.r.forEach((c, i) => emit(c, ry[i], 'r'));
    }
    // landmarks without room for a label become pins that reveal their name on hover
    for (const p of this.pins) {
      if (!p.visible || used.has(p.key)) continue;
      const e = p.owner ? v.entries.get(p.owner) : undefined;
      const s = v.project(e ? p.anchor.clone().add(e.root.position.clone().sub(e.basePos)) : p.anchor);
      if (s.behind) continue;
      const k = 'pin:' + p.key;
      used.add(k);
      let n = this.nodes.get(k);
      if (!n) {
        n = document.createElement('div');
        n.innerHTML = `<span class="pd"></span><span class="t">${escapeHtml(p.text)}</span>`;
        n.addEventListener('click', (ev) => { ev.stopPropagation(); this.h.onClick(p); });
        n.addEventListener('pointerenter', () => this.h.onHover(p));
        n.addEventListener('pointerleave', () => this.h.onHover(null));
        this.el.appendChild(n);
        this.nodes.set(k, n);
      }
      n.className = 'lbl pin landmark';
      n.style.transform = `translate(${s.x}px, ${s.y}px) translate(-6px, -50%)`;
    }

    // ---------- callouts (selection): labels pushed outward from the group centre, stacked without overlap
    const cs: { c: LabelItem; s: { x: number; y: number }; node: HTMLDivElement; w: number }[] = [];
    for (const c of this.callouts) {
      if (!c.visible) continue;
      const e = c.owner ? v.entries.get(c.owner) : undefined;
      const p = e ? c.anchor.clone().add(e.root.position.clone().sub(e.basePos)) : c.anchor;
      const sp = v.project(p);
      if (sp.behind) continue;
      used.add(c.key);
      const node = this.node(c);
      node.className = 'lbl callout';
      cs.push({ c, s: sp, node, w: node.offsetWidth });
    }
    if (cs.length) {
      const minL = ins.left + 12, maxR = W - ins.right - 12;
      const top = ins.top + 16, bottom = H - ins.bottom - 16;
      const gx = cs.reduce((a, x) => a + x.s.x, 0) / cs.length;
      const sides: Record<'l' | 'r', typeof cs> = { l: [], r: [] };
      for (const x of cs) {
        let side: 'l' | 'r' = cs.length === 1 ? 'r' : x.s.x < gx ? 'l' : 'r';
        // a lone label may flip if it fits better; paired labels keep pointing outward (clamped) so leaders never cross
        if (cs.length === 1 && x.s.x + 40 + x.w > maxR && x.s.x - 40 - x.w >= minL) side = 'l';
        sides[side].push(x);
      }
      const H2 = 30;
      const boxes: { x0: number; x1: number; y: number }[] = [];
      for (const side of ['l', 'r'] as const) {
        const col = sides[side].sort((a, b) => a.s.y - b.s.y);
        const ys = col.map((x) => x.s.y - 34);
        for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + H2 : top);
        for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i < ys.length - 1 ? ys[i + 1] - H2 : bottom);
        col.forEach((x, i) => {
          const tx = side === 'r' ? Math.min(maxR - x.w, x.s.x + 40) : Math.max(minL + x.w, x.s.x - 40);
          const x0 = side === 'r' ? tx : tx - x.w, x1 = x0 + x.w;
          // in a narrow view the two columns can meet in the middle: take the nearest row clear of other labels and of the anchors
          const blocked = (y: number) =>
            boxes.some((b) => x0 < b.x1 && x1 > b.x0 && Math.abs(b.y - y) < H2) ||
            cs.some((o) => o.s.x > x0 - 6 && o.s.x < x1 + 6 && Math.abs(o.s.y - y) < H2 / 2 + 6);
          let y = ys[i];
          for (let d = 0; d < H; d += 6) {
            const free = [ys[i] - d, ys[i] + d].find((v) => v >= top && v <= bottom && !blocked(v));
            if (free !== undefined) { y = free; break; }
          }
          boxes.push({ x0, x1, y });
          x.node.style.transform = side === 'r' ? `translate(${tx}px, ${y}px) translate(0, -50%)` : `translate(${tx}px, ${y}px) translate(-100%, -50%)`;
          const ex = side === 'r' ? tx - 2 : tx + 2;
          const kx = side === 'r' ? ex - 10 : ex + 10;
          // a label held over its own anchor by the panels is joined from its near edge instead of its side
          const over = side === 'r' ? x.s.x > kx : x.s.x < kx;
          lines += over
            ? `<path d="M${x.s.x},${x.s.y} L${Math.min(x1 - 8, Math.max(x0 + 8, x.s.x))},${y + Math.sign(x.s.y - y) * 13}" class="callout"/>`
            : `<path d="M${x.s.x},${x.s.y} L${kx},${y} L${ex},${y}" class="callout"/>`;
          dots += `<circle cx="${x.s.x}" cy="${x.s.y}" r="3.6" class="callout"/>`;
        });
      }
    }

    if (this.marker) {
      const e = v.entries.get(this.marker.owner);
      const s = v.project(e ? this.marker.p.clone().add(e.root.position).sub(e.basePos) : this.marker.p);
      if (!s.behind) dots += `<circle cx="${s.x}" cy="${s.y}" r="11" class="quiz-ring"/><circle cx="${s.x}" cy="${s.y}" r="3.6" class="landmark"/>`;
    }

    for (const [k, n] of this.nodes) if (!used.has(k)) { n.remove(); this.nodes.delete(k); }
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.svg.innerHTML = lines + dots;
  }

  private node(it: LabelItem): HTMLDivElement {
    let n = this.nodes.get(it.key);
    if (!n) {
      n = document.createElement('div');
      n.className = `lbl ${it.key.startsWith('c:') ? 'callout' : 'col'} ${it.kind}`; // measurable before first layout
      const s = this.atlas.byId.get(it.id) as any;
      const side = it.kind === 'structure' && s?.side ? `<span class="side">${sideLabel(s.side)[0]}</span>` : '';
      n.innerHTML = `<span class="t">${escapeHtml(it.text)}</span>${side}${it.sub ? `<span class="sub">${it.sub}</span>` : ''}`;
      n.addEventListener('click', (ev) => { ev.stopPropagation(); this.h.onClick(it); });
      n.addEventListener('pointerenter', () => { this.hoverKey = it.key; this.h.onHover(it); this.draw(); });
      n.addEventListener('pointerleave', () => { this.hoverKey = null; this.h.onHover(null); this.draw(); });
      this.el.appendChild(n);
      this.nodes.set(it.key, n);
    }
    return n;
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
