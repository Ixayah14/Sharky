import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { F, S } from '../core/store';
import { mulberry32 } from '../core/tracks';
import { NOISE_GLSL, U } from './uniforms';

const OUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/** Water volume: gradient dome, matching exp2 fog, lights. */
export function Environment() {
  const { scene } = useThree();
  const fog = useMemo(() => new THREE.FogExp2('#03101d', 0.02), []);
  useLayoutEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, fog]);

  const sun = useRef<THREE.DirectionalLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const dome = useRef<THREE.Mesh>(null);

  const domeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uUp: { value: F.domeUp },
          uHz: { value: F.fogColor },
          uDown: { value: F.domeDown },
          uSun: { value: 1 },
          uTime: U.uTime,
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main(){
            vDir = normalize(position);
            vec4 wp = modelMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * viewMatrix * wp;
            gl_Position.z = gl_Position.w * 0.99999;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uUp; uniform vec3 uHz; uniform vec3 uDown; uniform float uSun; uniform float uTime;
          varying vec3 vDir;
          ${NOISE_GLSL}
          void main(){
            vec3 d = normalize(vDir);
            float y = d.y;
            vec3 col = y > 0.0 ? mix(uHz, uUp, pow(y, 0.72)) : mix(uHz, uDown, pow(-y, 0.58));
            // Forward-scattered solar glow piercing down from the surface
            vec3 sd = normalize(vec3(0.28, 1.0, 0.12));
            float s = max(dot(d, sd), 0.0);
            vec3 sunGlow = vec3(0.58, 0.86, 0.96) * (pow(s, 24.0) * 0.72 + pow(s, 4.5) * 0.16);
            sunGlow += vec3(0.92, 0.97, 1.0) * pow(s, 64.0) * 0.32;
            col += sunGlow * uSun;
            // Subtle volumetric turbidity & caustic haze in upper ocean
            float haze = snoise(d * 4.2 + vec3(0.0, uTime * 0.025, 0.0));
            float zenithRays = smoothstep(0.15, 0.95, y) * causticWeb(d.xz * 2.4 / max(y + 0.35, 0.35), uTime * 0.35);
            col += vec3(0.32, 0.74, 0.90) * zenithRays * 0.09 * uSun;
            col *= 1.0 + 0.06 * haze * uSun;
            // Dithering to prevent 8-bit banding in the pitch-black abyss
            col += (hash12(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) / 255.0 * 2.0;
            gl_FragColor = vec4(col, 1.0);
            ${OUT}
          }`,
      }),
    [],
  );

  useFrame(({ camera }) => {
    fog.color.copy(F.fogColor);
    fog.density = F.fogDensity;
    U.uFogColor.value.copy(F.fogColor);
    U.uFogDensity.value = F.fogDensity;
    U.uTime.value = S.time;

    // Perceptual falloff curves harmonized with director.ts: rich sunlit/twilight
    // legibility through 130m–300m while reaching true pitch-black dread below 1,000m.
    const sunCurve = Math.pow(Math.max(0, F.sun), 0.72);
    const hemiNorm = Math.max(0, (F.hemi - 0.014) / 0.986);
    const hemiCurve = Math.pow(hemiNorm, 0.74);

    U.uKey.value = F.key * 0.95;
    U.uAmbient.value = 0.003 + hemiCurve * 0.26;
    domeMat.uniforms.uSun.value = sunCurve;
    if (dome.current) dome.current.position.copy(camera.position);

    if (sun.current) {
      sun.current.intensity = sunCurve * 3.5;
      sun.current.position.set(camera.position.x + 9, camera.position.y + 32, camera.position.z + 5);
      sun.current.target.position.copy(camera.position);
      sun.current.target.updateMatrixWorld();
    }
    if (key.current) {
      key.current.intensity = F.key * 1.65;
      key.current.position.set(camera.position.x - 6, camera.position.y + 30, camera.position.z - 12);
      key.current.target.position.copy(camera.position);
      key.current.target.updateMatrixWorld();
    }
    if (hemi.current) {
      hemi.current.intensity = hemiCurve * 1.75 + 0.012;
      hemi.current.color.copy(F.domeUp);
      hemi.current.groundColor.copy(F.domeDown);
    }
  });

  return (
    <>
      <mesh ref={dome} material={domeMat} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[450, 48, 24]} />
      </mesh>
      <directionalLight ref={sun} color="#e6f7ff" />
      <directionalLight ref={key} color="#76b2dc" />
      <hemisphereLight ref={hemi} />
      <Surface />
      <LightShafts />
    </>
  );
}

/** The ocean ceiling, seen from below: sharp wave ripples, glowing Snell's window, animated caustics. */
function Surface() {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        depthWrite: false,
        transparent: true,
        uniforms: {
          uTime: U.uTime,
          uCamPos: U.uCamPos,
          uUp: { value: F.domeUp },
          uHz: { value: F.fogColor },
          uDown: { value: F.domeDown },
          uFogDensity: U.uFogDensity,
          uVis: { value: 1 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vW;
          void main(){
            vec4 w = modelMatrix * vec4(position, 1.0);
            vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform vec3 uCamPos; uniform vec3 uUp; uniform vec3 uHz; uniform vec3 uDown;
          uniform float uFogDensity; uniform float uVis;
          varying vec3 vW;
          ${NOISE_GLSL}

          float waveHeight(vec2 p, float t, float detail){
            // Directional ocean swells
            float w = 0.0;
            w += sin(dot(p, vec2(0.16, 0.09)) + t * 0.95) * 0.48;
            w += sin(dot(p, vec2(-0.12, 0.21)) + t * 1.15) * 0.34;
            w += sin(dot(p, vec2(0.28, -0.18)) - t * 1.45) * 0.18;
            // Organic ridged wind chop
            w += ridged2(p * 0.11 + vec2(t * 0.14, -t * 0.09)) * 0.55;
            // Crisp capillary ripples attenuated by distance
            if (detail > 0.02) {
              w += snoise(p * 0.42 + vec2(t * 0.45, t * 0.26)) * 0.18 * detail;
              w += snoise(p * 1.15 - vec2(t * 0.72, -t * 0.54)) * 0.075 * detail * detail;
            }
            return w;
          }

          void main(){
            vec3 toSurf = vW - uCamPos;
            float d = length(toSurf);
            vec3 V = toSurf / max(d, 0.001);
            vec2 p = vW.xz;

            // Band-limit fine ripples smoothly with distance to keep horizon silk-smooth
            float detail = clamp(1.0 - smoothstep(18.0, 140.0, d), 0.0, 1.0);
            float eps = mix(0.65, 0.14, detail);
            float h0 = waveHeight(p, uTime, detail);
            float hx = waveHeight(p + vec2(eps, 0.0), uTime, detail);
            float hz = waveHeight(p + vec2(0.0, eps), uTime, detail);

            // Downward-facing underside wave normal
            vec3 N = normalize(vec3((hx - h0) / eps * 0.42, -1.0, (hz - h0) / eps * 0.42));

            // Snell's window: critical angle for water-air (~48.6 deg, cos ~ 0.66)
            float cosTheta = dot(V, -N);
            float snell = smoothstep(0.56, 0.73, cosTheta);
            float snellRim = smoothstep(0.49, 0.65, cosTheta) * (1.0 - smoothstep(0.67, 0.80, cosTheta));

            // Overhead sun direction seen through the surface
            vec3 sunDir = normalize(vec3(0.28, 1.0, 0.12));
            vec3 refrDir = normalize(V + N * 0.24);
            float sunDot = max(dot(refrDir, sunDir), 0.0);

            // Sky & solar corona inside Snell's window (rich cerulean-teal so opening title stays high-contrast)
            vec3 skyTint = mix(vec3(0.14, 0.46, 0.64), vec3(0.52, 0.80, 0.90), smoothstep(0.68, 0.96, cosTheta));
            vec3 sunDisk = vec3(0.88, 0.96, 1.0) * (pow(sunDot, 42.0) * 0.92 + pow(sunDot, 8.0) * 0.22);
            vec3 windowCol = skyTint * (0.68 + 0.26 * h0) + sunDisk;

            // Animated caustic shimmer web along refracted crests
            float caust = causticWeb(p * 0.16 + N.xz * 1.4, uTime * 0.85) * detail;
            windowCol += vec3(0.48, 0.84, 0.94) * caust * 0.34;

            // Total internal reflection outside Snell's window: deep cerulean-teal & abyssal indigo
            float fresTilt = clamp(1.0 - abs(dot(V, N)), 0.0, 1.0);
            vec3 tirCol = mix(uDown * 0.92, uHz * 0.72, smoothstep(-0.35, 0.85, h0));
            tirCol = mix(tirCol, uUp * 0.62, pow(fresTilt, 2.2) * 0.48);
            // Shimmering reflected caustic highlights on wave ridges outside window
            float slopeGlint = pow(max(0.0, dot(normalize(vec3(N.x, 0.35, N.z)), sunDir)), 12.0) * detail;
            tirCol += vec3(0.28, 0.68, 0.84) * (caust * 0.20 + slopeGlint * 0.36);

            // Combine Snell's window + luminous refracted rim + TIR
            vec3 col = mix(tirCol, windowCol, snell);
            col += vec3(0.42, 0.80, 0.92) * snellRim * (0.18 + caust * 0.30);

            // Crisp solar sparkles dancing across wave facets
            float spark = pow(sunDot, 64.0) * (0.28 + 1.1 * caust) * detail;
            col += vec3(0.92, 0.98, 1.0) * spark * (0.28 + 0.68 * snell);

            float fogF = 1.0 - exp(-pow(d * uFogDensity * 0.42, 2.0));
            col = mix(col, uHz, fogF);
            gl_FragColor = vec4(col, uVis * (1.0 - fogF * 0.82));
            ${OUT}
          }`,
      }),
    [],
  );
  useFrame(({ camera }) => {
    const m = ref.current;
    if (!m) return;
    const vis = Math.pow(Math.max(0, F.surface), 0.72);
    m.visible = vis > 0.015;
    if (!m.visible) return;
    m.position.set(camera.position.x, 0, camera.position.z);
    mat.uniforms.uVis.value = Math.min(1, vis * 1.45);
  });
  return (
    <mesh ref={ref} material={mat} rotation-x={Math.PI / 2} frustumCulled={false} renderOrder={-5}>
      <planeGeometry args={[950, 950, 1, 1]} />
    </mesh>
  );
}

