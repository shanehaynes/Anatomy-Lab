import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fairOption, type Spot } from '../src/data/landmarks.ts';

const atlas = JSON.parse(readFileSync(new URL('../public/data/atlas.json', import.meta.url), 'utf8'));
const hostName = new Map<string, string>(atlas.structures.map((s: { id: string; name: string }) => [s.id, s.name]));
const spots: Spot[] = atlas.landmarks.map((l: { name: string; host: string; p: number[] }) => ({ name: l.name, host: hostName.get(l.host)!, p: l.p }));
const spot = (name: string) => spots.find((s) => s.name === name) ?? assert.fail(`no landmark ${name}`);
const fair = (a: string, b: string) => fairOption(spot(a), spot(b), 0.008);

const BOTH_TRUE: [string, string][] = [
  ['Body of fibula', 'Posterior surface of fibula'], ['Body of ulna', 'Interosseous border of ulna'], ['Medial surface of fibula', 'Anteromedial surface of fibula'],
  ['Iliac fossa', 'Ilium'], ['Iliac fossa', 'Ala of ilium'], ['Iliac tubercle', 'Iliac crest'], ['Subscapular fossa', 'Costal surface of scapula'],
  ['Hypophysial fossa', 'Sella turcica'], ['Lunate surface', 'Acetabulum'], ['Capitulum of humerus', 'Condyle of humerus'],
  ['Promontory', 'Base of sacrum'], ['Conoid tubercle', 'Tuberosity for coracoclavicular ligament'],
  ['Anterior basal segment of left lung (SVIII)', 'Costal surface of lung'],
];
for (const [a, b] of BOTH_TRUE) test(`${a} and ${b} are never offered together`, () => { assert.equal(fair(a, b), false); assert.equal(fair(b, a), false); });

const DISTINCT: [string, string][] = [
  ['Anterior surface of radius', 'Posterior surface of radius'], ['Medial surface of tibia', 'Posterior surface of tibia'], ['Greater trochanter', 'Lesser trochanter'],
  ['Body of fibula', 'Head of fibula'], ['Greater wing', 'Lesser wing'], ['Anterior superior iliac spine', 'Ischial tuberosity'],
];
for (const [a, b] of DISTINCT) test(`${a} can be told from ${b}`, () => assert.equal(fair(a, b), true));

test('every landmark has enough fair wrong answers', () => {
  for (const t of spots) assert.ok(new Set(spots.filter((s) => fairOption(t, s, 0.008)).map((s) => s.name)).size >= 3, t.name);
});
