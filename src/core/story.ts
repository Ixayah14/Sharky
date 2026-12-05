/**
 * THE SCRIPT. Every beat of the descent lives here as scroll-progress keys
 * (0 = surface, 1 = Challenger Deep). Rig space: the shark cruises near the
 * origin facing +X, the camera sits on +Z looking back toward -Z.
 */
import * as THREE from 'three';
import { track, track3 } from './tracks';

export const SCROLL_SCREENS = 34;
export const MAX_DEPTH = 10935;
/** World units per metre of descent for surface-anchored props. */
export const WORLD_PER_METRE = 0.6;

/** Named beats so every system agrees on timing. */
export const P = {
  predator: 0.098,
  twilight: 0.17,
  whaleIn: 0.225,
  whaleOut: 0.31,
  lamps: 0.298,
  stop: 0.336,
  turn: 0.343,
  growl: 0.349,
  flee: 0.356,
  cliffIn: 0.378,
  cliffMove: 0.428,
  cliffOut: 0.53,
  sonarIn: 0.533,
  pings: [0.545, 0.563, 0.581, 0.598] as const,
  eyes: 0.611,
  sonarOut: 0.615,
  leaveIn: 0.628,
  bolt: 0.663,
  flashIn: 0.697,
  touch: 0.738,
  flashOut: 0.85,
  thump1: 0.875,
  thump2: 0.895,
  glow: 0.912,
  pullEnd: 0.962,
  end: 0.976,
};

export const depthAt = track([
  [0, 6],
  [0.05, 24],
  [0.09, 70],
  [0.125, 137],
  [0.165, 200],
  [0.2, 410],
  [0.235, 624],
  [0.27, 830],
  [0.305, 1000],
  [0.38, 1248],
  [0.45, 1900],
  [0.525, 2743],
  [0.535, 3300],
  [0.6, 4700],
  [0.625, 5321],
  [0.69, 5800],
  [0.705, 5821],
  [0.845, 8721],
  [0.87, 10000],
  [0.93, 10880],
  [0.975, 10935],
  [1, 10935],
]);

// ─── Camera ────────────────────────────────────────────────────────────────
export const camPosAt = track3([
  // 01–02 Surface & Predator: heroic low-angle 3/4 approach, menacing push-in past jaw/flank
  [0.0, 2.8, -1.45, 8.8],
  [0.055, 3.9, -1.15, 7.1],
  [0.098, 4.85, -0.88, 4.65],
  [0.134, 5.05, -0.68, 3.55],
  [0.158, 4.3, -0.3, 4.4],
  // 03 Twilight descent: smooth pull-out framing shark + background sperm whale
  [0.185, 0.8, 1.1, 10.6],
  [0.24, -0.9, 1.55, 13.0],
  [0.3, -1.6, 1.85, 14.2],
  // 04 Midnight listening: tight side-front hold as shark halts, turns to abyss, bolts
  [0.32, 3.1, 0.45, 5.6],
  [0.343, 2.95, 0.32, 5.05],
  [0.354, 2.8, 0.24, 4.75],
  [0.368, 5.2, 0.55, 7.4],
  // 05–06 Scale reveal: wide sweeping tracking shot framing shark + sperm whale + colossal moving cliff
  [0.392, -4.2, 0.9, 12.6],
  [0.455, -5.8, 1.6, 17.2],
  [0.526, -8.2, 2.5, 23.0],
  // 07 Sonar & distant eyes
  [0.531, 0.0, 0.5, 8.0],
  [0.626, 0.0, 0.4, 7.0],
  // 08 The shark abandons the user: framed cleanly in submersible lamp cone, then watches escape
  [0.634, 2.6, 0.15, 6.2],
  [0.662, 2.2, 0.05, 5.8],
  [0.678, 1.8, 0.25, 5.4],
  [0.691, 1.5, 0.35, 4.8],
  // 09–10 Complete darkness & flashlight skin exploration
  [0.7, 0.0, 0.0, 0.0],
  [0.845, 0.0, 0.0, -3.5],
  // 11–12 Finale: stillness through THUMPs & glow, then breathtaking accelerating pull-back
  [0.862, 0.0, 0.0, 6.0],
  [0.914, 0.0, 0.0, 6.0],
  [0.926, -0.6, 0.8, 14.5],
  [0.942, -1.8, 2.8, 36.0],
  [0.962, -3.0, 6.5, 76.0],
  [1.0, -3.2, 6.8, 79.0],
]);

