import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { F } from '../core/store';
import { mulberry32 } from '../core/tracks';
import { LIGHT_GLSL, U } from './uniforms';

const SNOW_TINT = new THREE.Color('#a6c2d4');

/**
 * GPU marine snow & surface bubbles. Positions wrap inside a box around the
 * camera; vertical flow uses damped descent velocity so fast scrolling streams
 * particles cleanly. Features crisp rising surface bubbles, bokeh marine snow,
 * lamp/flashlight scattering, deep-sea bioluminescent specks, and dramatic
 * horizontal streak surge on THUMP 2.
 */
export function Particles({ count }: { count: number }) {
  const geometry = useMemo(() => {
    const rnd = mulberry32(11);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rnd();
      pos[i * 3 + 1] = rnd();
      pos[i * 3 + 2] = rnd();
      seed[i * 4] = rnd();
      seed[i * 4 + 1] = rnd();
      seed[i * 4 + 2] = rnd();
      seed[i * 4 + 3] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    return g;
  }, [count]);

  const uniforms = useMemo(
    () => ({
      uTime: U.uTime,
      uCamPos: U.uCamPos,
      uFlowCam: { value: new THREE.Vector3() },
      uBox: { value: 34 },
      uPx: { value: 1 },
      uFocus: { value: 8 },
      uLight: { value: 1 },
      uTint: { value: new THREE.Color() },
      uBio: { value: 0 },
      uSnow: { value: 1 },
      uSurface: { value: 1 },
      uPushVel: { value: 0 },
      uFogDensity: U.uFogDensity,
      uLampPos: U.uLampPos,
      uLampDir: U.uLampDir,
      uLamp: U.uLamp,
      uFlashPos: U.uFlashPos,
      uFlashDir: U.uFlashDir,
      uFlash: U.uFlash,
      uGlowPos: U.uGlowPos,
      uGlow: U.uGlow,
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec4 aSeed;
          uniform float uTime; uniform vec3 uCamPos; uniform vec3 uFlowCam; uniform float uBox; uniform float uPx; uniform float uFocus;
          uniform float uLight; uniform vec3 uTint; uniform float uBio; uniform float uSnow; uniform float uSurface; uniform float uPushVel;
          uniform float uFogDensity;
          uniform vec3 uLampPos; uniform vec3 uLampDir; uniform float uLamp;
          uniform vec3 uFlashPos; uniform vec3 uFlashDir; uniform float uFlash;
          uniform vec3 uGlowPos; uniform float uGlow;
          varying vec3 vCol; varying float vAlpha; varying float vSoft; varying float vBubble; varying float vSurge;
          ${LIGHT_GLSL}
          void main(){
            vec3 p = position * uBox;
            float sp = 0.28 + aSeed.y * 0.72;
            // Realistic marine snow eddy drift
            p += vec3(
              sin(uTime * 0.22 * sp + aSeed.x * 40.0) + cos(uTime * 0.11 * sp + aSeed.w * 18.0) * 0.4,
              sin(uTime * 0.17 * sp + aSeed.z * 30.0) * 0.65,
              cos(uTime * 0.19 * sp + aSeed.w * 50.0)
            ) * 0.58;

            // Dramatic sideways current turbulence on THUMP 2 shockwave
            float surge = clamp(abs(uPushVel) / 6.5, 0.0, 1.4);
            if (surge > 0.01) {
              p.y += sin(uTime * 5.2 + aSeed.x * 26.0 + aSeed.z * 14.0) * surge * 0.42;
              p.z += cos(uTime * 4.6 + aSeed.y * 22.0) * surge * 0.35;
            }

            // Crisp rising bubbles in the sunlight zone with organic helical wobble
            float isBubble = step(0.91, aSeed.x) * smoothstep(0.04, 0.25, uSurface);
            p.y += isBubble * uTime * (1.05 + aSeed.z * 1.45);
            p.x += isBubble * sin(uTime * (2.2 + aSeed.y) + aSeed.w * 28.0) * 0.18;
            p.z += isBubble * cos(uTime * (1.9 + aSeed.z) + aSeed.y * 28.0) * 0.18;

            vec3 rel = mod(p - uFlowCam + uBox * 0.5, uBox) - uBox * 0.5;
            vec3 world = uCamPos + rel;
            vec4 mv = viewMatrix * vec4(world, 1.0);
            float depth = -mv.z;

            // Size distribution: delicate snow flakes + varied crisp bubbles + horizontal surge elongation
            float baseSize = 0.022 + aSeed.w * aSeed.w * 0.058;
            float size = baseSize * (1.0 + isBubble * (1.45 + aSeed.y * 0.85)) * (1.0 + surge * 0.85);
            float coc = abs(depth - uFocus) * 0.055;
            float px = size * uPx / max(depth, 0.1);
            px += coc * uPx * 0.011 * (1.0 - isBubble * 0.55);
            gl_PointSize = clamp(px, 1.2, 68.0);
            vSoft = clamp(coc * 0.88, 0.0, 1.0);
            vBubble = isBubble;
            vSurge = clamp(surge, 0.0, 1.0);

            float fogF = exp(-pow(depth * uFogDensity * 0.82, 2.0));
            vec3 col = mix(uTint, vec3(0.84, 0.96, 1.0), isBubble * 0.72) * (0.36 + uLight * 0.96);

            float lit = 0.0;
            lit += spotTerm(world, uLampPos, uLampDir, 0.95, 0.80, 16.0) * uLamp * 1.55;
            lit += spotTerm(world, uFlashPos, uFlashDir, 0.985, 0.925, 13.0) * uFlash * 2.45;
            float gd = length(world - uGlowPos);
            vec3 glow = vec3(0.24, 0.86, 1.0) * uGlow * 3.2 / (1.0 + gd * gd * 0.075);
            col += vec3(0.95, 0.98, 1.0) * lit + glow;

            // Subtle deep-sea bioluminescent specks (cyan-aqua & rare abyssal sapphire)
            float isBio = step(0.915, aSeed.z) * (1.0 - isBubble);
            float bioPulse = pow(0.5 + 0.5 * sin(uTime * (0.55 + aSeed.y * 1.35) + aSeed.x * 62.0), 8.0);
            vec3 bioTint = mix(vec3(0.20, 0.92, 0.86), vec3(0.28, 0.58, 1.0), step(0.74, aSeed.y));
            col += bioTint * isBio * bioPulse * uBio * 2.3;

            // Subtle kinetic visibility boost during THUMP 2 shockwave so the surge reads dramatically even in the dark
            float surgeVis = surge * 0.48 * (0.35 + aSeed.w * 0.65);
            col += vec3(0.32, 0.52, 0.68) * surgeVis * (1.0 - uLight);

            float base = (uLight * 0.92 + lit + isBio * bioPulse * uBio * 1.15 + length(glow) + surgeVis) * uSnow;
            vAlpha = clamp(base, 0.0, 1.65) * fogF / (1.0 + coc * coc * 1.8) * smoothstep(0.3, 1.5, depth);
            vAlpha *= (1.0 - isBubble) + isBubble * 1.85;
            vCol = col;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vCol; varying float vAlpha; varying float vSoft; varying float vBubble; varying float vSurge;
          void main(){
            vec2 c = gl_PointCoord * 2.0 - 1.0;

            // Crisp translucent sunlit air bubbles
            if (vBubble > 0.5) {
              float dist = length(c);
              if (dist > 1.0) discard;
              float rim = exp(-pow((dist - 0.72) * 5.2, 2.0)) * 0.95;
              float glint = exp(-dot(c - vec2(-0.28, -0.28), c - vec2(-0.28, -0.28)) * 22.0) * 1.35;
              float fill = (1.0 - dist * dist) * 0.14;
              float shape = (rim + glint + fill) * smoothstep(1.0, 0.85, dist);
              float a = shape * vAlpha * 0.68;
              gl_FragColor = vec4(vCol * a, a);
            } else {
              // Motion-stretched sideways streak during THUMP 2 surge; soft flaky marine snow otherwise
              vec2 sc = vec2(c.x * mix(1.0, 0.38, vSurge), c.y * mix(1.0, 2.1, vSurge));
              float r = dot(sc, sc);
              if (r > 1.0) discard;
              float core = mix(exp(-r * 4.8), 1.0 - r, vSoft);
              float a = core * vAlpha * 0.56;
              gl_FragColor = vec4(vCol * a, a);
            }
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [uniforms],
  );

  const ref = useRef<THREE.Points>(null);
  useFrame(({ camera, gl, size }) => {
    const cam = camera.position;
    // Flow space: horizontal follows camera + sideways THUMP surge, vertical uses damped descent.
    const localY = cam.y - F.rigY;
    uniforms.uFlowCam.value.set(cam.x - F.pushX, F.flowY + localY, cam.z);
    uniforms.uPx.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2)));

    // Perceptual lighting curve matching Environment so snow stays crisp through 130m–300m
    const hemiNorm = Math.max(0, (F.hemi - 0.014) / 0.986);
    const hemiCurve = Math.pow(hemiNorm, 0.74);
    uniforms.uLight.value = Math.min(1, hemiCurve * 1.35 + 0.015);
    uniforms.uTint.value.copy(F.domeUp).lerp(SNOW_TINT, 0.42);
    uniforms.uBio.value = F.bio;
    uniforms.uSnow.value = F.snow;
    uniforms.uSurface.value = Math.pow(Math.max(0, F.surface), 0.72);
    uniforms.uPushVel.value = F.pushVel;
    uniforms.uFocus.value = F.focus;

    if (ref.current) {
      const surgeActive = Math.abs(F.pushVel) > 0.15;
      ref.current.visible = !(F.blackout > 0.98 && F.flash < 0.01 && F.eyes < 0.01 && !surgeActive);
    }
  });

  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}
