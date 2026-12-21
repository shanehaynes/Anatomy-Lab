import type { Structure } from '../data/atlas';

export type ColorMode = 'natural' | 'parts' | 'function';

export interface Look {
  color: string;
  roughness: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenColor?: string;
  sheenRoughness?: number;
  opacity?: number; // < 1 => translucent tissue
  cut?: string; // colour of the cut surface when sectioned
}

const L = (color: string, roughness: number, extra: Partial<Look> = {}): Look => ({ color, roughness, ...extra });

// ---------------------------------------------------------------- natural palette
const BONE = L('#e8dcc5', 0.62, { cut: '#d9b48f' });
const CARTILAGE = L('#bcd2d8', 0.32, { clearcoat: 0.35, clearcoatRoughness: 0.4, cut: '#a9c3c9' });
const MUSCLE = L('#a8372f', 0.58, { sheen: 0.55, sheenColor: '#ff9d8a', sheenRoughness: 0.55, cut: '#7e231e' });
const TENDON = L('#d8d0bf', 0.42, { clearcoat: 0.35, clearcoatRoughness: 0.4, sheen: 0.3, sheenColor: '#ffffff', cut: '#c9bfab' });
const LIGAMENT = L('#cfc9b8', 0.4, { clearcoat: 0.3, clearcoatRoughness: 0.4, cut: '#c9c1ab' });
const CAPSULE = L('#cdc6db', 0.4, { clearcoat: 0.25, cut: '#b8aec9' });
const ARTERY = L('#c62a2d', 0.38, { clearcoat: 0.5, clearcoatRoughness: 0.3, cut: '#8d1518' });
const VEIN = L('#2e52ad', 0.4, { clearcoat: 0.45, clearcoatRoughness: 0.3, cut: '#1d357a' });
const HEART = L('#9c352f', 0.5, { sheen: 0.4, sheenColor: '#ff8f7f', clearcoat: 0.2, cut: '#6d1d19' });
const NERVE = L('#f0c75a', 0.45, { clearcoat: 0.2, cut: '#d6a83a' });
const BRAIN = L('#e6bdb0', 0.62, { sheen: 0.3, sheenColor: '#ffd9cc', cut: '#d2a091' });
const SKIN = L('#d8a688', 0.55, { sheen: 0.35, sheenColor: '#ffd7c2', sheenRoughness: 0.6, cut: '#c98a72' });
const SKIN_IN = L('#b8695b', 0.7, { cut: '#b8695b' });
const ORGAN = L('#c77b64', 0.48, { clearcoat: 0.35, clearcoatRoughness: 0.35, cut: '#9b5440' });
const LYMPH = L('#8bc46b', 0.45, { clearcoat: 0.3, cut: '#6a9e4f' });
const FASCIA = L('#bcd6e6', 0.35, { opacity: 0.42, clearcoat: 0.4 });
const BURSA = L('#6cb7cf', 0.3, { opacity: 0.55, clearcoat: 0.5 });
const SHEATH = L('#93c4dc', 0.3, { opacity: 0.5, clearcoat: 0.5 });
const ORIGIN = L('#e5493f', 0.5, { cut: '#e5493f' });
const INSERTION = L('#3f7fe3', 0.5, { cut: '#3f7fe3' });

