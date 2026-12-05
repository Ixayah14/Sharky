/**
 * Scroll engine: Lenis smooth scroll → GSAP ScrollTrigger scrub → S.progress.
 * One GSAP ticker drives Lenis, the director and every HUD subscriber.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { S } from './store';
import { updateDirector } from './director';

gsap.registerPlugin(ScrollTrigger);

type Tick = (dt: number) => void;
const subs = new Set<Tick>();
export function onTick(fn: Tick) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

let lenis: Lenis | null = null;
let last = performance.now();

export function initScroll(trackEl: HTMLElement) {
  const reduced = S.reducedMotion;
  lenis = new Lenis({
    lerp: reduced ? 1 : 0.07,
    smoothWheel: !reduced,
    wheelMultiplier: 0.85,
    touchMultiplier: 1.3,
  });
  lenis.on('scroll', ScrollTrigger.update);
  lenis.stop();

  const proxy = { p: 0 };
  const tween = gsap.to(proxy, {
    p: 1,
    ease: 'none',
    scrollTrigger: {
      trigger: trackEl,
      start: 'top top',
      end: 'bottom bottom',
      scrub: reduced ? true : 1.4,
    },
    onUpdate: () => {
      S.progress = proxy.p;
    },
  });

  const tick = (time: number) => {
    lenis?.raf(time * 1000);
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    S.time += dt;
    updateDirector(dt);
    subs.forEach((fn) => fn(dt));
  };
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  return () => {
    gsap.ticker.remove(tick);
    tween.scrollTrigger?.kill();
    tween.kill();
    lenis?.destroy();
    lenis = null;
  };
}

export function unlockScroll() {
  lenis?.start();
}

export function restartDescent() {
  lenis?.scrollTo(0, { immediate: true, force: true });
  window.scrollTo(0, 0);
  S.progress = 0;
  ScrollTrigger.update();
}

