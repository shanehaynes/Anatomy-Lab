/**
 * Which landmarks can stand beside each other as quiz answers. The question rings one point, and one point can carry
 * several correct names: the shaft of the fibula is also its posterior surface. An option is only fair if it is wrong.
 */
export interface Spot { name: string; host: string; p: number[] }

/** Names for all, or nearly all, of the thing they sit on: true wherever the ring is. */
const WHOLE = /^(Rib|(Cervical |Thoracic )?[Vv]ertebra|Sternum|Ilium|Ischium|Pubis|Eyeball|Eyelids|External nose|Lobe of lung)$/;

type Kind = 'point' | 'fossa' | 'edge' | 'surface' | 'area';
function kind(name: string): Kind {
  if (/\bsurfaces?\b/i.test(name) && !/articular|lunate|patellar|symphysial/i.test(name)) return 'surface';
  if (/^(Body|Ala|Lamina|Root|Crown) of|\b(parts?|plate|wing|division|segment|lobe|lingula|ramus|arch|wall|plane|funiculus|medulla)\b/i.test(name) && !/^(Apex|Anterior surface|Posterior surface|Superciliary)/.test(name)) return 'area';
  if (/\b(border|margin|line|linea|crest|lip|ridge|curvature)\b/i.test(name)) return 'edge';
  if (/\b(fossa|foss?ae|area|zone)\b/i.test(name)) return 'fossa';
  return 'point';
}

/** Containment that the names themselves do not show. */
const HOLDS: Record<string, RegExp> = {
  'Iliac crest': /^(Intermediate zone|Iliac tubercle|.*iliac spine)$/,
  Acetabulum: /^(Acetabular .*|Lunate surface)$/,
  'Lunate surface': /^Acetabular margin$/,
  'Greater sciatic notch': /^Greater sciatic foramen$/,
  'Lesser sciatic notch': /^Lesser sciatic foramen$/,
  'Ischiopubic ramus': /^(Inferior pubic ramus|Ramus of ischium)$/,
  'Obturator foramen': /^Obturator /,
  'Condyle of humerus': /^(Capitulum|Trochlea|Coronoid fossa|Olecranon fossa|Radial fossa|.*epicondyle)/,
  'Lateral border of humerus': /^Lateral (supracondylar|epicondyle)/,
  'Medial border of humerus': /^Medial (supracondylar|epicondyle)/,
  'Lateral condyle of femur': /^Lateral epicondyle/,
  'Medial condyle of femur': /^(Medial epicondyle|Adductor tubercle)/,
  'Tibial plateau': /condyl|^Superior articular/,
  'Superior articular surfaces of tibia': /condyl/,
  'Lateral condyle of tibia': /^(Fibular articular facet|Tubercle of iliotibial tract|Superior articular)/,
  'Medial condyle of tibia': /medial condyle|^Superior articular/,
  'Intercondylar area': /intercondylar/i,
  'Intercondylar eminence': /intercondylar tubercle/,
  'Glenoid process of scapula': /^(Glenoid fossa|Lateral angle|.*glenoid tubercle)/,
  'Lateral angle of scapula': /^(Glenoid fossa|.*glenoid tubercle)/,
  'Superior articular process of vertebra': /^Superior articular facet/,
  'Vertebral foramen': /^Vertebral arch$/,
  'Sella turcica': /^(Hypophysial fossa|Dorsum sellae|Tuberculum sellae|Posterior clinoid|Middle clinoid)/,
  'Dorsum sellae': /^Posterior clinoid/,
  'Pterygoid process': /pterygoid|^Scaphoid fossa/i,
  'Medial pterygoid plate': /hamulus/,
  'Trochlea of talus': /^(Superior facet|.*malleolar facet)/,
  'Posterior process of talus': /^(Medial|Lateral) tubercle$|flexor hallucis/,
  'Head of phalanx of hand': /^Trochlea/,
  'Head of phalanx of foot': /^Trochlea/,
  'Mental protuberance': /^(Mental tubercle|Gnathion|Genion)$/,
  'Crown of tooth': /^(Cusp|.* surface) of tooth$/,
  'Occlusal surface of tooth': /^Cusp/,
  'Root of tooth': /^Root apex$/,
  'Fundus of stomach': /^Fornix/,
  'Hilum of lung': /^Root of lung$/,
  'Porta hepatis': /fissure/i,
  'Posterior segment of liver (I)': /^(Caudate|Papillary) process$/,
  'Caudate lobe': /^(Caudate|Papillary) process$/,
  'Acromial end': /^Acromial facet$/,
  'Sternal end': /^(Sternal articular surface|Impression for costoclavicular)/,
  'Tuberosity for coracoclavicular ligament': /^(Conoid tubercle|Trapezoid line)$/,
  'Base of sacrum': /^Promontory$/,
  'Coronoid process of ulna': /^(Sublime tubercle|Trochlear notch|Radial notch)$/,
  Olecranon: /^Trochlear notch$/,
  'Lateral malleolus': /^Malleolar (groove|fossa)/,
  'Greater trochanter': /^Trochanteric fossa$/,
  'Intertrochanteric crest': /^Quadrate tubercle$/,
  'Superior pubic ramus': /^(Pecten pubis|Pubic tubercle|Pubic crest)$/,
  'Lateral mass': /articular surface of atlas$/,
  'Anterior arch of atlas': /^(Facet for dens|Anterior tubercle)/,
  'Posterior arch of atlas': /^Posterior tubercle/,
  'Hilum of kidney': /^Renal sinus$/,
  'Anterior process of calcaneus': /^Articular surface for cuboid$/,
  'Sustentaculum tali': /^Groove for tendon/,
  'Head of talus': /^(Navicular articular surface|Facet for)/,
  'Pyloric part': /^Pyloric /,
  'Cruciform eminence': /^Internal occipital protuberance$/,
  'Muscular process': /^Articular surface/,
  'Pupillary margin of iris': /^(Pupil|Sphincter pupillae)$/,
};
const holds = (a: string, b: string) => HOLDS[a]?.test(b) || b.toLowerCase().includes(a.toLowerCase());