const BY_MATERIAL: Record<string, Look> = {
  Bone: BONE,
  Cartilage: CARTILAGE,
  Dentine: L('#efe7d4', 0.35),
  Teeth: L('#f3eee3', 0.22, { clearcoat: 0.6, clearcoatRoughness: 0.2, cut: '#e8dcc0' }),
  'Teeth-roots': L('#ddcfae', 0.45),
  Nail: L('#e9c8b8', 0.3, { clearcoat: 0.6 }),
  Tendon: TENDON,
  Ligament: LIGAMENT,
  'Articular capsule': CAPSULE,
  Artery: ARTERY,
  Vein: VEIN,
  // pulmonary circulation: by convention arteries carry deoxygenated blood (blue), veins oxygenated (red)
  'Pulmonary artery': L('#3b5fc0', 0.4, { clearcoat: 0.45, cut: '#25408a' }),
  'Pulmonary vein': L('#c8343a', 0.38, { clearcoat: 0.45, cut: '#8f1c21' }),
  Heart: HEART,
  Brain: BRAIN,
  'Brain-Inner': L('#d9a596', 0.6, { cut: '#c98d7d' }),
  'White matter': L('#f2ece2', 0.55, { cut: '#e9e0d0' }),
  Cerebellum: L('#d69a89', 0.62, { sheen: 0.3, sheenColor: '#ffd0c0', cut: '#c08070' }),
  Nucleus: L('#9c5a46', 0.5),
  'Nucleus (afferent fibers)': L('#5a7fa8', 0.5),
  'Nucleus (efferent fibers)': L('#a84a45', 0.5),
  'Nucleus (mixte)': L('#94608e', 0.5),
  LCR: L('#7cc8e2', 0.2, { opacity: 0.75, clearcoat: 0.6 }),
  'Frontal lobe': BRAIN, 'Parietal lobe': BRAIN, 'Temporal lobe': BRAIN, 'Occipital lobe': BRAIN,
  'Limbic lobe': BRAIN, Insula: BRAIN, 'Interlobar sulci': L('#c99282', 0.65),
  Eye: L('#f4f1ea', 0.25, { clearcoat: 0.8, clearcoatRoughness: 0.1 }),
  Iris: L('#5b3b24', 0.4, { clearcoat: 0.6 }),
  Cornea: L('#dff1f7', 0.05, { opacity: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 }),
  Gland: L('#d38a5c', 0.48, { clearcoat: 0.25, cut: '#b56a42' }),
  Intestine: L('#d79082', 0.45, { clearcoat: 0.4, cut: '#b56c60' }),
  Mucosa: L('#c86a6f', 0.4, { clearcoat: 0.45, cut: '#a24c52' }),
  'Mucosa of stomach': L('#cf7d78', 0.42, { clearcoat: 0.45 }),
  Gallbladder: L('#5f8d3e', 0.35, { clearcoat: 0.6, cut: '#466c2b' }),
  'Biliary system': L('#6e9440', 0.4, { clearcoat: 0.5 }),
  'Lung-base': L('#e7aba6', 0.55, { sheen: 0.4, sheenColor: '#ffe0dc', cut: '#cf8a85' }),
  Bronchi: L('#e9dccd', 0.4, { clearcoat: 0.3 }),
  Skin: SKIN,
  'Skin-in': SKIN_IN,
  Fat: L('#ecc970', 0.5, { cut: '#d9b04f' }),
  Fascia: FASCIA,
  Bursa: BURSA,
  Peritoneum: L('#e3b867', 0.5, { opacity: 0.8, clearcoat: 0.4 }),
  Ductus: L('#d9c9a8', 0.4),
  Black: L('#1a1614', 0.6),
  'Muscular origin': ORIGIN,
  'Muscular ending': INSERTION,
};

const NAME_RULES: [RegExp, Look][] = [
  [/^Liver|segment of liver|lobe of liver|Caudate lobe|Quadrate lobe/i, L('#7d2c25', 0.4, { clearcoat: 0.5, clearcoatRoughness: 0.3, cut: '#5c1d18' })],
  [/^Spleen/i, L('#6f2a3a', 0.42, { clearcoat: 0.4, cut: '#521d2a' })],
  [/^Kidney|renal (cortex|medulla|pyramid)/i, L('#8c3a2d', 0.42, { clearcoat: 0.45, cut: '#6a271d' })],
  [/^Pancrea/i, L('#e2b47c', 0.5, { cut: '#c9965d' })],
  [/Thyroid gland|Parathyroid/i, L('#b44f45', 0.45, { clearcoat: 0.3 })],
  [/^Thymus/i, L('#e6c2a8', 0.5)],
  [/Urinary bladder/i, L('#d8a08f', 0.45, { clearcoat: 0.35 })],
  [/Tongue/i, L('#c4646a', 0.5, { sheen: 0.4, sheenColor: '#ffb0b0' })],
  [/Oesophagus|Esophagus|Stomach|Duodenum|Jejunum|Ileum|colon|Caecum|Cecum|Rectum|Appendix/i, L('#d69183', 0.45, { clearcoat: 0.4, cut: '#b06a5d' })],
  [/Testis|Epididymis|Prostate|Seminal|Ductus deferens|Penis|Scrotum|Corpus/i, L('#d6a596', 0.45, { clearcoat: 0.35 })],
  [/Suprarenal|Adrenal/i, L('#d9a243', 0.45)],
  [/Hypophysis|hypophysis|Pineal/i, L('#d48a76', 0.45)],
  [/lobe of (right|left) lung|^(Right|Left) lung|segment of (right|left) lung/i, L('#e7aba6', 0.55, { sheen: 0.4, sheenColor: '#ffe0dc', cut: '#cf8a85' })],
  [/Trachea|bronch/i, L('#e9dccd', 0.38, { clearcoat: 0.35 })],
  [/Greater omentum|Lesser omentum|Mesocolon|Mesentery|Peritoneum/i, L('#e7c16f', 0.5, { opacity: 0.85, clearcoat: 0.35 })],
  [/Lens$/i, L('#f0f4f6', 0.05, { opacity: 0.4, clearcoat: 1 })],
  [/Vitreous/i, L('#e6f3f7', 0.05, { opacity: 0.18 })],
  [/Retina/i, L('#d77a62', 0.5)],
  [/Choroid/i, L('#5a2c24', 0.5)],
  [/Sclera/i, L('#f3efe6', 0.35, { clearcoat: 0.5 })],
  [/Eyelashes|Eyebrow|Hair|hair/i, L('#3b2a20', 0.7)],
];

