/**
 * The director turns scroll progress + time into one frame of story state (F).
 * Runs on the GSAP ticker so the HUD works even without WebGL.
 */
import { S, F, bus } from './store';
import * as St from './story';
import { clamp, damp, noise1, smootherstep, smoothstep, win, track } from './tracks';

let lastP = 0;
let prevDepth = -1;

const hz = F.fogColor;

// Impulses from one-shot cues.
bus.on((name) => {
  const rm = S.reducedMotion ? 0 : 1;
  switch (name) {
    case 'startle':
      F.sharkTwitch = 1;
      break;
    case 'bolt':
      F.sharkTwitch = 0.85;
      F.shake = Math.max(F.shake, 0.14 * rm);
      break;
    case 'growl':
      F.shake = Math.max(F.shake, 0.08 * rm);
      break;
    case 'growl-cliff':
      F.shake = Math.max(F.shake, 0.16 * rm);
      break;
    case 'thump':
      F.shake = Math.max(F.shake, 0.62 * rm);
      break;
    case 'thump-push':
      F.shake = Math.max(F.shake, 0.48 * rm);
      F.pushVel += 9.5;
      break;
    case 'thump-soft':
      F.shake = Math.max(F.shake, 0.2 * rm);
      F.pushVel += 2.2;
      break;
  }
});

const introOffset = track([
  [0, 1],
  [1, 0],
]);

