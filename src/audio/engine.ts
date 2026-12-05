/**
 * Procedural deep-sea sound design. No audio files: every sound is synthesised
 * with the Web Audio API. Created only after a user gesture.
 */
import { F, bus } from '../core/store';

type Ctx = AudioContext;

function noiseBuffer(ctx: Ctx, seconds: number, type: 'white' | 'brown') {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'white') d[i] = w;
      else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
  }
  return buf;
}

function impulse(ctx: Ctx, seconds: number, decay: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    // Gentle stereo decorrelation + soft early onset so huge underwater spaces bloom naturally.
    for (let i = 0; i < len; i++) {
      const k = i / len;
      const onset = Math.min(1, i / (ctx.sampleRate * 0.025));
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, decay) * onset;
    }
  }
  return buf;
}

function createSaturationCurve(drive: number) {
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * 2 - 1;
    curve[i] = Math.tanh(x * drive);
  }
  return curve;
}

function makePanner(ctx: Ctx, initialPan = 0): AudioNode & { pan?: AudioParam } {
  if (typeof ctx.createStereoPanner === 'function') {
    const p = ctx.createStereoPanner();
    p.pan.value = initialPan;
    return p;
  }
  return ctx.createGain();
}

class DeepAudio {
  ctx: Ctx | null = null;
  private master!: GainNode;
  private bed!: GainNode;
  private fx!: GainNode;
  private verb!: GainNode;
  private ambFilter!: BiquadFilterNode;
  private ambGain!: GainNode;
  private surfGain!: GainNode;
  private padGain!: GainNode;
  private droneGain!: GainNode;
  private subRumbleGain!: GainNode;
  private hissGain!: GainNode;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private satCurve!: Float32Array<ArrayBuffer>;
  private softCurve!: Float32Array<ArrayBuffer>;
  private creakTimer = 0;
  private on = false;

  async enable() {
    if (!this.ctx) this.build();
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.on = true;
    this.master.gain.setTargetAtTime(0.92, this.ctx.currentTime, 0.8);
  }

  disable() {
    if (!this.ctx) return;
    this.on = false;
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
  }

  private build() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;

    this.satCurve = createSaturationCurve(2.6);
    this.softCurve = createSaturationCurve(1.65);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.008;
    comp.release.value = 0.22;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(comp);