const OPPOSITE: Record<string, string> = {};
for (const [a, b] of [['anterior', 'posterior'], ['medial', 'lateral'], ['superior', 'inferior'], ['left', 'right'], ['greater', 'lesser'], ['external', 'internal']]) { OPPOSITE[a] = b; OPPOSITE[b] = a; }
/** Same name but for one word, and that word is its opposite: "Greater wing" and "Lesser wing". */
function opposites(a: string, b: string): boolean {
  const x = a.toLowerCase().split(' '), y = b.toLowerCase().split(' ');
  if (x.length !== y.length) return false;
  const diff = x.flatMap((w, i) => (w === y[i] ? [] : [i]));
  return diff.length === 1 && OPPOSITE[x[diff[0]]] === y[diff[0]];
}

/** "Medial surface" covers "Anteromedial surface", but not "Lateral surface". */
function apart(a: string, b: string): boolean {
  const facing = (s: string) => ['anter', 'poster', 'medial', 'lateral'].filter((d) => s.toLowerCase().split(' ')[0].includes(d));
  const x = facing(a), y = facing(b);
  return !!x.length && !!y.length && !x.every((d) => y.includes(d)) && !y.every((d) => x.includes(d));
}

/** Landmarks shared out over several meshes of one organ still overlap: the costal surface covers every lobe. */
const organ = (host: string) => (/\blung$/.test(host) ? 'lung' : host);

/**
 * Is `other` certainly wrong for a ring drawn at `target`?
 * `near` is how close two landmarks may be before the ring cannot tell them apart.
 */
export function fairOption(target: Spot, other: Spot, near: number): boolean {
  if (other.name === target.name || WHOLE.test(other.name)) return false;
  if (organ(target.host) !== organ(other.host)) return true;
  if (WHOLE.test(target.name) || holds(target.name, other.name) || holds(other.name, target.name)) return false;
  if (Math.hypot(...target.p.map((v, i) => v - other.p[i])) < near) return false;
  if (opposites(target.name, other.name)) return true;
  const t = kind(target.name), o = kind(other.name);
  if (o === 'area') return false;
  if (o === 'surface') return t === 'surface' && apart(target.name, other.name);
  if (t === 'surface') return o === 'point';
  if (t === 'area') return o === 'point';
  // an angle or notch sits on a border
  if (t !== 'edge' && /\b(border|margin)\b/i.test(other.name)) return false;
  return true;
}
