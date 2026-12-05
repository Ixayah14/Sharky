/**
 * Mutable, render-free state. React never re-renders from these values;
 * the director writes them once per frame and the scene + HUD read them.
 */
import * as THREE from 'three';

export type Quality = 'low' | 'medium' | 'high';

export const S = {
  /** Smoothed scroll progress 0..1 (ScrollTrigger scrub output). */
  progress: 0,
  /** Time-driven opening (0..1) after the user presses Begin. */
  intro: 0,
  introTime: 0,
  started: false,
  time: 0,
  reducedMotion: false,
  webgl: true,
  quality: 'high' as Quality,
  qualityAuto: true,
  audioOn: false,
  /** Pointer in NDC (-1..1), plus last-move timestamp for idle detection. */
  pointer: { x: 0, y: 0, lastMove: -10, touched: false },
};

export const F = {
  p: 0,
  depth: 0,
  pressure: 1,
  temp: 22,
  light: 100,
  zone: 0,

  // Rig / camera (rig space unless noted)
  rigX: 0,
  rigY: 0,
  rigSpeed: 1,
  flowY: 0,
  flowVel: 0,
  camPos: new THREE.Vector3(),
  camLook: new THREE.Vector3(),
  fov: 50,
  focus: 8,
  focusPoint: new THREE.Vector3(),
  flashX: 0,
  flashY: 0,
  shake: 0,
  pushX: 0,
  pushVel: 0,

  // Shark
  sharkPos: new THREE.Vector3(),
  sharkYaw: 0,
  sharkPitch: 0,
  sharkFreq: 0.6,
  sharkAmp: 1,
  sharkFear: 0,
  sharkVis: 1,
  sharkTwitch: 0,

  // Whale
  whalePos: new THREE.Vector3(),
  whaleYaw: Math.PI,
  whaleVis: 0,

  // Environment
  fogColor: new THREE.Color(),
  domeUp: new THREE.Color(),
  domeDown: new THREE.Color(),
  fogDensity: 0.02,
  sun: 1,
  hemi: 1,
  caustic: 1,
  shafts: 1,
  surface: 1,
  fish: 1,
  key: 0,
  lamp: 0,
  bio: 0,
  snow: 1,
  duck: 1,

  // Set pieces
  silhouette: 0,
  cliffVis: 0,
  cliffMove: 0,
  cliffPhoto: 0,
  sonar: 0,
  sonarPing: 0,
  eyes: 0,
  flash: 0,
  wallVis: 0,
  wallZ: -40,
  finaleVis: 0,
  glow: 0,
  reveal: 0,
  pullBack: 0,
  blackout: 0,
  end: 0,
};

type Listener = (name: string) => void;
const listeners = new Set<Listener>();
export const bus = {
  on(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  emit(name: string) {
    listeners.forEach((fn) => fn(name));
  },
};