export const camLookAt = track3([
  // 01–02 Surface & Predator
  [0.0, 0.25, 0.85, 0.0],
  [0.055, 0.65, 0.4, 0.0],
  [0.098, 1.35, 0.08, 0.0],
  [0.134, 1.6, 0.04, 0.0],
  [0.158, 1.15, -0.08, 0.0],
  // 03 Twilight
  [0.185, 0.3, -0.35, -0.5],
  [0.24, 0.0, -0.45, -3.5],
  [0.3, 0.0, -0.4, -5.5],
  // 04 Midnight listening
  [0.32, 0.65, 0.05, -0.2],
  [0.343, 0.45, 0.02, -1.6],
  [0.354, 0.3, 0.0, -2.5],
  [0.368, 6.8, 0.25, -0.5],
  // 05–06 Scale reveal
  [0.392, 1.0, 0.5, -6.0],
  [0.455, 2.2, 1.1, -7.0],
  [0.526, 3.5, 1.3, -7.5],
  // 07 Sonar & eyes
  [0.531, 0.0, 0.2, -10.0],
  [0.626, 0.0, 1.0, -24.0],
  // 08 The shark leaves
  [0.634, 0.35, 0.08, 0.0],
  [0.662, 0.45, 0.12, 0.0],
  [0.678, 2.8, 3.0, -1.5],
  [0.691, 1.6, 2.2, -2.0],
  // 09–10 Flashlight
  [0.7, 0.0, 0.0, -10.0],
  [0.845, 0.0, 0.0, -14.0],
  // 11–12 Finale
  [0.862, -0.6, 0.6, -12.5],
  [0.914, -0.8, 0.8, -13.0],
  [0.926, -0.6, 0.2, -13.5],
  [0.942, -0.3, -0.8, -14.5],
  [0.962, 0.0, -3.0, -16.0],
  [1.0, 0.0, -3.2, -16.0],
]);

export const fovAt = track([
  [0.0, 49],
  [0.098, 39],
  [0.134, 38],
  [0.158, 42],
  [0.185, 48],
  [0.3, 52],
  [0.32, 42],
  [0.354, 40],
  [0.392, 52],
  [0.455, 56],
  [0.526, 60],
  [0.531, 50],
  [0.634, 48],
  [0.678, 50],
  [0.7, 54],
  [0.862, 48],
  [0.914, 48],
  [0.942, 54],
  [0.962, 60],
  [1.0, 60],
]);

export const rigSpeedAt = track([
  [0.0, 1.1],
  [0.15, 1.0],
  [0.23, 0.72],
  [0.3, 0.45],
  [0.328, 0.18],
  [0.336, 0.015],
  [0.355, 0.015],
  [0.368, 0.65],
  [0.395, 0.88],
  [0.525, 0.88],
  [0.53, 0.2],
  [0.63, 0.22],
  [0.663, 0.12],
  [0.692, 0.04],
  [0.7, 0.0],
  [1.0, 0.0],
]);