export function updateDirector(dt: number) {
  const p = S.progress;
  const t = S.time;
  F.p = p;

  // ── Real-world telemetry ────────────────────────────────────────────────
  const depth = St.depthAt(p);
  F.depth = depth;
  F.pressure = 1 + depth / 10;
  F.temp = 1.8 + 20.4 * Math.exp(-depth / 320);
  F.light = 100 * Math.exp(-depth / 43);
  F.zone = St.zoneIndex(depth);

  // ── Water + light ───────────────────────────────────────────────────────
  let fog = St.waterAt(depth, F.domeUp, hz, F.domeDown);
  const cliffClear = win(p, St.P.cliffIn, St.P.cliffOut, 0.014, 0.008);
  const flash = win(p, St.P.flashIn, St.P.flashOut, 0.006, 0.006);
  const finale = smoothstep(0.855, 0.87, p);
  fog = fog * (1 - cliffClear * 0.48) * (1 - flash * 0.35) * (1 - finale * 0.7);
  F.fogDensity = fog;
  F.sun = Math.exp(-depth / 85);
  F.hemi = Math.max(0.014, Math.exp(-depth / 175));
  F.caustic = Math.exp(-depth / 42);
  F.shafts = Math.exp(-depth / 120);
  F.surface = Math.exp(-depth / 65);
  F.fish = 1 - smoothstep(0.14, 0.19, p);
  F.key = St.keyAt(p);
  F.lamp = St.lampAt(p);
  F.bio = St.bioAt(p);
  F.snow = St.snowAt(p);
  F.flash = flash;

  // True dead-silence windows duck the ambient bed all the way to 0.
  let duck = 1;
  for (const [a, b] of St.SILENCE) duck = Math.min(duck, 1 - win(p, a, b, 0.005, 0.003));
  F.duck = duck;

  // ── Rig + flow ──────────────────────────────────────────────────────────
  F.rigSpeed = St.rigSpeedAt(p);
  F.rigX += F.rigSpeed * dt;
  F.rigY = -depth * St.WORLD_PER_METRE;
  if (prevDepth < 0) prevDepth = depth;
  const dDepth = depth - prevDepth;
  prevDepth = depth;
  const targetVel = clamp((dDepth / Math.max(dt, 1e-3)) * 0.05, -7, 7);
  F.flowVel = damp(F.flowVel, -targetVel, 2.2, dt);
  F.flowY += (F.flowVel + (S.reducedMotion ? 0.01 : 0.05)) * dt;

  F.pushX += F.pushVel * dt;
  F.pushVel = damp(F.pushVel, 0, 0.85, dt);
  F.shake = damp(F.shake, 0, 1.7, dt);

  // ── Camera ──────────────────────────────────────────────────────────────
  St.camPosAt(p, F.camPos);
  St.camLookAt(p, F.camLook);
  F.fov = St.fovAt(p);

  // ── Shark ───────────────────────────────────────────────────────────────
  const intro = S.intro;
  const ie = 1 - Math.pow(1 - intro, 3);
  const io = introOffset(ie);
  St.sharkPosAt(p, F.sharkPos);
  F.sharkPos.x += io * -20;
  F.sharkPos.y += io * 0.6;
  F.sharkPos.z += io * -7;
  F.camLook.x += io * -3;

  const fear = St.sharkFearAt(p);
  F.sharkFear = fear;
  F.sharkTwitch = damp(F.sharkTwitch, 0, 2.6, dt);
  const calm = 1 - fear;
  const listenPause = win(p, St.P.stop, St.P.flee, 0.004, 0.003);
  const leaveTension = win(p, St.P.leaveIn, St.P.bolt + 0.003, 0.007, 0.004);
  const rm = S.reducedMotion ? 0 : 1;

  // Gentle cruising wander; uncanny freeze while listening; sharp nervous darting before abandoning the user.
  const driftMask = (1 - listenPause * 0.85) * rm;
  F.sharkPos.y +=
    (Math.sin(t * 0.4) * 0.14 * calm + noise1(t * 2.2) * 0.045 * fear * fear) * driftMask +
    noise1(t * 5.8 + 1.7) * 0.16 * leaveTension * rm;
  F.sharkPos.x += noise1(t * 4.9 + 8.3) * 0.24 * leaveTension * rm;
  F.sharkPos.z += Math.sin(t * 0.27) * 0.18 * calm * driftMask + noise1(t * 4.1 + 2.9) * 0.12 * leaveTension * rm;

  const jitter =
    rm *
    (fear * fear * 0.2 * noise1(t * 1.7 + 4.2) * (1 - listenPause * 0.7) +
      leaveTension * 0.28 * noise1(t * 4.4 + 9.1));
  F.sharkYaw =
    St.sharkYawAt(p) +
    Math.sin(t * 0.3) * 0.055 * calm * driftMask +
    jitter +
    F.sharkTwitch * 0.48;
  F.sharkPitch = St.sharkPitchAt(p) + leaveTension * 0.09 * noise1(t * 5.1 + 3.4) * rm;
  F.sharkFreq = St.sharkFreqAt(p) + F.sharkTwitch * 1.6 + (intro < 1 ? 0.15 : 0);
  F.sharkAmp = St.sharkAmpAt(p);
  F.sharkVis =
    (1 - smoothstep(0.527, 0.531, p)) + smoothstep(0.627, 0.631, p) * (1 - smoothstep(0.689, 0.695, p));

  // ── Whale ───────────────────────────────────────────────────────────────
  St.whalePosAt(p, F.whalePos);
  F.whaleYaw = St.whaleYawAt(p);
  F.whaleVis = win(p, St.P.whaleIn, St.P.whaleOut, 0.01, 0.01) + win(p, 0.4, 0.527, 0.01, 0.004);

  // ── Set pieces ──────────────────────────────────────────────────────────
  F.silhouette = win(p, 0.185, 0.305, 0.02, 0.02);
  F.cliffVis = p > St.P.cliffIn && p < St.P.cliffOut ? 1 : 0;
  F.cliffMove = smoothstep(St.P.cliffMove, St.P.cliffMove + 0.025, p);
  F.cliffPhoto = smoothstep(0.445, 0.475, p);

  F.sonar = win(p, St.P.sonarIn, St.P.sonarOut, 0.006, 0.006);
  let ping = 0;
  for (const pp of St.P.pings) if (p >= pp) ping++;
  F.sonarPing = ping;
  F.eyes = win(p, St.P.eyes, 0.68, 0.012, 0.012);

  F.wallVis = p > 0.69 && p < 0.862 ? 1 : 0;
  F.wallZ = St.wallZAt(p);

  F.finaleVis = p > 0.855 && p < 0.99 ? 1 : 0;
  F.glow = smootherstep(St.P.glow, St.P.glow + 0.015, p);
  F.reveal = St.revealAt(p);
  F.pullBack = smootherstep(St.P.glow, St.P.pullEnd, p);

  const sonarBlack = win(p, 0.525, 0.612, 0.006, 0.004);
  const finalFade = smoothstep(0.962, 0.975, p);
  F.blackout = Math.max(sonarBlack, finalFade);
  F.end = p >= St.P.end ? 1 : 0;

  // ── Cues ────────────────────────────────────────────────────────────────
  if (S.started) {
    for (const [ep, name] of St.EVENTS) if (lastP < ep && p >= ep) bus.emit(name);
  }
  lastP = p;
}