    // Vast, dark abyssal underwater space.
    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx, 6.2, 2.4);
    const verbLp = ctx.createBiquadFilter();
    verbLp.type = 'lowpass';
    verbLp.frequency.value = 1250;
    const verbHp = ctx.createBiquadFilter();
    verbHp.type = 'highpass';
    verbHp.frequency.value = 26;
    this.verb = ctx.createGain();
    this.verb.gain.value = 0.95;
    this.verb.connect(conv).connect(verbLp).connect(verbHp).connect(this.master);

    // Continuous bed bus: ducks cleanly all the way to dead silence during tension drops.
    this.bed = ctx.createGain();
    this.bed.gain.value = 1;
    this.bed.connect(this.master);

    // One-shot cinematic cues stay at full headroom so reveals erupt out of silence.
    this.fx = ctx.createGain();
    this.fx.gain.value = 1;
    this.fx.connect(this.master);

    this.brown = noiseBuffer(ctx, 6, 'brown');
    this.white = noiseBuffer(ctx, 3, 'white');

    // Ambience: muffled ocean water mass.
    const amb = ctx.createBufferSource();
    amb.buffer = this.brown;
    amb.loop = true;
    this.ambFilter = ctx.createBiquadFilter();
    this.ambFilter.type = 'lowpass';
    this.ambFilter.frequency.value = 900;
    this.ambGain = ctx.createGain();
    this.ambGain.gain.value = 0.48;
    amb.connect(this.ambFilter).connect(this.ambGain).connect(this.bed);
    amb.start();

    // Deep hydrophone sub-bass water pressure rumble (45–88 Hz resonant bed).
    const subNoise = ctx.createBufferSource();
    subNoise.buffer = this.brown;
    subNoise.loop = true;
    const subLp = ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.value = 72;
    subLp.Q.value = 2.4;
    this.subRumbleGain = ctx.createGain();
    this.subRumbleGain.gain.value = 0;
    subNoise.connect(subLp).connect(this.subRumbleGain).connect(this.bed);
    subNoise.start();

    // Surface wash, slow swells.
    const surf = ctx.createBufferSource();
    surf.buffer = this.white;
    surf.loop = true;
    const surfBp = ctx.createBiquadFilter();
    surfBp.type = 'bandpass';
    surfBp.frequency.value = 520;
    surfBp.Q.value = 0.7;
    const swell = ctx.createGain();
    swell.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.35;
    lfo.connect(lfoAmt).connect(swell.gain);
    lfo.start();
    this.surfGain = ctx.createGain();
    this.surfGain.gain.value = 0.12;
    surf.connect(surfBp).connect(swell).connect(this.surfGain).connect(this.bed);
    surf.start();

    // Beauty pad near the surface (D minor add9), fades gently by 300 m.
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0;
    const padLp = ctx.createBiquadFilter();
    padLp.type = 'lowpass';
    padLp.frequency.value = 1100;
    padLp.connect(this.padGain);
    this.padGain.connect(this.bed);
    this.padGain.connect(this.verb);
    [146.83, 220.0, 329.63, 349.23].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = 0.045;
      const trem = ctx.createOscillator();
      trem.frequency.value = 0.07 + i * 0.03;
      const tg = ctx.createGain();
      tg.gain.value = 0.025;
      trem.connect(tg).connect(g.gain);
      trem.start();
      o.connect(g).connect(padLp);
      o.start();
    });

    // Sub-bass abyssal pressure resonance: slow beating infrasonic cluster + breathing filter.
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    const droneLp = ctx.createBiquadFilter();
    droneLp.type = 'lowpass';
    droneLp.frequency.value = 105;
    droneLp.Q.value = 1.6;
    const droneBreath = ctx.createOscillator();
    droneBreath.frequency.value = 0.055;
    const droneBreathAmt = ctx.createGain();
    droneBreathAmt.gain.value = 34;
    droneBreath.connect(droneBreathAmt).connect(droneLp.frequency);
    droneBreath.start();
    droneLp.connect(this.droneGain).connect(this.bed);

    [
      { f: 24.5, type: 'sine' as OscillatorType, amp: 0.56 },
      { f: 36.7, type: 'sine' as OscillatorType, amp: 0.36 },
      { f: 37.15, type: 'sine' as OscillatorType, amp: 0.34 },
      { f: 55.0, type: 'triangle' as OscillatorType, amp: 0.16 },
    ].forEach(({ f, type, amp }) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g).connect(droneLp);
      o.start();
    });

    // Subtle high-pressure submersible hull hiss in the deep.
    const hiss = ctx.createBufferSource();
    hiss.buffer = this.white;
    hiss.loop = true;
    const hissBp = ctx.createBiquadFilter();
    hissBp.type = 'bandpass';
    hissBp.frequency.value = 2400;
    hissBp.Q.value = 0.5;
    this.hissGain = ctx.createGain();
    this.hissGain.gain.value = 0;
    hiss.connect(hissBp).connect(this.hissGain).connect(this.bed);
    hiss.start();

    bus.on((name) => this.cue(name));
  }

  /** Continuous mix, called every frame. */
  update(dt: number) {
    const ctx = this.ctx;
    if (!ctx || !this.on) return;
    const now = ctx.currentTime;
    const d = F.depth;
    const duck = F.duck;
    const tc = 0.35;
    const deep = Math.min(1, d / 2600);
    const trench = Math.min(1, Math.max(0, (d - 1200) / 7000));

    // True dead-silence tension drops: fast, clean vacuum pull-down on the entire ambient bed.
    const bedTarget = Math.max(0.0004, duck * (1 - F.end * 0.72));
    const bedTc = duck < 0.25 ? 0.16 : 0.42;
    this.bed.gain.setTargetAtTime(bedTarget, now, bedTc);

    this.ambFilter.frequency.setTargetAtTime(135 + 880 * Math.exp(-d / 380), now, tc);
    this.ambGain.gain.setTargetAtTime(0.42 + 0.24 * deep, now, tc);
    this.subRumbleGain.gain.setTargetAtTime(0.12 * deep + 0.34 * trench, now, tc);
    this.surfGain.gain.setTargetAtTime(0.16 * Math.exp(-d / 55), now, tc);
    this.padGain.gain.setTargetAtTime(0.92 * Math.exp(-d / 115) * duck, now, tc);
    this.droneGain.gain.setTargetAtTime(Math.min(0.68, d / 1950), now, tc);
    this.hissGain.gain.setTargetAtTime(Math.min(0.026, d / 240000), now, tc);

    // Eerie muffled hull creaks below 1,800 m — strictly suppressed during silence drops.
    if (d > 1800 && duck > 0.75 && F.end < 1) {
      this.creakTimer -= dt;
      if (this.creakTimer <= 0) {
        this.creakTimer = 6.5 + Math.random() * 8.5;
        this.creak();
      }
    }
  }

  private env(g: GainNode, t: number, peak: number, attack: number, release: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  }

  private cue(name: string) {
    if (!this.ctx || !this.on) return;
    switch (name) {
      case 'whale-far':
        return this.whale(0.2, 0.7, -0.55, 0.25, false);
      case 'whale-near':
        return this.whale(0.38, 0.95, 0.65, -0.45, true);
      case 'lamps':
        return this.click();
      case 'distant':
        return this.growl(0.32, 4.2, 46, -0.35);
      case 'growl':
        return this.growl(0.95, 6.4, 38, 0.25);
      case 'growl-cliff':
        return this.growl(1.08, 8.6, 31, 0.0);
      case 'swoosh':
        return this.swoosh(0.58, 0.55);
      case 'bolt':
        return this.swoosh(0.92, 0.75);
      case 'ping':
        return this.ping();
      case 'thump':
        return this.thump(1.05, false);
      case 'thump-push':
        return this.thump(1.12, true);
      case 'thump-soft':
        return this.thump(0.5, false);
      case 'glow':
        return this.shimmer();
    }
  }

  /** Haunting underwater whale vocalization with Doppler pitch/filter drift, stereo sweep & reverb. */
  private whale(level: number, wet: number, panFrom: number, panTo: number, withClicks: boolean) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const dur = 5.6;

    // Slight downward Doppler shift across the pass.
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(212, t);
    o1.frequency.exponentialRampToValueAtTime(126, t + 1.8);
    o1.frequency.exponentialRampToValueAtTime(174, t + 3.1);
    o1.frequency.exponentialRampToValueAtTime(84, t + dur);

    // Organic vocal vibrato.
    const vib = ctx.createOscillator();
    vib.frequency.setValueAtTime(4.8, t);
    vib.frequency.linearRampToValueAtTime(3.2, t + dur);
    const vg = ctx.createGain();
    vg.gain.value = 3.5;
    vib.connect(vg).connect(o1.frequency);

    // Second & soft third harmonic partials for biological resonance.
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(424, t);
    o2.frequency.exponentialRampToValueAtTime(252, t + 1.8);
    o2.frequency.exponentialRampToValueAtTime(348, t + 3.1);
    o2.frequency.exponentialRampToValueAtTime(168, t + dur);
    const o2g = ctx.createGain();
    o2g.gain.value = 0.22;

    const o3 = ctx.createOscillator();
    o3.type = 'sine';
    o3.frequency.setValueAtTime(636, t);
    o3.frequency.exponentialRampToValueAtTime(378, t + 1.8);
    o3.frequency.exponentialRampToValueAtTime(522, t + 3.1);
    o3.frequency.exponentialRampToValueAtTime(252, t + dur);
    const o3g = ctx.createGain();
    o3g.gain.value = 0.06;

    // Breathy underwater vocal formant.
    const breath = ctx.createBufferSource();
    breath.buffer = this.white;
    breath.loop = true;
    const breathBp = ctx.createBiquadFilter();
    breathBp.type = 'bandpass';
    breathBp.Q.value = 6.5;
    breathBp.frequency.setValueAtTime(360, t);
    breathBp.frequency.exponentialRampToValueAtTime(180, t + dur);
    const breathG = ctx.createGain();
    breathG.gain.value = 0.07;

    // Water absorption lowpass swells open at closest approach, then muffles as whale recedes.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, t);
    lp.frequency.exponentialRampToValueAtTime(withClicks ? 880 : 540, t + 2.3);
    lp.frequency.exponentialRampToValueAtTime(220, t + dur);
    lp.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 1.05);
    g.gain.setValueAtTime(level * 0.92, t + 3.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    const panner = makePanner(ctx, panFrom);
    if (panner.pan) {
      panner.pan.setValueAtTime(panFrom, t);
      panner.pan.linearRampToValueAtTime(panTo, t + dur);
    }

    // Subtle canyon reflection delay.
    const echo = ctx.createDelay(2.0);
    echo.delayTime.value = 0.82;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 420;
    const echoG = ctx.createGain();
    echoG.gain.value = 0.34;

    o1.connect(lp);
    o2.connect(o2g).connect(lp);
    o3.connect(o3g).connect(lp);
    breath.connect(breathBp).connect(breathG).connect(lp);
    lp.connect(g).connect(panner);
    panner.connect(this.fx);
    panner.connect(echo).connect(echoLp).connect(echoG).connect(this.verb);

    const send = ctx.createGain();
    send.gain.value = wet;
    panner.connect(send).connect(this.verb);

    [o1, o2, o3, vib, breath].forEach((n) => {
      n.start(t);
      n.stop(t + dur + 0.15);
    });

    // Sparse muffled sperm-whale echolocation codas when passing nearby.
    if (withClicks) {
      const clickOffsets = [0.6, 1.35, 2.05, 2.85, 3.7];
      clickOffsets.forEach((off, idx) => {
        const ct = t + off;
        const src = ctx.createBufferSource();
        src.buffer = this.white;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1450 + idx * 90;
        bp.Q.value = 4.5;
        const cg = ctx.createGain();
        this.env(cg, ct, 0.085, 0.002, 0.045);
        src.connect(bp).connect(cg);
        cg.connect(panner);
        const cSend = ctx.createGain();
        cSend.gain.value = 0.85;
        cg.connect(cSend).connect(this.verb);
        src.start(ct);
        src.stop(ct + 0.12);
      });
    }
  }

  /** Submersible relay switch & ballast thump when floodlights engage. */
  private click() {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2900;
    bp.Q.value = 2.4;
    const g = ctx.createGain();
    this.env(g, t, 0.24, 0.002, 0.055);
    src.connect(bp).connect(g).connect(this.fx);
    src.start(t);
    src.stop(t + 0.16);

    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(118, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.18);
    const og = ctx.createGain();
    this.env(og, t, 0.32, 0.004, 0.22);
    o.connect(og).connect(this.fx);
    o.start(t);
    o.stop(t + 0.32);
  }

  /** Distant leviathan infrasonic groan & water-column displacement. */
  private growl(level: number, dur: number, base: number, panVal: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(68, t);
    lp.frequency.exponentialRampToValueAtTime(190, t + dur * 0.38);
    lp.frequency.exponentialRampToValueAtTime(52, t + dur);
    lp.Q.value = 4.2;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.softCurve;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + dur * 0.32);
    g.gain.setValueAtTime(level * 0.85, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    // Detuned dual sawtooths for menacing cavernous beating.
    const sawA = ctx.createOscillator();
    sawA.type = 'sawtooth';
    sawA.frequency.setValueAtTime(base, t);
    sawA.frequency.exponentialRampToValueAtTime(base * 0.68, t + dur);

    const sawB = ctx.createOscillator();
    sawB.type = 'sawtooth';
    sawB.frequency.setValueAtTime(base * 1.014, t);
    sawB.frequency.exponentialRampToValueAtTime(base * 0.695, t + dur);
    const sawBG = ctx.createGain();
    sawBG.gain.value = 0.72;

    // Deep chest-felt infrasonic sub-fundamental.
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(base * 0.5, t);
    sub.frequency.exponentialRampToValueAtTime(Math.max(16, base * 0.34), t + dur);
    const subG = ctx.createGain();
    subG.gain.value = 1.35;

    // Millions of tons of displaced deep water.
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.brown;
    rumble.loop = true;
    const rbp = ctx.createBiquadFilter();
    rbp.type = 'bandpass';
    rbp.frequency.setValueAtTime(95, t);
    rbp.frequency.exponentialRampToValueAtTime(55, t + dur);
    rbp.Q.value = 1.2;
    const rg = ctx.createGain();
    rg.gain.value = 0.85;

    const panner = makePanner(ctx, panVal);

    // Distant abyssal reflection bounce.
    const bounce = ctx.createDelay(1.5);
    bounce.delayTime.value = 0.68;
    const bounceLp = ctx.createBiquadFilter();
    bounceLp.type = 'lowpass';
    bounceLp.frequency.value = 95;
    const bounceG = ctx.createGain();
    bounceG.gain.value = 0.42;

    sawA.connect(shaper);
    sawB.connect(sawBG).connect(shaper);
    shaper.connect(lp);
    sub.connect(subG).connect(lp);
    rumble.connect(rbp).connect(rg).connect(lp);

    lp.connect(g).connect(panner);
    panner.connect(this.fx);
    panner.connect(bounce).connect(bounceLp).connect(bounceG).connect(this.verb);

    const send = ctx.createGain();
    send.gain.value = 1.35;
    panner.connect(send).connect(this.verb);

    [sawA, sawB, sub, rumble].forEach((n) => {
      n.start(t);
      n.stop(t + dur + 0.2);
    });
  }

  /** Shark sudden flee/bolt: heavy caudal tail-thump + stereo hydrodynamic rush. */
  private swoosh(level: number, panEnd: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const panner = makePanner(ctx, 0);
    if (panner.pan) {
      panner.pan.setValueAtTime(0, t);
      panner.pan.linearRampToValueAtTime(panEnd, t + 1.05);
    }

    // Hydrodynamic turbulent wake.
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(760, t);
    bp.frequency.exponentialRampToValueAtTime(130, t + 0.95);
    const g = ctx.createGain();
    this.env(g, t, level * 0.68, 0.055, 0.98);
    src.connect(bp).connect(g).connect(panner);

    // Caudal fin displacement thud.
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(64, t);
    thud.frequency.exponentialRampToValueAtTime(30, t + 0.24);
    const tg = ctx.createGain();
    this.env(tg, t, level * 0.55, 0.008, 0.28);
    thud.connect(tg).connect(panner);

    panner.connect(this.fx);
    const send = ctx.createGain();
    send.gain.value = 0.5;
    panner.connect(send).connect(this.verb);

    src.start(t);
    src.stop(t + 1.25);
    thud.start(t);
    thud.stop(t + 0.4);
  }

  /** Crisp resonant active naval sonar ping with authentic multi-tap underwater decay echo. */
  private ping() {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    // Primary resonant metallic carrier (E6 = 1318.5 Hz) + delicate upper shimmer.
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1318.5, t);
    o.frequency.linearRampToValueAtTime(1314.0, t + 1.7);

    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = 2637.0;
    const o2g = ctx.createGain();
    this.env(o2g, t, 0.055, 0.002, 0.22);

    // Crisp transducer attack impulse.
    const clk = ctx.createBufferSource();
    clk.buffer = this.white;
    const clkBp = ctx.createBiquadFilter();
    clkBp.type = 'bandpass';
    clkBp.frequency.value = 3400;
    clkBp.Q.value = 3.0;
    const clkG = ctx.createGain();
    this.env(clkG, t, 0.14, 0.001, 0.014);

    const g = ctx.createGain();
    this.env(g, t, 0.34, 0.003, 1.55);

    // Dual-tap stereo underwater bathymetric echo with progressive high-frequency absorption.
    const dL = ctx.createDelay(2.0);
    dL.delayTime.value = 0.39;
    const lpL = ctx.createBiquadFilter();
    lpL.type = 'lowpass';
    lpL.frequency.value = 1550;
    const fbL = ctx.createGain();
    fbL.gain.setValueAtTime(0.36, t);
    fbL.gain.setTargetAtTime(0.0001, t + 2.8, 0.45);
    const panL = makePanner(ctx, -0.42);

    const dR = ctx.createDelay(2.0);
    dR.delayTime.value = 0.72;
    const lpR = ctx.createBiquadFilter();
    lpR.type = 'lowpass';
    lpR.frequency.value = 1050;
    const fbR = ctx.createGain();
    fbR.gain.setValueAtTime(0.28, t);
    fbR.gain.setTargetAtTime(0.0001, t + 3.0, 0.5);
    const panR = makePanner(ctx, 0.45);

    o.connect(g);
    o2.connect(o2g).connect(this.fx);
    clk.connect(clkBp).connect(clkG).connect(this.fx);
    g.connect(this.fx);

    g.connect(dL);
    dL.connect(lpL).connect(fbL).connect(dL);
    lpL.connect(panL).connect(this.fx);

    g.connect(dR);
    dR.connect(lpR).connect(fbR).connect(dR);
    lpR.connect(panR).connect(this.fx);

    const send = ctx.createGain();
    send.gain.value = 0.78;
    g.connect(send).connect(this.verb);

    o.start(t);
    o.stop(t + 1.85);
    o2.start(t);
    o2.stop(t + 0.35);
    clk.start(t);
    clk.stop(t + 0.05);
  }

  /** Visceral chest-rattling abyssal THUMP (+ sideways current surge on THUMP 2). */
  private thump(level: number, withPush: boolean) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    // Massive sub-bass impact drop.
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(84, t);
    o.frequency.exponentialRampToValueAtTime(22, t + 0.52);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.satCurve;

    const g = ctx.createGain();
    this.env(g, t, 0.98 * level, 0.01, 1.85);

    // Hydrodynamic shockwave burst.
    const n = ctx.createBufferSource();
    n.buffer = this.brown;
    const nlp = ctx.createBiquadFilter();
    nlp.type = 'lowpass';
    nlp.frequency.setValueAtTime(165, t);
    nlp.frequency.exponentialRampToValueAtTime(48, t + 0.65);
    const ng = ctx.createGain();
    this.env(ng, t, 0.85 * level, 0.012, 0.68);

    // Distant trench-wall sub reflection.
    const echo = ctx.createDelay(1.2);
    echo.delayTime.value = 0.54;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 85;
    const echoG = ctx.createGain();
    echoG.gain.value = 0.28 * level;

    o.connect(shaper).connect(g);
    g.connect(this.fx);
    g.connect(echo).connect(echoLp).connect(echoG).connect(this.fx);
    n.connect(nlp).connect(ng).connect(this.fx);

    const send = ctx.createGain();
    send.gain.value = 1.05;
    g.connect(send).connect(this.verb);

    o.start(t);
    o.stop(t + 2.1);
    n.start(t);
    n.stop(t + 0.85);

    // THUMP 2: heavy sideways hydrodynamic water surge sweeping past the hull.
    if (withPush) {
      const surge = ctx.createBufferSource();
      surge.buffer = this.brown;
      surge.loop = true;
      const sBp = ctx.createBiquadFilter();
      sBp.type = 'bandpass';
      sBp.Q.value = 0.85;
      sBp.frequency.setValueAtTime(110, t + 0.08);
      sBp.frequency.exponentialRampToValueAtTime(340, t + 0.55);
      sBp.frequency.exponentialRampToValueAtTime(90, t + 2.2);
      const sg = ctx.createGain();
      this.env(sg, t + 0.08, 0.62 * level, 0.25, 2.0);
      const sPan = makePanner(ctx, -0.75);
      if (sPan.pan) {
        sPan.pan.setValueAtTime(-0.75, t + 0.08);
        sPan.pan.linearRampToValueAtTime(0.8, t + 2.1);
      }
      surge.connect(sBp).connect(sg).connect(sPan);
      sPan.connect(this.fx);
      const sSend = ctx.createGain();
      sSend.gain.value = 0.65;
      sPan.connect(sSend).connect(this.verb);
      surge.start(t + 0.08);
      surge.stop(t + 2.5);
    }
  }

  /** Ethereal finale bioluminescence bloom: reverent, vast, otherworldly awe. */
  private shimmer() {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const notes = [
      { f: 110.0, amp: 0.032, atk: 2.2, type: 'sine' as OscillatorType },
      { f: 164.81, amp: 0.022, atk: 2.6, type: 'sine' as OscillatorType },
      { f: 659.25, amp: 0.012, atk: 2.4, type: 'sine' as OscillatorType },
      { f: 1318.5, amp: 0.013, atk: 2.8, type: 'sine' as OscillatorType },
      { f: 1567.98, amp: 0.011, atk: 3.3, type: 'sine' as OscillatorType },
      { f: 1975.53, amp: 0.009, atk: 3.8, type: 'sine' as OscillatorType },
    ];
    notes.forEach(({ f, amp, atk, type }) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 9.2);
      o.connect(g).connect(this.verb);
      o.start(t);
      o.stop(t + 9.5);
    });
  }

  /** Eerie muffled submersible pressure creak: multi-resonant strain + spatial reverb. */
  private creak() {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pan = makePanner(ctx, (Math.random() - 0.5) * 1.4);

    // Two asynchronous high-Q metallic/composite hull strain bands.
    const f0 = 220 + Math.random() * 190;
    const dur = 1.25 + Math.random() * 0.7;
    [
      { freq: f0, endMul: 0.58, q: 16, peak: 0.17, delay: 0 },
      { freq: f0 * 1.47, endMul: 0.66, q: 20, peak: 0.1, delay: 0.18 },
    ].forEach(({ freq, endMul, q, peak, delay }) => {
      const st = t + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = q;
      bp.frequency.setValueAtTime(freq, st);
      bp.frequency.exponentialRampToValueAtTime(freq * endMul, st + dur);
      const g = ctx.createGain();
      this.env(g, st, peak, 0.28, dur);
      src.connect(bp).connect(g).connect(pan);
      src.start(st);
      src.stop(st + dur + 0.35);
    });

    // Subtle muffled structural hull knock.
    const knock = ctx.createOscillator();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(145 + Math.random() * 50, t + 0.05);
    knock.frequency.exponentialRampToValueAtTime(58, t + 0.22);
    const kg = ctx.createGain();
    this.env(kg, t + 0.05, 0.075, 0.006, 0.22);
    knock.connect(kg).connect(pan);
    knock.start(t + 0.05);
    knock.stop(t + 0.32);

    pan.connect(this.fx);
    const send = ctx.createGain();
    send.gain.value = 0.85;
    pan.connect(send).connect(this.verb);
  }
}

export const audio = new DeepAudio();
