import { Study, type StudyFile } from './study';

export type Vec3 = [number, number, number];
export type Side = 'L' | 'R' | '';
export type SystemKey =
  | 'regions' | 'muscular' | 'skeletal' | 'joints' | 'cardiovascular'
  | 'nervous' | 'visceral' | 'lymphoid' | 'insertions';

export interface Structure {
  id: string;
  src: string;
  name: string;
  side: Side;
  system: SystemKey;
  kind: 'structure' | 'origin' | 'insertion';
  parent: string | null;
  regions: string[];
  mat: string[];
  bbox: [Vec3, Vec3];
  layer: string;
  variant?: boolean;
  latin?: string;
  ta2?: number;
  def?: string;
  superficial?: boolean;
  muscles?: string[];
  attach?: string[];
}

export interface Group {
  id: string;
  name: string;
  parent: string | null;
  system: SystemKey | null;
  latin?: string;
  ta2?: number;
  def?: string;
}

export interface Landmark {
  id: string;
  name: string;
  host: string;
  side: Side;
  p: Vec3;
  n: Vec3 | null;
  variant?: boolean;
  latin?: string;
  ta2?: number;
  def?: string;
}

export interface Definition {
  s: { h: string | null; p: string[] }[];
  url: string | null;
}

interface AtlasFile {
  structures: Structure[];
  groups: Group[];
  landmarks: Landmark[];
}

export type Node = Structure | Group;
export const isStructure = (n: Node | Landmark | undefined): n is Structure => !!n && 'layer' in n;
export const isGroup = (n: Node | Landmark | undefined): n is Group => !!n && !('layer' in n) && !('host' in n);
export const isLandmark = (n: Node | Landmark | undefined): n is Landmark => !!n && 'host' in n;

export class Atlas {
  structures: Structure[];
  groups: Group[];
  landmarks: Landmark[];
  byId = new Map<string, Node>();
  landmarkById = new Map<string, Landmark>();
  children = new Map<string, string[]>();
  landmarksByHost = new Map<string, Landmark[]>();
  byLayer = new Map<string, Structure[]>();
  bySystem = new Map<string, Structure[]>();
  /** structures sharing a display name (e.g. left + right femur) */
  byName = new Map<string, Structure[]>();
  groupByName = new Map<string, Group>();
  private descCache = new Map<string, string[]>();
  private defs: Record<string, Definition> | null = null;
  private defsPromise: Promise<Record<string, Definition>> | null = null;

  study: Study;

  constructor(f: AtlasFile, study: StudyFile) {
    this.study = new Study(study);
    this.structures = f.structures;
    this.groups = f.groups;
    this.landmarks = f.landmarks;
    for (const g of f.groups) { this.byId.set(g.id, g); this.groupByName.set(g.name, g); }
    for (const s of f.structures) {
      this.byId.set(s.id, s);
      push(this.byLayer, s.layer, s);
      push(this.bySystem, s.system, s);
      if (s.kind === 'structure') push(this.byName, s.name, s);
    }
    for (const n of [...f.groups, ...f.structures]) if (n.parent) push(this.children, n.parent, n.id);
    for (const l of f.landmarks) {
      this.landmarkById.set(l.id, l);
      push(this.landmarksByHost, l.host, l);
    }
  }

  get(id: string): Node | Landmark | undefined {
    return this.byId.get(id) ?? this.landmarkById.get(id);
  }

  /** All structure ids under a group (or the structure itself plus structure children). */
  descendants(id: string): string[] {
    const c = this.descCache.get(id);
    if (c) return c;
    const out: string[] = [];
    const walk = (x: string) => {
      const n = this.byId.get(x);
      if (isStructure(n) && n.kind === 'structure') out.push(x);
      for (const ch of this.children.get(x) ?? []) walk(ch);
    };
    walk(id);
    this.descCache.set(id, out);
    return out;
  }

  ancestors(id: string): Node[] {
    const out: Node[] = [];
    let n = this.get(id);
    let pid = isLandmark(n) ? n.host : (n as Node | undefined)?.parent ?? null;
    const seen = new Set<string>();
    while (pid && !seen.has(pid)) {
      seen.add(pid);
      const p = this.byId.get(pid);
      if (!p) break;
      out.unshift(p);
      pid = p.parent;
    }
    return out;
  }

  async definitions(): Promise<Record<string, Definition>> {
    if (this.defs) return this.defs;
    this.defsPromise ??= fetch('./data/definitions.json').then((r) => r.json()).then((d) => (this.defs = d));
    return this.defsPromise;
  }
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

export async function loadAtlas(): Promise<Atlas> {
  const get = async <T,>(url: string) => (await (await fetch(url)).json()) as T;
  const [f, study] = await Promise.all([get<AtlasFile>('./data/atlas.json'), get<StudyFile>('./data/study.json')]);
  return new Atlas(f, study);
}

export const sideLabel = (s: Side) => (s === 'L' ? 'Left' : s === 'R' ? 'Right' : '');