/** God rays: multi-layered diagonal volumetric light curtains piercing down from the ocean surface. */
function LightShafts() {
  const COUNT = 34;
  const geometry = useMemo(() => {
    const rnd = mulberry32(3);
    const corner: number[] = [];
    const shaft: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      // Mix wide atmospheric cathedral beams and tighter crisp sunbeams
      const wide = i < 14;
      const w = wide ? 2.6 + rnd() * 3.8 : 0.95 + rnd() * 1.85;
      const s = [rnd() * 96 - 48, rnd() * 68 - 52, w, rnd() * 20];
      const base = i * 4;
      for (const [cx, cy] of [
        [-0.5, 0],
        [0.5, 0],
        [0.5, 1],
        [-0.5, 1],
      ]) {
        corner.push(cx, cy);
        shaft.push(...s);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(COUNT * 4 * 3).fill(0), 3));
    g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
    g.setAttribute('aShaft', new THREE.Float32BufferAttribute(shaft, 4));
    g.setIndex(idx);
    return g;
  }, []);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uTime: U.uTime, uCamPos: U.uCamPos, uI: { value: 1 }, uFogDensity: U.uFogDensity },
        vertexShader: /* glsl */ `
          attribute vec2 aCorner; attribute vec4 aShaft;
          uniform vec3 uCamPos; uniform float uTime;
          varying vec2 vUv; varying float vPhase; varying float vDist; varying float vWidth;
          void main(){
            float x = uCamPos.x + mod(aShaft.x - uCamPos.x + uTime * 0.24, 96.0) - 48.0;
            float z = uCamPos.z + mod(aShaft.y - uCamPos.z, 68.0) - 52.0;
            vec3 dir = normalize(vec3(-0.28, -1.0, -0.10));
            float len = 135.0;
            vec3 p = vec3(x, 1.5, z) + dir * (aCorner.y * len);
            vec3 toCam = normalize(uCamPos - p);
            vec3 right = normalize(cross(dir, toCam));
            // Shafts gently diverge as sunlight scatters downward
            float w = aShaft.z * (1.0 + aCorner.y * 2.15);
            p += right * aCorner.x * w;
            vUv = vec2(aCorner.x + 0.5, aCorner.y);
            vPhase = aShaft.w;
            vDist = length(uCamPos - p);
            vWidth = aShaft.z;
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uI; uniform float uFogDensity;
          varying vec2 vUv; varying float vPhase; varying float vDist; varying float vWidth;
          ${NOISE_GLSL}
          void main(){
            // Soft radial lateral falloff
            float edge = pow(max(0.0, sin(vUv.x * 3.14159265)), 1.9);
            // Internal caustic light-curtain streaks refracted by surface waves
            float streak1 = 0.5 + 0.5 * snoise(vec2(vUv.x * 5.2 + vPhase, vUv.y * 1.4 - uTime * 0.14));
            float streak2 = 0.5 + 0.5 * snoise(vec2(vUv.x * 11.0 - vPhase * 1.3, vUv.y * 2.2 - uTime * 0.22));
            float curtain = 0.48 + 0.38 * streak1 + 0.26 * pow(streak2, 2.0);
            // Graceful depth decay from the sunlit ceiling downward
            float along = exp(-vUv.y * 1.55) * smoothstep(0.0, 0.045, vUv.y);
            float flick = 0.66 + 0.34 * sin(uTime * 0.52 + vPhase) * sin(uTime * 0.27 + vPhase * 1.7);
            // Prevent harsh near-plane clipping while keeping rich volumetric presence
            float near = smoothstep(2.0, 9.0, vDist);
            float fogF = exp(-pow(vDist * uFogDensity * 0.42, 2.0));
            // Narrower shafts are crisper and brighter; wider shafts are soft atmospheric scatter
            float weight = mix(0.54, 0.32, smoothstep(1.2, 5.2, vWidth));
            float a = edge * curtain * along * flick * uI * weight * near * fogF;
            vec3 topCol = vec3(0.76, 0.96, 1.0);
            vec3 deepCol = vec3(0.24, 0.72, 0.95);
            vec3 col = mix(topCol, deepCol, smoothstep(0.0, 0.65, vUv.y));
            gl_FragColor = vec4(col * a, a);
            ${OUT}
          }`,
      }),
    [],
  );

  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    if (!ref.current) return;
    const intensity = Math.pow(Math.max(0, F.shafts), 0.65);
    ref.current.visible = intensity > 0.008;
    mat.uniforms.uI.value = intensity;
  });
  return <mesh ref={ref} geometry={geometry} material={mat} frustumCulled={false} renderOrder={-4} />;
}