// ─── Shark ─────────────────────────────────────────────────────────────────
export const sharkPosAt = track3([
  [0.0, 0.0, -0.05, 0.0],
  [0.098, 0.25, 0.12, 0.15],
  [0.134, 0.35, 0.12, 0.28],
  [0.158, 0.15, 0.0, 0.1],
  [0.185, 0.0, -0.05, 0.0],
  [0.24, 0.0, -0.2, 0.1],
  [0.27, 0.0, 0.0, 1.1],
  [0.3, 0.0, 0.0, 0.45],
  [0.336, 0.0, 0.0, 0.0],
  [0.354, 0.0, 0.0, 0.0],
  [0.36, 3.8, 0.1, 0.3],
  [0.374, 19.0, 0.9, 0.4],
  // 05–06 Scale reveal: tiny silhouette swimming along the towering cliff
  [0.392, -2.2, -0.6, -1.6],
  [0.455, 1.6, -0.35, -2.5],
  [0.526, 5.4, -0.55, -3.0],
  // 07 Hidden during sonar
  [0.531, 0.0, 0.0, 0.0],
  // 08 The shark leaves: frightened inside lamp cone, then sudden upward-right escape
  [0.63, 0.0, 0.0, 0.0],
  [0.65, -0.15, 0.05, 0.1],
  [0.663, 0.35, 0.25, 0.0],
  [0.673, 3.4, 3.8, -1.2],
  [0.686, 11.5, 16.0, -4.5],
  [0.694, 16.5, 26.0, -7.0],
  [1.0, 16.5, 26.0, -7.0],
]);

export const sharkYawAt = track([
  [0.0, 0.06],
  [0.055, -0.1],
  [0.098, -0.34],
  [0.134, -0.44],
  [0.158, -0.22],
  [0.185, 0.0],
  [0.27, -0.14],
  [0.31, 0.02],
  [0.336, 0.0],
  // Sharp turn toward the dark abyss off-screen, holds during growl, whips out on flee
  [0.344, 1.08],
  [0.354, 1.08],
  [0.361, -0.12],
  [0.392, 0.04],
  [0.531, 0.0],
  // Nervous glancing back into the dark before bolting
  [0.634, 0.35],
  [0.652, 0.55],
  [0.663, 0.15],
  [0.675, -0.05],
  [1.0, -0.05],
]);

export const sharkPitchAt = track([
  [0.0, 0.02],
  [0.098, -0.02],
  [0.158, -0.09],
  [0.24, -0.11],
  [0.3, -0.06],
  [0.336, 0.0],
  [0.345, -0.07],
  [0.355, -0.06],
  [0.362, 0.05],
  [0.392, 0.0],
  [0.662, 0.06],
  // Visceral steep upward pitch as it bolts for the surface
  [0.67, 0.88],
  [0.686, 1.05],
  [1.0, 1.05],
]);

export const sharkFreqAt = track([
  [0.0, 0.52],
  [0.13, 0.58],
  [0.2, 0.62],
  [0.27, 0.78],
  [0.315, 0.42],
  // Abrupt halt + frozen tension pause, then explosive sprint
  [0.336, 0.14],
  [0.354, 0.15],
  [0.358, 2.5],
  [0.376, 1.45],
  [0.392, 0.6],
  [0.526, 0.72],
  // Nervous fast tailbeat -> panicked thrash on upward escape
  [0.634, 1.25],
  [0.66, 1.65],
  [0.666, 2.95],
  [0.692, 2.6],
  [1.0, 2.6],
]);

export const sharkAmpAt = track([
  [0.0, 1.0],
  [0.315, 0.75],
  [0.336, 0.34],
  [0.354, 0.36],
  [0.358, 1.48],
  [0.38, 1.0],
  [0.66, 1.15],
  [0.666, 1.55],
  [1.0, 1.5],
]);

export const sharkFearAt = track([
  [0.0, 0.0],
  [0.2, 0.14],
  [0.27, 0.34],
  [0.336, 0.52],
  [0.354, 0.62],
  [0.362, 0.78],
  [0.4, 0.52],
  [0.52, 0.68],
  [0.634, 0.88],
  [0.662, 1.0],
  [1.0, 1.0],
]);

// ─── Whale (real-world scale reference: shark < whale) ─────────────────────
export const whalePosAt = track3([
  [0.225, 28, -3, -18],
  [0.31, -28, -3, -18],
  [0.4, -18, 3.8, -5.8],
  [0.526, 22, 4.2, -6.2],
]);
export const whaleYawAt = track([
  [0.31, Math.PI],
  [0.4, 0],
  [1, 0],
]);

