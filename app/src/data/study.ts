import type { Atlas, Side } from './atlas';

export interface NerveRef { name: string; roots?: string; link?: string }
export interface MuscleFacts { of: string[]; origin: string; insertion: string; action: string; nerve: NerveRef[]; clinical?: string }
export interface NerveFacts { of: string[]; branchOf?: string; roots: string; motor?: string; sensory?: string; injury?: string }
export interface AbsentTerm {
  name: string; terms: string[]; see: string[];
  /** the geometry is present, but as part of the `see` structure */
  merged?: boolean;
}

export interface StudyFile {
  muscles: MuscleFacts[];
  nerves: NerveFacts[];
  /** true synonyms, shown to the student */
  aliases: Record<string, string[]>;
  /** search-only terms: conditions, pulses, lay words that are not synonyms */
  related: Record<string, string[]>;
  /** structures students look for that the model does not contain */
  absent: AbsentTerm[];
}

/** Exam facts keyed by display name (they apply to both sides). */
export class Study {
  muscle = new Map<string, MuscleFacts>();
  nerve = new Map<string, NerveFacts>();
  aliases: Record<string, string[]>;
  related: Record<string, string[]>;
  absent: AbsentTerm[];
  private branches = new Map<string, string[]>();

  constructor(f: StudyFile) {
    this.aliases = f.aliases;
    this.related = f.related;
    this.absent = f.absent;
    for (const m of f.muscles) for (const n of m.of) this.muscle.set(n, m);
    for (const e of f.nerves) for (const n of e.of) {
      this.nerve.set(n, e);
      if (e.branchOf) this.branches.set(e.branchOf, [...(this.branches.get(e.branchOf) ?? []), n]);
    }
  }

  /** The nerve and everything that branches from it. */
  nerveTree(name: string): Set<string> {
    const out = new Set<string>();
    const walk = (n: string) => {
      if (out.has(n)) return;
      out.add(n);
      this.branches.get(n)?.forEach(walk);
    };
    walk(name);
    return out;
  }

  /** Is one nerve the other, or a branch of it? (Either would be a defensible quiz answer.) */
  sameNerve(a: NerveRef, b: NerveRef): boolean {
    if (a.name === b.name) return true;
    // a link to a whole plexus only means the branch itself is not modelled, not that the two are related
    const vague = /plexus|rami|^Cervical nerves$/;
    if (!a.link || !b.link || vague.test(a.link) || vague.test(b.link)) return false;
    return this.nerveTree(a.link).has(b.link) || this.nerveTree(b.link).has(a.link);
  }

  /** Names of the muscles a nerve supplies, directly or through its branches; whole muscles replace their heads. */
  suppliedBy(name: string, atlas: Atlas): string[] {
    const tree = this.nerveTree(name);
    const names = [...this.muscle].filter(([, m]) => m.nerve.some((n) => n.link && tree.has(n.link))).map(([n]) => n);
    const set = new Set(names);
    return names
      .filter((n) => {
        const node = atlas.byName.get(n)?.[0] ?? atlas.groupByName.get(n);
        const parent = node?.parent ? atlas.byId.get(node.parent) : undefined;
        return !(parent && set.has(parent.name));
      })
      .sort((a, b) => a.localeCompare(b));
  }
}

/** Resolve a display name to structure ids, on one side when a side is given and the structure is paired. */
export function idsNamed(atlas: Atlas, name: string, side: Side = ''): { ids: string[]; node: string } | null {
  const list = atlas.byName.get(name);
  const group = list ? undefined : atlas.groupByName.get(name);
  const ids = list ? list.map((s) => s.id) : group ? atlas.descendants(group.id) : [];
  if (!ids.length) return null;
  const sideOf = (id: string) => (atlas.byId.get(id) as { side?: Side }).side;
  const own = side ? ids.filter((id) => !sideOf(id) || sideOf(id) === side) : ids;
  const use = own.length ? own : ids;
  return { ids: use, node: group ? group.id : use[0] };
}
