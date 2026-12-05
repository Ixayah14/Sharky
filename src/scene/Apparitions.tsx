import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { F, S } from '../core/store';
import { NOISE_GLSL, U } from './uniforms';

const OUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/** Two faint points of light 14 m apart far in the dark, with murky water scatter and slow heavy blink. */
export function Eyes() {
  const ref = useRef<THREE.Group>(null);
  const st = useRef({ next: 4.5, blink: -1 });

  const makeEyeMat = (seed: number) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uI: { value: 0 }, uOpen: { value: 1 }, uTime: U.uTime, uSeed: { value: seed } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main(){
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mv.xy += position.xy;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uI; uniform float uOpen; uniform float uTime; uniform float uSeed;
        varying vec2 vUv;
        ${NOISE_GLSL}
        void main(){
          vec2 p = (vUv - 0.5) * 2.0;
          float open = max(uOpen, 0.015);
          vec2 ep = vec2(p.x, p.y / open);
          float r2 = dot(ep, ep);
          float rawR2 = dot(p, p);

          // Murky deep-water turbidity modulating the wide atmospheric scatter halo
          float murk = 0.78 + 0.22 * snoise(p * 2.6 + vec2(uTime * 0.12 + uSeed, -uTime * 0.08));
          // Subtle vertical slit darkness at very center so it reads as a living eye, not an LED
          float slit = 1.0 - 0.32 * exp(-pow(ep.x * 16.0, 2.0) - pow(ep.y * 4.5, 2.0));

          float core = exp(-r2 * 38.0) * 1.18 * slit * step(0.02, uOpen);
          float midGlow = exp(-r2 * 7.5) * 0.24 * open;
          // Faint volumetric murky-water halo that lingers softly even as the lid sweeps
          float halo = exp(-rawR2 * 1.85) * 0.11 * murk * (0.35 + 0.65 * open);

          vec3 coreCol = vec3(0.84, 0.94, 0.76);
          vec3 scatterCol = vec3(0.28, 0.56, 0.50);
          vec3 col = (coreCol * core + mix(scatterCol, coreCol, 0.45) * midGlow + scatterCol * halo) * uI;
          float a = (core + midGlow + halo) * uI;
          gl_FragColor = vec4(col, a);
          ${OUT}
        }`,
    });

  const matL = useMemo(() => makeEyeMat(1.7), []);
  const matR = useMemo(() => makeEyeMat(5.3), []);

  useFrame((_, rawDt) => {
    const g = ref.current;
    if (!g) return;
    const dt = Math.min(rawDt, 0.1);
    g.visible = F.eyes > 0.003;
    if (!g.visible) return;
    const s = st.current;
    s.next -= dt;
    if (s.next <= 0 && s.blink < 0) {
      s.blink = 0;
      s.next = 6.5 + Math.random() * 5.0;
    }
    let openL = 1;
    let openR = 1;
    if (s.blink >= 0) {
      // Heavy, slow 1.25s abyssal blink with subtle ~0.06s organic asymmetry
      s.blink += dt / 1.25;
      const bL = Math.min(1, Math.max(0, s.blink));
      const bR = Math.min(1, Math.max(0, s.blink - 0.045));
      openL = 1 - Math.pow(Math.sin(bL * Math.PI), 0.55);
      openR = 1 - Math.pow(Math.sin(bR * Math.PI), 0.55);
      if (s.blink >= 1.05) s.blink = -1;
    }
    const pulse = 0.92 + 0.08 * Math.sin(S.time * 0.65);
    matL.uniforms.uI.value = F.eyes * 0.92 * pulse;
    matR.uniforms.uI.value = F.eyes * 0.92 * pulse;
    matL.uniforms.uOpen.value = openL;
    matR.uniforms.uOpen.value = openR;
    g.position.set(Math.sin(S.time * 0.05) * 3.2, 1.5 + Math.sin(S.time * 0.08) * 0.85, -110);
  });

  return (
    <group ref={ref}>
      <mesh material={matL} position={[-7, 0, 0]} frustumCulled={false}>
        <planeGeometry args={[5.4, 5.4]} />
      </mesh>
      <mesh material={matR} position={[7, 0, 0]} frustumCulled={false}>
        <planeGeometry args={[5.4, 5.4]} />
      </mesh>
    </group>
  );
}

type LayerCfg = {
  kind: number;
  size: [number, number];
  z: number;
  cycle: number;
  offset: number;
  alpha: number;
  speed: number;
  yBase: number;
};

const SILHOUETTE_LAYERS: LayerCfg[] = [
  // Deep colossal looming curved leviathan mass in the far gloom
  { kind: 0, size: [132, 66], z: -102, cycle: 22, offset: 4.0, alpha: 0.48, speed: 44, yBase: -4 },
  // Mid-distance undulating tentacled abyssal apparition
  { kind: 1, size: [88, 44], z: -76, cycle: 14, offset: 0.0, alpha: 0.52, speed: 68, yBase: -7 },
  // Closer drifting pelagic fin/ribbon shadow heavily veiled in turbid fog
  { kind: 2, size: [66, 34], z: -56, cycle: 17, offset: 9.5, alpha: 0.34, speed: 54, yBase: 3 },
];

/** Multi-layered misty twilight-zone apparitions dissolving organically in deep fog. */
export function Silhouettes() {
  const meshes = useRef<(THREE.Mesh | null)[]>([]);

  const mats = useMemo(
    () =>
      SILHOUETTE_LAYERS.map(
        (cfg) =>
          new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            uniforms: {
              uA: { value: 0 },
              uTime: U.uTime,
              uFogColor: U.uFogColor,
              uFlip: { value: 1 },
              uKind: { value: cfg.kind },
            },
            vertexShader: /* glsl */ `
              varying vec2 vUv;
              void main(){
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }`,
            fragmentShader: /* glsl */ `
              uniform float uA; uniform float uTime; uniform vec3 uFogColor; uniform float uFlip; uniform float uKind;
              varying vec2 vUv;
              ${NOISE_GLSL}

              float smin(float a, float b, float k){
                float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
                return mix(b, a, h) - k * h * (1.0 - h);
              }

              void main(){
                vec2 p = (vUv - 0.5) * vec2(2.0, 1.0);
                p.x *= uFlip;
                float d = 1.0;

                if (uKind < 0.5) {
                  // Kind 0: Colossal looming arched dorsal mass & trailing segmented flank
                  float archY = -0.06 + 0.24 * cos(p.x * 1.45) + sin(p.x * 3.2 + uTime * 0.18) * 0.03;
                  float body = (p.y - archY);
                  float ridge = ridged2(vec2(p.x * 4.5 + uTime * 0.06, p.y * 3.0)) * 0.055;
                  d = body - ridge;
                  // Taper off horizontally so the shadow emerges from mist smoothly
                  float ends = smoothstep(0.92, 0.45, abs(p.x));
                  d = mix(0.4, d, ends);
                } else if (uKind < 1.5) {
                  // Kind 1: Huge undulating deep-sea cephalopod / ribbon leviathan
                  float swim = sin(p.x * 4.2 + uTime * 0.55) * 0.035;
                  vec2 q = p + vec2(0.0, swim);
                  float mantle = length((q - vec2(0.42, 0.0)) / vec2(0.34, 0.095)) - 1.0;
                  float fin = length((q - vec2(0.68, 0.0)) / vec2(0.09, 0.175)) - 1.0;
                  d = smin(mantle, fin, 0.22) * 0.12;
                  for (int i = 0; i < 7; i++) {
                    float fi = float(i);
                    float k = clamp((0.16 - p.x) / 1.02, 0.0, 1.0);
                    float spread = (fi - 3.0) * 0.014 * (1.0 + k * 3.8);
                    float wave = sin(p.x * 6.5 + uTime * (0.65 + fi * 0.08) + fi * 1.4) * 0.038 * k;
                    float w = mix(0.018, 0.003, k);
                    float inside = smoothstep(-0.92, -0.75, p.x) * smoothstep(0.24, 0.08, p.x);
                    float tendril = (abs(p.y - (spread + wave)) - w) + (1.0 - inside) * 0.4;
                    d = smin(d, tendril, 0.035);
                  }
                } else {
                  // Kind 2: Ghostly sweeping pelagic wing / drifting abyssal ribbon
                  float glide = sin(p.x * 3.0 - uTime * 0.45) * 0.05;
                  float wing = length((p - vec2(0.05, glide)) / vec2(0.42, 0.065)) - 1.0;
                  float tail = abs(p.y - glide * 1.4 - sin(p.x * 7.0 + uTime * 0.8) * 0.025) - mix(0.02, 0.003, clamp((0.0 - p.x) / 0.8, 0.0, 1.0));
                  float tailMask = smoothstep(-0.85, -0.65, p.x) * smoothstep(0.15, -0.05, p.x);
                  d = smin(wing * 0.12, tail + (1.0 - tailMask) * 0.4, 0.04);
                }

                // Volumetric mist erosion & turbid water veil (eliminates flat 2D cutout look!)
                float mist = fbm2(p * 3.4 + vec2(uTime * 0.06 * uFlip, -uTime * 0.03)) * 0.075;
                float edgeSoft = mix(0.11, 0.065, step(0.5, uKind));
                float shape = smoothstep(edgeSoft, -edgeSoft * 0.85, d + mist);

                // Soft vignette fade at quad borders so edges never clip
                float border = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x)
                             * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
                float a = shape * border * uA;
                if (a < 0.002) discard;

                // Subtle volumetric shading: darker abyssal core with faint cold upper-water scatter
                float coreDepth = smoothstep(0.02, -0.14, d);
                float topScatter = smoothstep(-0.2, 0.35, p.y) * (1.0 - coreDepth * 0.65);
                vec3 darkBody = uFogColor * mix(0.42, 0.16, coreDepth);
                vec3 col = mix(darkBody, uFogColor * 0.82, topScatter * 0.38);

                gl_FragColor = vec4(col, a);
                ${OUT}
              }`,
          }),
      ),
    [],
  );

  useFrame(({ camera }) => {
    for (let i = 0; i < SILHOUETTE_LAYERS.length; i++) {
      const m = meshes.current[i];
      if (!m) continue;
      const cfg = SILHOUETTE_LAYERS[i];
      const t = S.time + cfg.offset;
      const k = Math.floor(t / cfg.cycle);
      const ph = (t % cfg.cycle) / cfg.cycle;
      const show = Math.sin(Math.min(1, Math.max(0, (ph - 0.08) / 0.72)) * Math.PI);
      const a = F.silhouette * show * cfg.alpha;
      m.visible = a > 0.004;
      if (!m.visible) continue;
      const dir = (k + i) % 2 === 0 ? 1 : -1;
      const mat = mats[i];
      mat.uniforms.uA.value = a;
      mat.uniforms.uFlip.value = dir;
      const hy = Math.sin((k + 1) * 12.9898 + i * 3.7) * 7;
      m.position.set(dir * (ph - 0.45) * cfg.speed + (i - 1) * 8, cfg.yBase + hy, cfg.z);
      m.quaternion.copy(camera.quaternion);
    }
  });

  return (
    <group>
      {SILHOUETTE_LAYERS.map((cfg, i) => (
        <mesh
          key={cfg.kind}
          ref={(el) => {
            meshes.current[i] = el;
          }}
          material={mats[i]}
          frustumCulled={false}
        >
          <planeGeometry args={cfg.size} />
        </mesh>
      ))}
    </group>
  );
}
