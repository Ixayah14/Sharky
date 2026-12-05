/**
 * Swim shader injection for MeshStandard/Physical materials.
 * Travelling body wave (thunniform lateral for sharks, vertical for whales),
 * lagged caudal whip flex, dorsal sway, pectoral fin-drop & feathering,
 * fear-reactive gill breathing pulse, dermal micro-roughness, glossy wet eyes,
 * Fresnel underwater rim lighting, and refracted surface caustics.
 */
import * as THREE from 'three';

export type SwimUniforms = {
  uPhase: { value: number };
  uAmp: { value: number };
  uTurn: { value: number };
  uFinDrop: { value: number };
  uCaustic: { value: number };
  uTime: { value: number };
  uRim: { value: number };
  uRimColor: { value: THREE.Color };
  uFear: { value: number };
};

const CAUSTIC = /* glsl */ `
float causticF(vec2 p, float t){
  vec2 i = p; float c = 1.0; float inten = 0.0046;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.2);
}
`;

const MICRO_SKIN = /* glsl */ `
float dermalHash(vec3 p){
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float dermalNoise(vec3 p){
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = dermalHash(i + vec3(0.0, 0.0, 0.0));
  float n100 = dermalHash(i + vec3(1.0, 0.0, 0.0));
  float n010 = dermalHash(i + vec3(0.0, 1.0, 0.0));
  float n110 = dermalHash(i + vec3(1.0, 1.0, 0.0));
  float n001 = dermalHash(i + vec3(0.0, 0.0, 1.0));
  float n101 = dermalHash(i + vec3(1.0, 0.0, 1.0));
  float n011 = dermalHash(i + vec3(0.0, 1.0, 1.0));
  float n111 = dermalHash(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}
`;

