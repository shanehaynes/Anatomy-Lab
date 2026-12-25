import Fuse from 'fuse.js';

export interface SearchEntry {
  name: string;
  latin?: string;
  type: 'structure' | 'group' | 'landmark';
  aliases?: string[];
  related?: string[];
  /** has study facts or curated synonyms: a likelier target than a bursa or skin region of the same name */
  study?: boolean;
}
export interface Hit<T> { item: T; via?: string; guess?: boolean }

/** Fold British/American spelling, fibular/peroneal, accents and punctuation so either form matches. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]s\b/g, '').replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/oe/g, 'e').replace(/ae/g, 'e')
    .replace(/peroneus/g, 'fibularis').replace(/peroneal/g, 'fibular')
    .replace(/fibre/g, 'fiber')
    .trim();
}
/** "Supraspinatus muscle" should count as an exact match for "supraspinatus". */
const bare = (s: string) => s.replace(/ (muscles?|bone|nerve|gland|joint)\b.*$/, '');

interface Term { text: string; words: string[] }
const term = (s: string): Term => { const text = fold(s); return { text, words: text.split(' ') }; };

/** 0 = exact … Infinity = no match. Every query word must start a word of the term. */
function rank(q: Term, t: Term): number {
  if (t.text === q.text) return 0;
  if (bare(t.text) === q.text) return 1;
  if (!q.words.every((w) => t.words.some((x) => x.startsWith(w)))) return Infinity;
  const whole = q.words.every((w) => t.words.includes(w));
  const starts = t.text.startsWith(q.text);
  return starts ? (whole ? 2 : 3) : whole ? 4 : 5;
}

export function createSearch<T extends SearchEntry>(items: T[]) {
  const rows = items.map((item) => {
    // "Fourth lumbar vertebra (L4)" answers to "L4"
    const level = item.name.match(/\(([CTLS]\d{1,2})\b/)?.[1];
    return {
      item, name: term(item.name), latin: item.latin ? term(item.latin) : null,
      alt: [...(level ? [level] : []), ...(item.aliases ?? []), ...(item.related ?? [])].map((raw) => ({ raw, t: term(raw), level: raw === level, related: !!item.related?.includes(raw) })),
    };
  });
  const fuse = new Fuse(items, { keys: ['name', 'latin', 'aliases'], threshold: 0.28, ignoreLocation: true, minMatchCharLength: 3 });
  const typeRank = { structure: 0, group: 0.1, landmark: 0.3 };

  return (query: string, limit = 12): Hit<T>[] => {
    const q = term(query);
    if (!q.text) return [];
    const hits: { item: T; via?: string; score: number }[] = [];
    for (const r of rows) {
      let score = rank(q, r.name), via: string | undefined;
      for (const a of r.alt) {
        // "wrist" is a poor match for "Wrist drop": part of a condition's name ranks below any structure's own name
        const m = rank(q, a.t), s = m + (a.related && m > 1 ? 5 : 0.5);
        if (s < score) { score = s; via = a.level ? undefined : a.raw; }
      }
      if (r.latin) {
        const s = rank(q, r.latin) + 1.5;
        if (s < score) { score = s; via = undefined; }
      }
      if (score === Infinity) continue;
      hits.push({ item: r.item, via, score: score + typeRank[r.item.type] - (r.item.study || r.item.aliases ? 0.4 : 0) });
    }
    if (hits.length) {
      return hits.sort((a, b) => a.score - b.score || a.item.name.length - b.item.name.length).slice(0, limit).map(({ item, via }) => ({ item, via }));
    }
    // nothing matched word for word: allow for a typo, but not for three- or four-letter abbreviations
    return q.text.length < 5 ? [] : fuse.search(query.trim(), { limit }).map((r) => ({ item: r.item, guess: true }));
  };
}
