import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSearch, type SearchEntry } from '../src/data/search.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf8'));
const atlas = read('atlas.json'), study = read('study.json');
const facts = new Set<string>([...study.muscles, ...study.nerves].flatMap((m: { of: string[] }) => m.of));
const seen = new Set<string>();
const items: SearchEntry[] = [];
const add = (type: SearchEntry['type'], n: { name: string; latin?: string }) => {
  if (seen.has(n.name)) return;
  seen.add(n.name);
  items.push({ type, name: n.name, latin: n.latin, aliases: study.aliases[n.name], related: study.related[n.name], study: facts.has(n.name) });
};
for (const s of atlas.structures) if (s.kind === 'structure') add('structure', s);
for (const g of atlas.groups) add('group', g);
for (const l of atlas.landmarks) add('landmark', l);
const search = createSearch(items);

const FIRST: Record<string, string> = {
  ACL: 'Anterior cruciate ligament', LAD: 'Anterior interventricular artery', SCM: 'Sternocleidomastoid muscle',
  achilles: 'Calcaneal tendon', esophagus: 'Oesophagus', 'common peroneal nerve': 'Common fibular nerve',
  'peroneus longus': 'Fibularis longus muscle', adrenal: 'Suprarenal gland', kneecap: 'Patella', eustachian: 'Auditory tube',
  'circle of willis': 'Cerebral arterial circle', 'CN X': 'Vagus nerve (X)', 'cn 7': 'Facial nerve (VII)', L4: 'Fourth lumbar vertebra (L4)',
  hamstrings: 'Posterior compartment of thigh', celiac: 'Coeliac trunk', SMA: 'Superior mesenteric artery', appendix: 'Vermiform appendix',
  'mitral valve': 'Left atrioventricular valve', pituitary: 'Hypophysis', deltoid: 'Deltoid muscle', supraspinatus: 'Supraspinatus muscle',
  aorta: 'Aorta', femur: 'Femur', 'median nerve': 'Median nerve', 'arteria femoralis': 'Femoral artery', supraspinatis: 'Supraspinatus muscle',
  wrist: 'Radiocarpal joint', S1: 'Sacrum', 'wrist drop': 'Radial nerve',
};
for (const [q, want] of Object.entries(FIRST)) {
  test(`"${q}" finds ${want} first`, () => assert.equal(search(q)[0]?.item.name, want));
}
test('IVC lists both parts of the vena cava', () => {
  assert.deepEqual(search('IVC').map((h) => h.item.name).sort(), ['Inferior vena cava (abdominal part)', 'Inferior vena cava (thoracic part)']);
});
const ALL: Record<string, string[]> = {
  quadriceps: ['Rectus femoris muscle', 'Vastus intermedius muscle', 'Vastus lateralis muscle', 'Vastus medialis muscle'],
  CST: ['Anterior corticospinal tract', 'Lateral corticospinal tract'],
  epistaxis: ['Anterior septal branches of anterior ethmoidal artery', 'Greater palatine artery', 'Posterior septal branches of sphenopalatine artery', 'Superior labial artery'],
  'pulmonary hilum': ['Hilum of lung'], 'large bowel': ['Large intestine'], 'pituitary stalk': ['Infundibular stalk'],
};
for (const [q, want] of Object.entries(ALL)) {
  test(`"${q}" finds ${want.length > 1 ? 'every part' : want[0]}`, () => {
    const got = search(q).map((h) => h.item.name);
    for (const w of want) assert.ok(got.includes(w), `${w} missing from ${got}`);
  });
}
test('an unknown abbreviation returns nothing rather than a look-alike', () => assert.deepEqual(search('zqx'), []));
test('a match through a synonym says which one', () => assert.equal(search('LAD')[0].via, 'LAD'));
