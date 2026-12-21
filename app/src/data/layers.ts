import type { SystemKey } from './atlas';

export interface LayerDef {
  key: string;
  label: string;
  on: boolean;
}
export interface SystemDef {
  key: SystemKey;
  label: string;
  color: string;
  layers: LayerDef[];
}

export const SYSTEMS: SystemDef[] = [
  {
    key: 'regions', label: 'Skin', color: '#d9a385',
    layers: [
      { key: 'regions.skin', label: 'Skin', on: true },
      { key: 'regions.hair', label: 'Hair, nails & eyelashes', on: true },
    ],
  },
  {
    key: 'muscular', label: 'Muscles', color: '#bf4a40',
    layers: [
      { key: 'muscular.muscles', label: 'Muscles & tendons', on: true },
      { key: 'muscular.fascia', label: 'Fasciae', on: false },
      { key: 'muscular.bursae', label: 'Bursae', on: false },
      { key: 'muscular.sheaths', label: 'Tendon sheaths', on: false },
      { key: 'insertions.attachments', label: 'Origins & insertions', on: false },
    ],
  },
  {
    key: 'skeletal', label: 'Skeleton', color: '#e7dcc6',
    layers: [
      { key: 'skeletal.bones', label: 'Bones', on: true },
      { key: 'skeletal.cartilage', label: 'Cartilages', on: true },
      { key: 'skeletal.teeth', label: 'Teeth', on: true },
    ],
  },
  {
    key: 'joints', label: 'Ligaments & joints', color: '#b9c9c4',
    layers: [{ key: 'joints.ligaments', label: 'Ligaments, capsules & discs', on: true }],
  },
  {
    key: 'cardiovascular', label: 'Heart & vessels', color: '#d43a3a',
    layers: [
      { key: 'cardiovascular.heart', label: 'Heart', on: true },
      { key: 'cardiovascular.arteries', label: 'Arteries', on: true },
      { key: 'cardiovascular.veins', label: 'Veins', on: true },
    ],
  },
  {
    key: 'nervous', label: 'Nervous system', color: '#f0c64f',
    layers: [
      { key: 'nervous.brain', label: 'Brain', on: true },
      { key: 'nervous.meninges', label: 'Meninges', on: false },
      { key: 'nervous.spinalcord', label: 'Spinal cord', on: true },
      { key: 'nervous.nerves', label: 'Nerves', on: true },
      { key: 'nervous.senses', label: 'Eye & ear', on: true },
    ],
  },
  {
    key: 'visceral', label: 'Organs', color: '#d17f68',
    layers: [
      { key: 'visceral.digestive', label: 'Digestive', on: true },
      { key: 'visceral.respiratory', label: 'Respiratory', on: true },
      { key: 'visceral.urinary', label: 'Urinary', on: true },
      { key: 'visceral.genital', label: 'Genital', on: true },
      { key: 'visceral.endocrine', label: 'Endocrine', on: true },
      { key: 'visceral.serous', label: 'Peritoneum & omenta', on: false },
    ],
  },
  {
    key: 'lymphoid', label: 'Lymphatic', color: '#86c06c',
    layers: [
      { key: 'lymphoid.nodes', label: 'Lymph nodes', on: true },
      { key: 'lymphoid.lymphorgans', label: 'Thymus & tonsils', on: true },
    ],
  },
];

export const SYSTEM_BY_KEY = Object.fromEntries(SYSTEMS.map((s) => [s.key, s])) as Record<SystemKey, SystemDef>;
SYSTEM_BY_KEY.insertions = { key: 'insertions', label: 'Muscle attachments', color: '#e0483e', layers: [] };

export const LAYER_LABEL: Record<string, string> = Object.fromEntries(
  SYSTEMS.flatMap((s) => s.layers.map((l) => [l.key, l.label])),
);

/** Dissection depth presets: which systems are on at each level, outermost first. */
export interface DepthLevel {
  key: string;
  label: string;
  hint: string;
  systems: SystemKey[];
  hideSuperficial?: boolean;
}
export const DEPTHS: DepthLevel[] = [
  { key: 'skin', label: 'Skin', hint: 'Surface anatomy', systems: ['regions', 'muscular', 'skeletal', 'joints', 'cardiovascular', 'nervous', 'visceral'] },
  { key: 'superficial', label: 'Superficial muscles', hint: 'Skin reflected', systems: ['muscular', 'skeletal', 'joints', 'cardiovascular', 'nervous', 'visceral'] },
  { key: 'deep', label: 'Deep muscles', hint: 'Superficial layer removed', systems: ['muscular', 'skeletal', 'joints', 'cardiovascular', 'nervous', 'visceral'], hideSuperficial: true },
  { key: 'organs', label: 'Organs & vessels', hint: 'Musculature removed', systems: ['skeletal', 'cardiovascular', 'nervous', 'visceral'] },
  { key: 'skeleton', label: 'Skeleton & ligaments', hint: 'Viscera removed', systems: ['skeletal', 'joints'] },
  { key: 'bones', label: 'Bones', hint: 'Dry skeleton', systems: ['skeletal'] },
];

export const REGION_FILTERS: { key: string; label: string; regions: string[] }[] = [
  { key: 'all', label: 'Whole body', regions: [] },
  { key: 'head', label: 'Head & neck', regions: ['Head', 'Neck'] },
  { key: 'trunk', label: 'Trunk', regions: ['Trunk'] },
  { key: 'upper', label: 'Upper limbs', regions: ['Left upper limb', 'Right upper limb', 'Left hand', 'Right hand'] },
  { key: 'lower', label: 'Lower limbs', regions: ['Left lower limb', 'Right lower limb', 'Left foot', 'Right foot'] },
];