const MUSCLE_FN: Record<string, string> = {
  Flexion: '#d64b45', 'Flexion fingers': '#e0705d', 'Flexion hand/foot': '#c43d5a',
  Extension: '#3f7fd6', 'Extension hand/foot': '#4e9ad6', 'Extensor extremities': '#5fb0d8',
  Abductor: '#e3a33a', Adductor: '#8d5ad6', 'External rotation': '#3fb08c', 'Internal rotator': '#9ac24a',
  Levator: '#d6c23f', Depressor: '#7c8fa6', Masticator: '#c97a3f', 'Orbicularis/Constrictor': '#d16fa6',
  Biarticular: '#e0864a', Diaphragm: '#b05a8a', Ingestion: '#c9894d', Phonation: '#8a6fd1',
  Superficial: '#c0605a', Trapezius: '#b8504a',
};
export const MUSCLE_FN_LEGEND = Object.entries(MUSCLE_FN).filter(([k]) => !['Superficial', 'Trapezius'].includes(k));

// distinct, harmonious tints for "colour each structure" mode
const PART_HUES = ['#e07a5f', '#81b29a', '#f2cc8f', '#6d8fcf', '#c38fd9', '#e9a6a6', '#5fb3b3', '#d6a75c', '#9ccf72', '#d77fa1', '#7fa7d9', '#c9b18a'];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function lookFor(s: Structure, mat: string, mode: ColorMode): Look {
  const base = naturalLook(s, mat);
  if (mode === 'natural' || base.opacity !== undefined) return base;
  if (mode === 'function') {
    if (s.layer === 'muscular.muscles' && MUSCLE_FN[mat]) return { ...MUSCLE, color: MUSCLE_FN[mat], sheen: 0.2 };
    if (s.layer === 'muscular.muscles' && mat !== 'Tendon') return { ...MUSCLE, color: '#9a8f8a', sheen: 0 };
    return base;
  }
  // parts: tint every structure differently so neighbours are distinguishable; keep tendon/cartilage
  if (mat === 'Tendon' || mat === 'Cartilage' || mat === 'Skin-in') return base;
  // keep a pair (left/right) the same colour
  const c = PART_HUES[hash(s.name) % PART_HUES.length];
  return { ...base, color: c, sheen: 0, cut: c };
}

function naturalLook(s: Structure, mat: string): Look {
  const layer = s.layer;
  if (s.kind === 'origin') return ORIGIN;
  if (s.kind === 'insertion') return INSERTION;
  if (layer === 'cardiovascular.heart') {
    if (mat === 'Artery') return ARTERY;
    if (mat === 'Vein') return VEIN;
    if (/valve|leaflet|cusp|chordae|Septomarginal/i.test(s.name)) return L('#e8d9c9', 0.4, { clearcoat: 0.4 });
    if (/aorta|pulmonary trunk/i.test(s.name)) return BY_MATERIAL[mat] ?? ARTERY;
    return HEART;
  }
  if (/^(visceral|lymphoid)|^regions\.hair|^nervous\.senses/.test(layer)) {
    for (const [re, look] of NAME_RULES) if (re.test(s.name)) return look;
  }
  const m = BY_MATERIAL[mat] ?? BY_MATERIAL[mat.replace(/-\d+.*$/, '').replace(/'+$/, '')];
  if (m) return m;
  if (/^Bone/.test(mat)) return BONE;
  if (/^Nerve/.test(mat)) return NERVE;
  if (/^Lymph/.test(mat)) return LYMPH;
  if (/^Skin/.test(mat)) return SKIN;
  if (/^Lung/.test(mat)) return BY_MATERIAL['Lung-base'];
  if (/^Bronchi/.test(mat)) return BY_MATERIAL.Bronchi;
  if (/^Organ/.test(mat)) return ORGAN;
  if (/^Suture/.test(mat)) return LIGAMENT;
  if (/^(Origin|End)/.test(mat)) return mat.startsWith('Origin') ? ORIGIN : INSERTION;
  // by layer
  switch (layer) {
    case 'skeletal.bones': return BONE;
    case 'skeletal.cartilage': return CARTILAGE;
    case 'skeletal.teeth': return BY_MATERIAL.Teeth;
    case 'joints.ligaments': return LIGAMENT;
    case 'muscular.muscles': return MUSCLE;
    case 'muscular.fascia': return FASCIA;
    case 'muscular.bursae': return BURSA;
    case 'muscular.sheaths': return SHEATH;
    case 'cardiovascular.arteries': return ARTERY;
    case 'cardiovascular.veins': return VEIN;
    case 'nervous.brain': return BRAIN;
    case 'nervous.meninges': return L('#cbb7a6', 0.45, { opacity: 0.55 });
    case 'nervous.spinalcord': return L('#f1e7da', 0.5);
    case 'nervous.nerves': return NERVE;
    case 'lymphoid.nodes': case 'lymphoid.lymphorgans': return LYMPH;
    case 'regions.skin': return SKIN;
    case 'regions.hair': return L('#3b2a20', 0.7);
  }
  if (layer.startsWith('visceral')) return ORGAN;
  return MUSCLE_FN[mat] ? MUSCLE : BONE;
}
