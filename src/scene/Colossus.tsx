import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { F, S } from '../core/store';
import { damp, smoothstep } from '../core/tracks';
import { LIGHT_GLSL, NOISE_GLSL, U } from './uniforms';

/**
 * The colossal creatures. Never a whole animal: only a patch of curved,
 * displaced skin far larger than the frame. One Nyquist-filtered tangent-space
 * shader serves the moving "cliff", the flashlight wall, and the finale body.
 */

function buildArc(L: number, a0: number, a1: number, ns: number, na: number) {
  const sa = new Float32Array((ns + 1) * (na + 1) * 2);
  const pos = new Float32Array((ns + 1) * (na + 1) * 3);
  const idx: number[] = [];
  let k = 0;
  for (let i = 0; i <= ns; i++) {
    const s = -L / 2 + (i / ns) * L;
    for (let j = 0; j <= na; j++) {
      const a = a0 + (j / na) * (a1 - a0);
      sa[k * 2] = s;
      sa[k * 2 + 1] = a;
      pos[k * 3] = s;
      k++;
    }
  }
  for (let i = 0; i < ns; i++) {
    for (let j = 0; j < na; j++) {
      const a = i * (na + 1) + j;
      const b = a + 1;
      const c = a + (na + 1);
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSA', new THREE.BufferAttribute(sa, 2));
  g.setIndex(idx);
  return g;
}

type SkinOpts = {
  R: number;
  big: number;
  bigFreq: number;
  scale: number;
  bump: number;
  rock: number;
  segment: number;
  bands: number;
  rim: number;
  rimCol: string;
  fogScale: number;
  albA: string;
  albB: string;
};

function createSkin(o: SkinOpts) {
  const own = {
    uR: { value: o.R },
    uSlide: { value: 0 },
    uRoll: { value: 0 },
    uBig: { value: o.big },
    uBigFreq: { value: o.bigFreq },
    uBreath: { value: 0 },
    uRock: { value: o.rock },
    uSegment: { value: o.segment },
    uScale: { value: o.scale },
    uBump: { value: o.bump },
    uPhoto: { value: 0 },
    uPhotoBands: { value: o.bands },
    uPhotoCol: { value: new THREE.Color('#5eead4') },
    uReveal: { value: -1 },
    uRevealOrigin: { value: new THREE.Vector3() },
    uRim: { value: o.rim },
    uRimCol: { value: new THREE.Color(o.rimCol) },
    uFogScale: { value: o.fogScale },
    uBright: { value: 1 },
    uEyePos: { value: new THREE.Vector3(0, -9999, 0) },
    uEyeLocal: { value: new THREE.Vector3(0, -9999, 0) },
    uEyeR: { value: 0 },
    uAlbA: { value: new THREE.Color(o.albA) },
    uAlbB: { value: new THREE.Color(o.albB) },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...U, ...own },
    vertexShader: /* glsl */ `
      attribute vec2 aSA;
      uniform float uR; uniform float uSlide; uniform float uRoll; uniform float uBig; uniform float uBigFreq;
      uniform float uBreath; uniform float uTime; uniform float uSegment;
      uniform vec3 uEyeLocal; uniform float uEyeR;
      varying vec3 vW; varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec2 vST; varying float vSeg;
      ${NOISE_GLSL}

      float fastFbm(vec2 p){
        return snoise(p) * 0.65 + snoise(p * 2.05 + vec2(13.1, 7.4)) * 0.35;
      }
      float fastRidged(vec2 p){
        float n1 = 1.0 - abs(snoise(p));
        float n2 = 1.0 - abs(snoise(p * 2.07 + vec2(17.3, 9.1)));
        return n1 * n1 * 0.65 + n2 * n2 * 0.35;
      }

      float bodyH(float s, float a, vec2 st, out float segOut){
        float h = fastFbm(st * uBigFreq);
        h += 0.42 * fastRidged(st * vec2(uBigFreq * 0.65, uBigFreq * 1.9));
        // Monumental segmented anatomical ribs & dorsal ridges for colossal silhouette scale
        float seg = 0.0;
        if (uSegment > 0.001) {
          float warp = snoise(st * 0.018) * 2.2;
          float rib = pow(0.5 + 0.5 * sin(st.x * 0.165 + warp), 2.3);
          float plates = fastRidged(st * vec2(0.022, 0.055) + warp * 0.15);
          seg = rib * 0.68 + plates * 0.52;
          h += seg * uSegment * 1.55;
        }
        segOut = seg;
        float disp = h * uBig;

        // Deterministic 3D orbital socket & heavy overhanging brow ridge around the eye
        if (uEyeR > 0.0) {
          vec2 eDiff = vec2(s - uEyeLocal.x, cos(a) * uR - uEyeLocal.y);
          vec2 eEll = eDiff * vec2(0.84, 1.18);
          float de = length(eEll);
          // Smoothly calm sliding background waves near the socket so it never buries the eye
          float bgMask = smoothstep(uEyeR * 0.92, uEyeR * 2.75, de);
          disp *= bgMask;
          // Thick muscular overhanging brow (heavier on top) + deep concave orbital pit
          float browBias = 1.0 + smoothstep(-uEyeR * 0.35, uEyeR * 1.1, eDiff.y) * 0.42;
          float collar = 0.78 * browBias * exp(-pow((de - uEyeR * 1.18) / (uEyeR * 0.42), 2.0));
          float outerFold = 0.24 * exp(-pow((de - uEyeR * 1.85) / (uEyeR * 0.38), 2.0));
          float pit = -1.22 * smoothstep(uEyeR * 1.04, uEyeR * 0.52, de);
          disp += collar + outerFold + pit;
        }
        return disp;
      }

      vec3 P(float s, float a, float h){ float r = uR + h; return vec3(s, cos(a) * r, sin(a) * r); }

      void main(){
        float s = aSA.x; float a = aSA.y;
        vec2 st = vec2(s + uSlide, (a + uRoll) * uR);
        float breath = uBreath * sin(uTime * 0.30 + st.x * 0.015);
        float seg0, seg1, seg2;
        float h0 = bodyH(s, a, st, seg0) + breath;
        float e = uEyeR > 0.0 ? 0.32 : 0.85;
        float h1 = bodyH(s + e, a, st + vec2(e, 0.0), seg1) + breath;
        float h2 = bodyH(s, a + e / uR, st + vec2(0.0, e), seg2) + breath;

        vec3 p0 = P(s, a, h0);
        vec3 p1 = P(s + e, a, h1);
        vec3 p2 = P(s, a + e / uR, h2);
        vec3 tLoc = p1 - p0;
        vec3 bLoc = p2 - p0;
        vec3 nLoc = normalize(cross(tLoc, bLoc));
        if (dot(nLoc, vec3(0.0, cos(a), sin(a))) < 0.0) nLoc = -nLoc;

        vST = st;
        vSeg = seg0;
        vec4 w = modelMatrix * vec4(p0, 1.0);
        vW = w.xyz;
        mat3 nm = mat3(modelMatrix);
        vN = normalize(nm * nLoc);
        vT = normalize(nm * tLoc);
        vB = normalize(cross(vN, vT));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uFogColor; uniform float uFogDensity; uniform vec3 uCamPos;
      uniform vec3 uKeyDir; uniform vec3 uKeyColor; uniform float uKey; uniform float uAmbient;
      uniform vec3 uLampPos; uniform vec3 uLampDir; uniform float uLamp;
      uniform vec3 uFlashPos; uniform vec3 uFlashDir; uniform float uFlash;
      uniform vec3 uGlowPos; uniform float uGlow;
      uniform float uRock; uniform float uSegment; uniform float uScale; uniform float uBump;
      uniform float uPhoto; uniform float uPhotoBands; uniform vec3 uPhotoCol;
      uniform float uReveal; uniform vec3 uRevealOrigin; uniform float uRim; uniform vec3 uRimCol;
      uniform float uFogScale; uniform float uBright;
      uniform vec3 uEyePos; uniform float uEyeR; uniform vec3 uAlbA; uniform vec3 uAlbB;
      varying vec3 vW; varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec2 vST; varying float vSeg;
      ${NOISE_GLSL}
      ${LIGHT_GLSL}

      // Fast Nyquist-filtered organic deep-sea hide (domain warp shared across tangent taps)
      float fineSkin(vec2 p, vec2 warp, float wMacro, float wMeso, float wFine, float eyeDist, out float crevOut){
        float r1 = 1.0 - abs(snoise(p * vec2(0.24, 0.68) + warp));
        float folds = r1 * r1 * wMacro;

        float striations = 0.0;
        if (wMeso > 0.01) {
          float r2 = 1.0 - abs(snoise(p * vec2(0.58, 1.65) + warp * 1.2));
          striations = r2 * r2 * wMeso;
        }

        float plates = folds;
        if (uRock > 0.01) {
          float rp = 1.0 - abs(snoise(p * vec2(0.16, 0.34) + warp * 0.5));
          plates = (rp * rp * 0.78 + snoise(p * 0.42) * 0.25) * wMacro;
        }

        float pores = 0.0;
        if (wFine > 0.01) {
          pores = (snoise(p * 2.6 + warp * 0.35) * 0.14 + snoise(p * 5.2) * 0.06) * wFine;
        }

        float hide = folds * 0.64 + striations * 0.34 + pores;
        float armored = plates * 0.78 + folds * 0.25 + pores * 0.5;
        float h = mix(hide, armored, uRock);

        // Concentric wrinkled eyelid/orbital skin folds wrapping around the colossal eye
        if (uEyeR > 0.0) {
          float ringEnv = exp(-pow((eyeDist - uEyeR * 1.38) / (uEyeR * 0.78), 2.0));
          float ringFreq = sin(eyeDist * 5.6 + snoise(p * 0.7) * 1.4);
          h += ringFreq * 0.32 * ringEnv * wMeso;
        }

        crevOut = clamp(mix(0.35, 1.0, smoothstep(0.10, 0.88, h)), 0.0, 1.0);
        return h;
      }

      void main(){
        float d = length(vW - uCamPos);
        vec3 V = (uCamPos - vW) / max(d, 0.001);
        vec3 N = normalize(vN);
        vec3 T = normalize(vT);
        vec3 B = normalize(vB);

        // Screen-space texture footprint for clean Nyquist anti-aliasing (zero distance static!)
        float fp = max(length(dFdx(vST)), length(dFdy(vST)));
        float fpScaled = fp * uScale;
        float wMacro = smoothstep(3.6, 0.45, fpScaled);
        float wMeso  = smoothstep(1.35, 0.16, fpScaled);
        float wFine  = smoothstep(0.32, 0.04, fpScaled);
        float eps = clamp(fp * 0.65, 0.02, 0.45);

        float eyeDist = 999.0;
        if (uEyeR > 0.0) {
          vec3 eOff = vW - uEyePos;
          eyeDist = length(vec2(eOff.x * 0.84, eOff.y * 1.18));
        }

        vec2 pBase = vST * uScale;
        vec2 warp = vec2(snoise(pBase * 0.20), snoise(pBase * 0.20 + vec2(11.7, 5.3))) * 0.76;
        float epsP = eps * uScale;

        float crev, cTmp;
        float h0 = fineSkin(pBase, warp, wMacro, wMeso, wFine, eyeDist, crev);
        float hx = fineSkin(pBase + vec2(epsP, 0.0), warp, wMacro, wMeso, wFine, eyeDist, cTmp);
        float hy = fineSkin(pBase + vec2(0.0, epsP), warp, wMacro, wMeso, wFine, eyeDist, cTmp);

        float dhx = clamp((hx - h0) / eps, -3.2, 3.2);
        float dhy = clamp((hy - h0) / eps, -3.2, 3.2);
        // Smooth distance attenuation prevents any far-field grazing sparkle
        float bumpFade = uBump / (1.0 + d * 0.024);
        N = normalize(N - (T * dhx + B * dhy) * bumpFade * 0.18);

        // Organic mottling, crevice AO, segmented groove darkening, and subtle scars (suppressed on Cliff)
        float mott = snoise(vST * 0.065) * 0.35 + snoise(vST * 0.14 + vec2(5.1, 2.3)) * 0.15 + 0.5;
        vec3 alb = mix(uAlbB, uAlbA, uRock) * (0.55 + 0.78 * mott);
        alb *= mix(0.45, 1.08, crev);
        // Emphasize colossal anatomical rib grooves on Cliff/Finale
        if (uSegment > 0.001) {
          float segAO = mix(0.48, 1.18, clamp(vSeg * 0.85, 0.0, 1.0));
          alb *= mix(1.0, segAO, uSegment);
        }
        // Subtle ancient healed scars on smooth/leathery hide only (never bright contour lines on Cliff)
        float scarAllow = smoothstep(0.42, 0.05, uRock) * smoothstep(1.0, 0.12, fp);
        if (scarAllow > 0.01) {
          float scarWarp = snoise(vST * 0.09) * 0.65;
          float scar = smoothstep(0.028, 0.0, abs(snoise(vST * vec2(0.045, 0.24) + scarWarp))) * scarAllow;
          alb = mix(alb, alb * 1.48 + vec3(0.014, 0.018, 0.022), scar * 0.48);
        }

        // Heavy orbital ambient occlusion inside the recessed eye socket so the eyeball nests seamlessly
        if (uEyeR > 0.0) {
          float socketAO = smoothstep(uEyeR * 0.68, uEyeR * 1.42, eyeDist);
          alb *= mix(0.18, 1.0, socketAO);
        }

        // Base ambient + directional abyssal key lighting
        vec3 col = alb * uAmbient * (0.55 + 0.45 * N.y);
        float keyDiff = max(dot(N, uKeyDir), 0.0);
        col += alb * uKeyColor * keyDiff * uKey * 1.25;

        // Cool abyssal rim-lighting & volumetric silhouette scatter
        float fres = pow(1.0 - max(dot(N, V), 0.0), 2.8);
        float topBias = 0.32 + 0.68 * smoothstep(-0.25, 0.85, N.y);
        col += uRimCol * fres * topBias * uRim * (0.45 + uKey * 1.15);

        // Submersible lamp
        float ls = spotTerm(vW, uLampPos, uLampDir, 0.94, 0.78, 26.0) * uLamp;
        vec3 Ll = normalize(uLampPos - vW);
        col += alb * vec3(0.86, 0.94, 1.0) * max(dot(N, Ll), 0.0) * ls * 3.4;

        // Cursor flashlight with wet deep-sea mucus dual-lobe specular
        float fs = spotTerm(vW, uFlashPos, uFlashDir, 0.984, 0.922, 16.0) * uFlash;
        if (fs > 0.0005) {
          vec3 Lf = normalize(uFlashPos - vW);
          vec3 Hf = normalize(Lf + V);
          float fd = max(dot(N, Lf), 0.0);
          float ndh = max(dot(N, Hf), 0.0);
          float wetness = (1.0 - uRock * 0.8) * smoothstep(0.22, 0.88, crev);
          float specBroad = pow(ndh, 16.0) * 0.22 * wetness;
          float specSharp = pow(ndh, 92.0) * 0.65 * wetness;
          vec3 beamCol = vec3(0.97, 0.98, 0.96);
          col += (alb * fd * 5.8 + vec3(0.78, 0.88, 0.92) * (specBroad + specSharp)) * beamCol * fs;
        }

        // Finale bioluminescent point glow
        if (uGlow > 0.001) {
          vec3 Lg = uGlowPos - vW;
          float dg = length(Lg);
          Lg /= max(dg, 0.001);
          float gl = uGlow / (1.0 + dg * dg * 0.015);
          float gSpec = pow(max(dot(N, normalize(Lg + V)), 0.0), 32.0) * 0.42 * crev;
          col += (alb * max(dot(N, Lg), 0.0) * 3.0 + vec3(0.5, 0.92, 1.0) * gSpec) * vec3(0.24, 0.86, 1.0) * gl;
        }

        // Volumetric depth fog (scaled per set piece so monumental distance silhouettes stay readable)
        float fogF = 1.0 - exp(-pow(d * uFogDensity * uFogScale, 2.0));
        col = mix(col, uFogColor, fogF);

        // Living deep-sea bioluminescence: early-out + strictly cell-bounded Gaussian photophores + organic veins (fast, ZERO squares!)
        if (uPhoto > 0.001) {
          float distOrigin = length(vW - uRevealOrigin);
          float rev = uReveal < 0.0 ? 1.0 : smoothstep(uReveal + 2.0, uReveal - 18.0, distOrigin);
          if (rev > 0.002) {
            vec2 pWarp = vec2(snoise(vST * 0.024), snoise(vST * 0.024 + vec2(19.4, 7.1))) * 2.2;
            vec2 g = (vST + pWarp * 0.45) / 2.5;
            vec2 ip = floor(g);
            vec2 fpCell = fract(g);
            vec2 rnd = hash22(ip);
            // Center strictly within [0.34, 0.66] and halo reaches 0 at r=0.32 -> guaranteed zero tile-edge clipping!
            vec2 center = 0.34 + rnd * 0.32;
            float dd = length(fpCell - center);
            float on = step(0.44, hash12(ip + 7.3));
            float bandCoord = ip.y * 2.5 + pWarp.y * 1.4;
            float band = pow(0.5 + 0.5 * cos(bandCoord * uPhotoBands), 6.0);
            float wave = 0.50 + 0.50 * sin(uTime * (0.65 + rnd.x * 1.45) - vST.x * 0.04 + rnd.y * 6.283);
            float halo = pow(clamp(1.0 - dd / 0.32, 0.0, 1.0), 2.5);
            float photoSum = (exp(-dd * dd * 68.0) * 1.35 + halo * 0.28) * on * band * wave;

            // Flowing organic bioluminescent dermal veins
            vec2 vPos = vST * 0.052 + pWarp * 0.24;
            float vein1 = pow(clamp(1.0 - abs(snoise(vPos)), 0.0, 1.0), 10.0);
            float vein2 = pow(clamp(1.0 - abs(snoise(vPos * 2.05 - vec2(uTime * 0.035, 0.0))), 0.0, 1.0), 12.0);
            float pulseWave = 0.48 + 0.52 * sin(uTime * 0.9 - distOrigin * 0.055 + pWarp.x * 0.8);
            float veins = (vein1 * 0.46 + vein2 * 0.22) * pulseWave;

            float frontPulse = uReveal < 0.0 ? 0.0 : exp(-pow((distOrigin - uReveal + 4.0) * 0.12, 2.0)) * 0.55;
            float bioAtt = exp(-d * uFogDensity * uFogScale * 0.45);
            vec3 bioCol = uPhotoCol * photoSum + vec3(0.16, 0.62, 0.96) * veins * (1.0 + frontPulse * 2.0);
            col += bioCol * uPhoto * rev * bioAtt;
          }
        }

        gl_FragColor = vec4(col * uBright, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return { mat, own };
}

// ─── The moving cliff (first scale reveal — storyboard frames 05 & 06) ─────
function Cliff() {
  const geo = useMemo(() => buildArc(480, Math.PI / 2 - 1.15, Math.PI / 2 + 1.15, 160, 90), []);
  const { mat, own } = useMemo(
    () =>
      createSkin({
        R: 46,
        big: 3.4,
        bigFreq: 0.026,
        scale: 0.28,
        bump: 1.35,
        rock: 0.72,
        segment: 1.0,
        bands: (Math.PI * 2) / 14,
        rim: 0.68,
        rimCol: '#5cb8e6',
        fogScale: 0.78,
        albA: '#2f4556',
        albB: '#162430',
      }),
    [],
  );
  const ref = useRef<THREE.Mesh>(null);
  const st = useRef({ slide: 0, roll: 0 });
  useFrame((_, rawDt) => {
    const m = ref.current;
    if (!m) return;
    const dt = Math.min(rawDt, 0.1);
    m.visible = F.cliffVis > 0;
    if (!m.visible) return;
    const mv = F.cliffMove;
    st.current.slide += dt * mv * 1.9;
    st.current.roll += dt * mv * 0.004;
    own.uSlide.value = st.current.slide;
    own.uRoll.value = st.current.roll;
    own.uBreath.value = mv * 1.05;
    own.uRock.value = 0.72 - mv * 0.28;
    own.uPhoto.value = F.cliffPhoto * 0.82;
    own.uRim.value = 0.62 + mv * 0.28;
    // Sweeping diagonal towering silhouette behind the tiny shark
    m.position.set(12, -24 + mv * 4.2 + Math.sin(S.time * 0.25) * mv * 0.7, -64);
    m.rotation.set(0.08, 0.14, -0.22);
  });
  return <mesh ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}

// ─── The flashlight wall + the recessed colossal eye (frame 10) ────────────
const EYE_LOCAL = new THREE.Vector3(7.5, -2.6, 0);
const EYE_R = 1.65;

function Wall() {
  const R = 220;
  const geo = useMemo(() => buildArc(130, Math.PI / 2 - 0.13, Math.PI / 2 + 0.13, 140, 90), []);
  const { mat, own } = useMemo(
    () =>
      createSkin({
        R,
        big: 0.85,
        bigFreq: 0.075,
        scale: 0.92,
        bump: 1.85,
        rock: 0.0,
        segment: 0.0,
        bands: 1,
        rim: 0.0,
        rimCol: '#4a7088',
        fogScale: 0.9,
        albA: '#323c42',
        albB: '#222a30',
      }),
    [],
  );
  const ref = useRef<THREE.Group>(null);
  const eye = useRef<THREE.Mesh>(null);
  const st = useRef({ slide: 0, pupil: 1, lid: 0.24, nict: 0, litT: 0, blink: -1, nextBlink: 1.4 });
  const eyeU = useMemo(() => ({ uPupil: { value: 1 }, uLid: { value: 0.24 }, uNict: { value: 0 } }), []);
  const eyeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { ...U, ...eyeU },
        vertexShader: /* glsl */ `
          varying vec3 vLocal; varying vec3 vW; varying vec3 vN;
          void main(){
            vLocal = position;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vW = w.xyz;
            vN = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uPupil; uniform float uLid; uniform float uNict; uniform float uTime;
          uniform float uAmbient; uniform vec3 uCamPos;
          uniform vec3 uFlashPos; uniform vec3 uFlashDir; uniform float uFlash;
          uniform vec3 uFogColor; uniform float uFogDensity;
          varying vec3 vLocal; varying vec3 vW; varying vec3 vN;
          ${NOISE_GLSL}
          ${LIGHT_GLSL}
          void main(){
            vec3 lp = normalize(vLocal);
            vec2 q = lp.xy;
            float front = smoothstep(-0.05, 0.18, lp.z);
            float r = length(q);

            // Organic almond-shaped heavy eyelid aperture
            float arch = 1.0 - pow(clamp(abs(q.x) * 1.12, 0.0, 1.0), 1.9);
            float upperEdge = mix(0.68, -0.08, uLid) * arch;
            float lowerEdge = mix(-0.56, -0.10, uLid * 0.55) * arch;
            float upperLid = smoothstep(upperEdge - 0.06, upperEdge + 0.025, q.y);
            float lowerLid = smoothstep(lowerEdge + 0.05, lowerEdge - 0.025, q.y);
            float lidMask = clamp(max(max(upperLid, lowerLid), 1.0 - front), 0.0, 1.0);

            // Soft heavy shadow cast by the overhanging brow and upper eyelid onto the wet eyeball
            float upperShadow = smoothstep(upperEdge - 0.28, upperEdge + 0.02, q.y);
            float socketShadow = smoothstep(0.92, 0.52, r);
            float eyeAO = mix(1.0, 0.22, upperShadow) * (0.28 + 0.72 * socketShadow);

            // Dark wet abyssal sclera with faint capillaries (never bright white!)
            float sclNoise = fbm2(q * 6.5 + vec2(2.1, -1.4));
            float veins = pow(clamp(1.0 - abs(snoise(q * 11.0 + sclNoise * 0.6)), 0.0, 1.0), 8.0);
            vec3 scleraCol = vec3(0.018, 0.024, 0.030) * (0.75 + 0.45 * sclNoise);
            scleraCol += vec3(0.035, 0.022, 0.020) * veins * smoothstep(0.55, 0.85, r);

            // Moody deep-amber & abyssal-teal fibrous iris (only legible under direct flashlight)
            float irisR = 0.56;
            float irisMask = smoothstep(irisR + 0.025, irisR - 0.035, r) * front;
            float ang = atan(q.y, q.x);
            float fib1 = 0.5 + 0.5 * snoise(vec2(ang * 9.0, r * 11.0));
            float fib2 = 0.5 + 0.5 * snoise(vec2(ang * 23.0 + fib1 * 1.4, r * 6.5));
            float crypts = ridged2(vec2(ang * 5.0, r * 9.0));
            float fiber = fib1 * 0.5 + fib2 * 0.3 + crypts * 0.2;

            vec3 outerIris = vec3(0.025, 0.078, 0.088); // cold abyssal teal outer ring
            vec3 innerIris = vec3(0.24, 0.145, 0.055);  // muted smoky deep-amber collarette
            vec3 irisCol = mix(innerIris, outerIris, smoothstep(0.20, irisR * 0.92, r));
            irisCol *= 0.42 + 0.95 * fiber;
            // Heavy dark limbal ring & inner pupillary ruff
            irisCol *= 1.0 - 0.78 * smoothstep(irisR - 0.11, irisR, r);

            // Constricted vertical-oval abyssal pupil
            float pw = mix(0.068, 0.34, uPupil);
            float ph = mix(0.36, 0.39, uPupil);
            float pupilDist = length(vec2(q.x / pw, q.y / ph));
            float pupilMask = smoothstep(1.02, 0.76, pupilDist) * front;
            // Subtle warm amber inner rim around pupil
            irisCol += vec3(0.14, 0.09, 0.035) * smoothstep(1.38, 1.0, pupilDist) * (1.0 - pupilMask);

            vec3 eyeAlb = mix(scleraCol, irisCol, irisMask);
            eyeAlb = mix(eyeAlb, vec3(0.001, 0.0015, 0.002), pupilMask);

            // Translucent deep-sea nictitating membrane sweep during blink
            float nictEdge = mix(-1.1, 1.15, uNict);
            float nictMask = smoothstep(nictEdge + 0.18, nictEdge - 0.06, q.x) * step(0.01, uNict);
            eyeAlb = mix(eyeAlb, vec3(0.045, 0.062, 0.068), nictMask * 0.52);

            // Heavy wrinkled dark scarred eyelid tissue seamlessly matching Wall skin
            float lidFold = ridged2(vec2(q.x * 4.5, q.y * 14.0 + sin(q.x * 3.0) * 0.5));
            vec3 lidCol = vec3(0.022, 0.028, 0.032) * (0.65 + 0.65 * lidFold);
            vec3 alb = mix(eyeAlb * eyeAO, lidCol, lidMask);

            vec3 N = normalize(vN);
            // Slightly perturb eyelid normals for wrinkled flesh
            N = normalize(N + vec3(0.0, (lidFold - 0.5) * 0.28 * lidMask, 0.0));
            vec3 V = normalize(uCamPos - vW);

            float fs = spotTerm(vW, uFlashPos, uFlashDir, 0.984, 0.922, 16.0) * uFlash;
            vec3 Lf = normalize(uFlashPos - vW);
            vec3 Hf = normalize(Lf + V);
            float fd = max(dot(N, Lf), 0.0);
            float ndh = max(dot(N, Hf), 0.0);

            // Wet corneal catchlight & subtle mucus film (suppressed on matte wrinkled eyelid)
            float wetEye = (1.0 - lidMask) * (1.0 - nictMask * 0.55);
            float glintSharp = pow(ndh, 240.0) * 2.1 * wetEye;
            float glintSoft  = pow(ndh, 38.0) * 0.24 * wetEye;
            float lidSheen   = pow(ndh, 24.0) * 0.14 * lidMask;

            // Subtle eerie deep-sea tapetum lucidum reflection only when beam aligns with view
            float coax = pow(max(dot(V, Lf), 0.0), 10.0);
            float tapetum = coax * fd * irisMask * (1.0 - pupilMask) * wetEye * eyeAO * 0.42;

            vec3 col = alb * (uAmbient * 0.35 + fd * fs * 4.6);
            col += vec3(0.88, 0.95, 0.98) * (glintSharp + glintSoft + lidSheen) * fs;
            col += mix(irisCol, vec3(0.18, 0.36, 0.34), 0.35) * tapetum * fs;

            float d = length(vW - uCamPos);
            col = mix(col, uFogColor, 1.0 - exp(-pow(d * uFogDensity * 0.9, 2.0)));
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [eyeU],
  );
  const tmp = useMemo(() => ({ w: new THREE.Vector3(), d: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion() }), []);

  useFrame((_, rawDt) => {
    const g = ref.current;
    if (!g) return;
    const dt = Math.min(rawDt, 0.1);
    g.visible = F.wallVis > 0;
    if (!g.visible) return;
    const s = st.current;
    s.slide += dt * 0.11;
    own.uSlide.value = s.slide;
    own.uBreath.value = 0.32;
    g.position.set(0, 0, F.wallZ);

    const e = eye.current;
    if (e) {
      // Recessed deeply inside the sculpted 3D orbital brow collar
      e.position.set(EYE_LOCAL.x, EYE_LOCAL.y, -1.22);
      e.getWorldPosition(tmp.w);
      own.uEyePos.value.copy(tmp.w);
      own.uEyeLocal.value.copy(EYE_LOCAL);
      own.uEyeR.value = EYE_R;

      // Is the flashlight beam sweeping over the eye?
      tmp.d.copy(tmp.w).sub(U.uFlashPos.value).normalize();
      const lit = smoothstep(0.952, 0.988, tmp.d.dot(U.uFlashDir.value)) * F.flash * (F.p > 0.74 ? 1 : 0);
      s.litT = lit > 0.45 ? s.litT + dt : Math.max(0, s.litT - dt * 0.45);
      // Smooth unsettling pupil constriction under light
      s.pupil = damp(s.pupil, lit > 0.45 ? 0.06 : 1, lit > 0.45 ? 1.45 : 0.22, dt);

      // Heavy, slow predatory blink with translucent nictitating sweep
      if (s.blink < 0 && s.litT > s.nextBlink) {
        s.blink = 0;
        s.nextBlink = s.litT + 6.5 + Math.random() * 4.5;
      }
      let lidT = lit > 0.45 ? 0.08 : 0.26;
      let nictT = 0;
      if (s.blink >= 0) {
        s.blink += dt / 1.55;
        const b = Math.min(1, s.blink);
        // Heavy slow close, brief hold, slow deliberate reopen
        const wave = Math.sin(b * Math.PI);
        lidT = Math.max(lidT, Math.pow(wave, 0.52));
        nictT = Math.sin(Math.min(1, b * 1.35) * Math.PI);
        if (s.blink >= 1) s.blink = -1;
        s.lid = lidT;
        s.nict = nictT;
      } else {
        s.lid = damp(s.lid, lidT, 1.1, dt);
        s.nict = damp(s.nict, 0, 3.0, dt);
      }
      eyeU.uPupil.value = s.pupil;
      eyeU.uLid.value = s.lid;
      eyeU.uNict.value = s.nict;

      // The colossal eye slowly, subtly tracks the flashlight beam
      tmp.m.lookAt(U.uFlashPos.value, tmp.w, THREE.Object3D.DEFAULT_UP);
      tmp.q.setFromRotationMatrix(tmp.m);
      e.quaternion.slerp(tmp.q, 1 - Math.exp(-0.48 * dt));
    }
  });

  return (
    <group ref={ref}>
      <mesh geometry={geo} material={mat} position={[0, 0, -R]} frustumCulled={false} />
      <mesh ref={eye} material={eyeMat} frustumCulled={false}>
        <sphereGeometry args={[1.68, 64, 48]} />
      </mesh>
    </group>
  );
}

// ─── The finale body (storyboard frames 11 & 12) ───────────────────────────
const GLOW_LOCAL = new THREE.Vector3(-1, 1, -13);

function Finale() {
  const geo = useMemo(() => buildArc(680, Math.PI / 2 - 1.5, Math.PI / 2 + 1.5, 140, 80), []);
  const { mat, own } = useMemo(
    () =>
      createSkin({
        R: 72,
        big: 2.4,
        bigFreq: 0.036,
        scale: 0.52,
        bump: 1.35,
        rock: 0.12,
        segment: 0.38,
        bands: (Math.PI * 2) / 10,
        rim: 0.14,
        rimCol: '#3caed4',
        fogScale: 0.62,
        albA: '#2a3640',
        albB: '#182128',
      }),
    [],
  );
  const ref = useRef<THREE.Mesh>(null);
  const orb = useRef<THREE.Mesh>(null);
  const orbMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uI: { value: 0 }, uTime: U.uTime },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main(){
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            mv.xy += position.xy;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uI; uniform float uTime;
          varying vec2 vUv;
          ${NOISE_GLSL}
          void main(){
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            float ang = atan(p.y, p.x);
            float wisp = 0.8 + 0.2 * snoise(vec2(ang * 3.0 + uTime * 0.4, r * 4.0 - uTime * 0.6));
            float pulse = 0.78 + 0.22 * sin(uTime * 1.35) * sin(uTime * 0.65);
            float core = exp(-r * r * 32.0) * 1.15;
            float halo = exp(-r * r * 4.2) * 0.28 * wisp;
            float a = (core + halo) * uI * pulse;
            vec3 col = mix(vec3(0.22, 0.78, 1.0), vec3(0.75, 0.98, 1.0), exp(-r * r * 18.0));
            gl_FragColor = vec4(col * a, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const w = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    m.visible = F.finaleVis > 0;
    if (orb.current) orb.current.visible = m.visible && F.glow > 0.001;
    if (!m.visible) {
      U.uGlow.value = 0;
      return;
    }
    m.position.set(0, -20, -84);
    m.rotation.set(0, 0, 0.34);
    own.uSlide.value = S.time * 0.055;
    own.uBreath.value = 0.65;
    w.set(F.rigX, F.rigY, 0).add(GLOW_LOCAL);
    U.uGlowPos.value.copy(w);
    const pulse = 0.85 + 0.15 * Math.sin(S.time * 1.3);
    U.uGlow.value = F.glow * 2.8 * pulse;
    own.uPhoto.value = F.glow * 1.35;
    own.uReveal.value = F.reveal * 240 + 2;
    own.uRevealOrigin.value.copy(w);
    own.uRim.value = 0.12 + F.glow * 0.16;
    if (orb.current) {
      orb.current.position.copy(GLOW_LOCAL);
      orbMat.uniforms.uI.value = F.glow;
    }
  });

  return (
    <>
      <mesh ref={ref} geometry={geo} material={mat} frustumCulled={false} />
      <mesh ref={orb} material={orbMat} frustumCulled={false} renderOrder={6}>
        <planeGeometry args={[2.6, 2.6]} />
      </mesh>
    </>
  );
}

export function Colossus() {
  return (
    <>
      <Cliff />
      <Wall />
      <Finale />
    </>
  );
}