export function applySwim(
  material: THREE.MeshStandardMaterial,
  opts: {
    nose: number;
    len: number;
    axis: 'z' | 'y';
    waveK: number;
    fins: boolean;
    caustics: boolean;
    key: string;
    rimColor?: string;
    rimDefault?: number;
    dermalScale?: number;
  },
): SwimUniforms {
  const uniforms: SwimUniforms = {
    uPhase: { value: 0 },
    uAmp: { value: 0.2 },
    uTurn: { value: 0 },
    uFinDrop: { value: 0 },
    uCaustic: { value: 0 },
    uTime: { value: 0 },
    uRim: { value: opts.rimDefault ?? 0.35 },
    uRimColor: { value: new THREE.Color(opts.rimColor ?? '#6eb8df') },
    uFear: { value: 0 },
  };
  const axisY = opts.axis === 'y' ? 1 : 0;
  const dermalScale = (opts.dermalScale ?? 26.0).toFixed(2);

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float uPhase; uniform float uAmp; uniform float uTurn; uniform float uFinDrop; uniform float uTime; uniform float uFear;
        attribute float aFin;
        varying vec3 vSwimWorld;
        varying vec3 vSwimLocal;
        varying float vFinId;
        float swimLat(float t){
          // Thunniform body envelope: muscular stiff anterior torso, sweeping posterior tail power
          float env = 0.03 + 0.97 * smoothstep(0.24, 1.0, t) * (0.3 + 0.7 * t);
          return uAmp * env * sin(uPhase - t * ${opts.waveK.toFixed(2)})
               + uTurn * t * t
               + uAmp * 0.14 * pow(1.0 - t, 2.2) * sin(uPhase + 2.55);
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        {
          float t0 = clamp((${opts.nose.toFixed(3)} - position.x) / ${opts.len.toFixed(3)}, 0.0, 1.0);
          float s = (swimLat(min(t0 + 0.01, 1.0)) - swimLat(max(t0 - 0.01, 0.0))) / 0.02 / -${opts.len.toFixed(3)};
          float phi = atan(s);
          float c = cos(phi); float sn = sin(phi);
          #if ${axisY}
            objectNormal = vec3(objectNormal.x * c - objectNormal.y * sn, objectNormal.x * sn + objectNormal.y * c, objectNormal.z);
          #else
            objectNormal = vec3(objectNormal.x * c - objectNormal.z * sn, objectNormal.y, objectNormal.x * sn + objectNormal.z * c);
          #endif
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          float t0 = clamp((${opts.nose.toFixed(3)} - position.x) / ${opts.len.toFixed(3)}, 0.0, 1.0);
          vSwimLocal = position;
          vFinId = aFin;
          #if ${opts.fins ? 1 : 0}
            // Pectoral fins (aFin == 1): nervous agonistic drop + smooth hydrofoil feathering
            if (aFin > 0.5 && aFin < 1.5) {
              float span = max(0.0, abs(position.z) - 0.2);
              float feather = sin(uPhase * 0.5 - span * 1.4) * 0.035;
              float drop = uFinDrop * 0.36;
              transformed.y += (feather - drop) * span;
              transformed.x -= uFinDrop * 0.08 * span;
            }
            // Dorsal fin (aFin == 2): subtle hydrodynamic tip sway on turns and hard beats
            if (aFin > 1.5 && aFin < 2.5) {
              float h = max(0.0, position.y - 0.35);
              transformed.z += (uTurn * 0.14 - sin(uPhase - 1.2) * uAmp * 0.12) * h * h;
            }
            // Caudal fin (aFin == 3): phase-lagged trailing whip flex
            if (aFin > 2.5 && aFin < 3.5) {
              float tailLag = max(0.0, t0 - 0.78) * 4.5;
              transformed.z += uAmp * 0.24 * tailLag * sin(uPhase - t0 * ${opts.waveK.toFixed(2)} - 0.55);
            }
            // Gill breathing pulse: speeds up and deepens subtly with fear
            float gillMask = smoothstep(0.17, 0.195, t0) * (1.0 - smoothstep(0.268, 0.295, t0))
                           * step(aFin, 0.5) * smoothstep(0.18, 0.42, abs(normal.z));
            float breathRate = 2.1 + uFear * 2.4;
            float breathAmp = 0.0065 + uFear * 0.0055;
            transformed += normal * gillMask * breathAmp * sin(uTime * breathRate - t0 * 14.0);
          #endif
          #if ${axisY}
            // Fluke trailing flex for whales (aFin == 3)
            if (aFin > 2.5 && aFin < 3.5) {
              float fLag = max(0.0, t0 - 0.86) * 7.0;
              transformed.y += uAmp * 0.22 * fLag * sin(uPhase - t0 * ${opts.waveK.toFixed(2)} - 0.48);
            }
            transformed.y += swimLat(t0);
          #else
            transformed.z += swimLat(t0);
          #endif
        }`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        vSwimWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float uCaustic; uniform float uTime; uniform float uRim; uniform vec3 uRimColor;
        varying vec3 vSwimWorld;
        varying vec3 vSwimLocal;
        varying float vFinId;
        ${MICRO_SKIN}
        ${opts.caustics ? CAUSTIC : ''}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        {
          float camD = length(cameraPosition - vSwimWorld);
          float detailAtten = 1.0 - smoothstep(4.5, 22.0, camD);
          if (vFinId > 3.5 && vFinId < 4.5) {
            // Glossy dead-black wet corneal eye surface
            roughnessFactor = 0.05;
          } else if (vFinId > 4.5) {
            // Subtle wet enamel sheen on teeth
            roughnessFactor = 0.26;
          } else if (detailAtten > 0.01) {
            // Dermal denticle / weathered skin micro-roughness (attenuated by distance)
            float grain = dermalNoise(vSwimLocal * ${dermalScale});
            float mott = dermalNoise(vSwimLocal * (${dermalScale} * 0.23) + vec3(4.1, 1.7, 2.9));
            roughnessFactor = clamp(roughnessFactor + ((grain - 0.5) * 0.16 + (mott - 0.5) * 0.12) * detailAtten, 0.18, 0.94);
          }
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          vec3 wV = normalize(cameraPosition - vSwimWorld);
          float ndv = clamp(dot(wN, wV), 0.0, 1.0);

          // Glossy wet eye glint (preserves pitch-black obsidian eye depth)
          if (vFinId > 3.5 && vFinId < 4.5) {
            vec3 glintDir = normalize(vec3(0.32, 0.85, 0.42));
            vec3 halfV = normalize(glintDir + wV);
            float spec = pow(max(dot(wN, halfV), 0.0), 96.0);
            totalEmissiveRadiance += vec3(0.75, 0.9, 1.0) * spec * max(0.06, uRim * 0.55);
          } else if (uRim > 0.002) {
            // Wet underwater Fresnel silhouette rim light (weighted toward upper pelagic scatter)
            float fres = pow(1.0 - ndv, 2.75);
            float topBias = smoothstep(-0.32, 0.72, wN.y) * 0.78 + 0.22;
            float sideEdge = smoothstep(0.12, 0.92, 1.0 - ndv);
            vec3 rimTint = uRimColor * mix(vec3(0.72, 0.85, 0.95), diffuseColor.rgb * 1.35 + vec3(0.18), 0.45);
            totalEmissiveRadiance += rimTint * fres * topBias * sideEdge * uRim;
          }

          #if ${opts.caustics ? 1 : 0}
          if (uCaustic > 0.003 && vFinId < 3.5) {
            float up = clamp(wN.y * 1.15 + 0.18, 0.0, 1.0);
            vec2 cp1 = mod(vSwimWorld.xz * 0.52 + vSwimWorld.y * 0.14, 6.28318) - 250.0;
            vec2 cp2 = mod(vSwimWorld.xz * 0.86 - vSwimWorld.y * 0.11 + vec2(1.7, 2.3), 6.28318) - 250.0;
            float cs = causticF(cp1, uTime * 0.52) * 0.75 + causticF(cp2, uTime * 0.78 + 1.4) * 0.38;
            vec3 causticTint = mix(vec3(0.55, 0.88, 1.0), vec3(0.88, 0.98, 1.0), clamp(cs * 0.8, 0.0, 1.0));
            totalEmissiveRadiance += (diffuseColor.rgb * 0.85 + vec3(0.12, 0.18, 0.22)) * causticTint * cs * up * uCaustic * 1.65;
          }
          #endif
        }`,
      );
  };
  material.customProgramCacheKey = () => `swim-v2-${opts.key}`;
  return uniforms;
}