// ─── Lighting tracks ───────────────────────────────────────────────────────
export const keyAt = track([
  [0.0, 0.0],
  [0.18, 0.18],
  [0.28, 0.36],
  [0.385, 0.72],
  [0.45, 0.92],
  [0.525, 0.95],
  [0.53, 0.0],
  [0.626, 0.14],
  [0.69, 0.04],
  [0.7, 0.0],
  [1.0, 0.0],
]);

export const lampAt = track([
  [0.297, 0.0],
  [0.303, 0.85],
  [0.375, 0.85],
  [0.39, 1.0],
  [0.526, 1.0],
  [0.53, 0.0],
  [0.629, 0.0],
  [0.634, 0.95],
  [0.691, 0.95],
  [0.697, 0.0],
  [1.0, 0.0],
]);

export const bioAt = track([
  [0.2, 0.0],
  [0.3, 0.5],
  [0.5, 0.8],
  [0.7, 0.65],
  [0.85, 0.15],
  [0.96, 0.05],
  [1.0, 0.05],
]);

export const snowAt = track([
  [0.0, 1.0],
  [0.8, 1.0],
  [0.86, 0.35],
  [0.97, 0.2],
  [1.0, 0.2],
]);

export const wallZAt = track([
  [0.69, -48],
  [0.738, -12],
  [0.845, -10],
]);

export const revealAt = track([
  [0.914, 0.0],
  [0.928, 0.18],
  [0.948, 0.62],
  [0.962, 1.0],
]);

/** Ocean colour by depth: [metres, up, horizon/fog, down, fog density]. */
export const WATER: [number, string, string, string, number][] = [
  [0, '#c4ecf8', '#2f8fbf', '#0a3a5c', 0.016],
  [60, '#6cc3e6', '#1c6e9e', '#062b47', 0.02],
  [200, '#2c78a6', '#0c3d63', '#031828', 0.027],
  [600, '#0e3d63', '#06223a', '#020c16', 0.035],
  [1000, '#05182b', '#03101d', '#01060c', 0.042],
  [2500, '#020a12', '#02070d', '#010409', 0.049],
  [11000, '#010407', '#010306', '#000203', 0.05],
];

/** Moments of dead-silence tension drops right before reveals [from, to]. */
export const SILENCE: [number, number][] = [
  [0.402, 0.427], // Right before the cliff moves
  [0.598, 0.612], // Right before the distant eyes appear
  [0.688, 0.703], // Total isolation right after the shark bolts
  [0.854, 0.874], // Complete darkness & dead silence right before THUMP 1
  [0.964, 1.01], // Reverent hush for the ending
];

/** One-shot cues, fired when scrolling forward past a threshold. */
export const EVENTS: [number, string][] = [
  [0.19, 'whale-far'],
  [0.255, 'whale-near'],
  [P.lamps, 'lamps'],
  [0.337, 'distant'],
  [P.turn, 'startle'],
  [P.growl, 'growl'],
  [P.flee, 'swoosh'],
  [P.cliffMove, 'growl-cliff'],
  [P.pings[0], 'ping'],
  [P.pings[1], 'ping'],
  [P.pings[2], 'ping'],
  [P.pings[3], 'ping'],
  [0.632, 'lamps'],
  [0.648, 'startle'],
  [P.bolt, 'bolt'],
  [P.thump1, 'thump'],
  [P.thump2, 'thump-push'],
  [P.glow, 'glow'],
  [0.942, 'thump-soft'],
];

