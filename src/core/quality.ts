import { S, type Quality } from './store';

export function detectWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function detectQuality(): Quality {
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || window.innerWidth < 760;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (mobile) return 'low';
  if (cores <= 4) return 'medium';
  return 'high';
}

export const QUALITY = {
  low: { dpr: [0.75, 1] as [number, number], particles: 1800, fish: 70, post: false, dof: false, bodySeg: 0.6 },
  medium: { dpr: [1, 1.25] as [number, number], particles: 4200, fish: 160, post: true, dof: false, bodySeg: 0.8 },
  high: { dpr: [1, 1.75] as [number, number], particles: 8500, fish: 260, post: true, dof: true, bodySeg: 1 },
};

export function initEnvironmentFlags() {
  S.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  S.webgl = detectWebGL();
  S.quality = detectQuality();
}