export type Phrase = { text: string; a: number; b: number; kind: 'lower' | 'center' | 'small' | 'depth' | 'hint' };
export const PHRASES: Phrase[] = [
  { text: 'Beautiful. Calm. Familiar.', a: 0.055, b: 0.088, kind: 'small' },
  { text: 'You think this is the most dangerous thing down here.', a: 0.1, b: 0.158, kind: 'lower' },
  { text: 'Light is disappearing.', a: 0.212, b: 0.262, kind: 'depth' },
  { text: 'The predator is listening.', a: 0.338, b: 0.382, kind: 'center' },
  { text: 'You are no longer alone.', a: 0.432, b: 0.472, kind: 'lower' },
  { text: 'The shark is not the biggest thing here.', a: 0.476, b: 0.522, kind: 'lower' },
  { text: 'There are things we cannot see.', a: 0.538, b: 0.596, kind: 'small' },
  { text: 'Even the shark swims away.', a: 0.664, b: 0.688, kind: 'lower' },
  { text: 'You are alone.', a: 0.69, b: 0.716, kind: 'center' },
  { text: 'Move your light.', a: 0.716, b: 0.745, kind: 'hint' },
  { text: 'No light. No sound. Just you.', a: 0.852, b: 0.873, kind: 'center' },
];

export type Tag = { real: boolean; title: string; lines: string[]; a: number; b: number };
export const TAGS: Tag[] = [
  { real: true, title: 'Great white shark', lines: ['Carcharodon carcharias', 'Length 4.6 m'], a: 0.018, b: 0.1 },
  { real: true, title: 'Sperm whale', lines: ['Physeter macrocephalus', 'Length 16 m · dives past 2,000 m'], a: 0.245, b: 0.305 },
  { real: false, title: 'Unidentified', lines: ['Length unresolved', 'No known species'], a: 0.436, b: 0.525 },
  { real: true, title: '3,800 m', lines: ['RMS Titanic wreck depth'], a: 0.548, b: 0.572 },
  { real: false, title: 'Contact 02', lines: ['2 points of light', '14 m apart'], a: 0.616, b: 0.66 },
  { real: true, title: '6,000 m', lines: ['Hadal zone begins', 'Ocean trenches only'], a: 0.712, b: 0.735 },
  { real: false, title: 'Unidentified', lines: ['Surface contact only', 'Edges not found'], a: 0.79, b: 0.845 },
  { real: true, title: '10,935 m', lines: ['Challenger Deep', 'Deepest known point on Earth'], a: 0.925, b: 0.962 },
];

export type Milestone = { depth: number; label: string };
export const MILESTONES: Milestone[] = [
  { depth: 200, label: 'Sunlight fades' },
  { depth: 1000, label: 'Midnight zone' },
  { depth: 3800, label: 'Titanic wreck depth' },
  { depth: 6000, label: 'Hadal zone' },
  { depth: 10935, label: 'Challenger Deep' },
];

export const ZONES: { from: number; name: string; latin: string }[] = [
  { from: 0, name: 'Sunlight zone', latin: 'Epipelagic' },
  { from: 200, name: 'Twilight zone', latin: 'Mesopelagic' },
  { from: 1000, name: 'Midnight zone', latin: 'Bathypelagic' },
  { from: 4000, name: 'The abyss', latin: 'Abyssopelagic' },
  { from: 6000, name: 'The trenches', latin: 'Hadalpelagic' },
];

export function zoneIndex(depth: number) {
  let z = 0;
  for (let i = 0; i < ZONES.length; i++) if (depth >= ZONES[i].from) z = i;
  return z;
}

// Pre-parsed water colours.
const waterCols = WATER.map(([d, u, h, dn, f]) => ({
  d,
  up: new THREE.Color(u),
  hz: new THREE.Color(h),
  dn: new THREE.Color(dn),
  f,
}));

export function waterAt(depth: number, up: THREE.Color, hz: THREE.Color, dn: THREE.Color): number {
  let i = 0;
  while (i < waterCols.length - 2 && depth > waterCols[i + 1].d) i++;
  const a = waterCols[i];
  const b = waterCols[i + 1];
  const t = Math.min(1, Math.max(0, (depth - a.d) / (b.d - a.d)));
  up.lerpColors(a.up, b.up, t);
  hz.lerpColors(a.hz, b.hz, t);
  dn.lerpColors(a.dn, b.dn, t);
  return a.f + (b.f - a.f) * t;
}
