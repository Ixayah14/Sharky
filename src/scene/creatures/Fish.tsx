import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { F, S } from '../../core/store';
import { mulberry32 } from '../../core/tracks';
import { buildFishGeometry } from './geometry';

type School = {
  /** Center trajectory in rig space (kept well clear of top-right HUD telemetry). */
  c: (t: number, out: THREE.Vector3) => THREE.Vector3;
  /** Cohesive elliptical ribbon radii. */
  r: THREE.Vector3;
  /** Base orbital swirl angular velocity. */
  omega: number;
  share: number;
};

// Cohesive baitfish schools arranged around and below the shark in the sunlit zone,
// keeping the top-right quadrant (+X, +Y) cleanly open for the depth/telemetry HUD.
const SCHOOLS: School[] = [
  {
    // Main swirling sardine ribbon behind & below-left of the shark
    c: (t, o) => o.set(-3.2 + Math.sin(t * 0.12) * 4.2, -1.15 + Math.sin(t * 0.17) * 0.55, -4.4 + Math.cos(t * 0.09) * 2.2),
    r: new THREE.Vector3(3.4, 0.85, 1.55),
    omega: 0.26,
    share: 0.55,
  },
  {
    // Tight shimmering foreground baitfish cluster cruising below the shark
    c: (t, o) => o.set(1.6 + Math.sin(t * 0.15 + 1.1) * 2.6, -1.75 + Math.sin(t * 0.2) * 0.35, 1.5 + Math.cos(t * 0.13) * 0.95),
    r: new THREE.Vector3(1.9, 0.48, 0.82),
    omega: 0.32,
    share: 0.28,
  },
  {
    // Distant upper-left sun-shaft vortex (strictly on -X side, away from top-right HUD)
    c: (t, o) => o.set(-6.4 + Math.sin(t * 0.1 + 2.4) * 2.8, 0.65 + Math.sin(t * 0.14) * 0.45, -7.2 + Math.cos(t * 0.08) * 1.8),
    r: new THREE.Vector3(2.4, 0.68, 1.25),
    omega: 0.22,
    share: 0.17,
  },
];

/** Instanced silvery sardine/mackerel schools swirling organically around the shark in the sunlight zone. */
export function Fish({ count }: { count: number }) {
  const geometry = useMemo(() => {
    const g = buildFishGeometry();
    const rnd = mulberry32(7);
    const ph = new Float32Array(count);
    for (let i = 0; i < count; i++) ph[i] = rnd();
    g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
    return g;
  }, [count]);

  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uSun: { value: 1 } }), []);
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.2,
      metalness: 0.72,
      side: THREE.DoubleSide,
    });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uSun = uniforms.uSun;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          attribute float aPhase;
          varying float vFishPhase;
          varying vec3 vFishWorld;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFishPhase = aPhase;
          float tt = clamp((0.14 - position.x) / 0.34, 0.0, 1.0);
          transformed.z += sin(uTime * 15.0 + aPhase * 6.283 - tt * 5.6) * 0.024 * tt * tt;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          #ifdef USE_INSTANCING
            vFishWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          #else
            vFishWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
          #endif`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uSun;
          varying float vFishPhase;
          varying vec3 vFishWorld;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            vec3 wV = normalize(cameraPosition - vFishWorld);
            vec3 sunDir = normalize(vec3(0.25, 0.92, 0.28));
            vec3 hV = normalize(sunDir + wV);
            // Crisp silvery scale flash + bright pelagic Fresnel shimmer as sardines bank
            float glint = pow(max(dot(wN, hV), 0.0), 22.0);
            float fres = pow(1.0 - clamp(dot(wN, wV), 0.0, 1.0), 2.2);
            float shimmer = 0.65 + 0.35 * sin(uTime * 5.2 + vFishPhase * 31.4);
            vec3 silver = vec3(0.76, 0.93, 1.0) * (glint * 0.72 + fres * 0.34) * shimmer * (0.28 + uSun * 0.72);
            totalEmissiveRadiance += silver;
          }`,
        );
    };
    m.customProgramCacheKey = () => 'fish-silver-v2';
    return m;
  }, [uniforms]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  const data = useMemo(() => {
    const rnd = mulberry32(42);
    const cut0 = count * SCHOOLS[0].share;
    const cut1 = count * (SCHOOLS[0].share + SCHOOLS[1].share);
    return Array.from({ length: count }, (_, i) => {
      const school = i < cut0 ? 0 : i < cut1 ? 1 : 2;
      const sc = SCHOOLS[school];
      // Cluster tightly near the core of the school ribbon (polarized stream cohesion)
      const theta = rnd() * Math.PI * 2;
      const rad = Math.pow(rnd(), 0.58);
      const ribbonY = (rnd() * 2 - 1) * Math.pow(rnd(), 0.45);
      const localX = Math.cos(theta) * rad * sc.r.x;
      const localZ = Math.sin(theta) * rad * sc.r.z;
      const localY = ribbonY * sc.r.y;
      return {
        school,
        o: new THREE.Vector3(localX, localY, localZ),
        // Tight angular speed spread so members stay locked in a cohesive swirling stream
        w: sc.omega * (0.9 + rnd() * 0.2),
        ph: theta * 0.35 + rnd() * 0.65,
        s: 0.72 + rnd() * 0.48,
      };
    });
  }, [count]);

  const ref = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(
    () => ({
      o: new THREE.Object3D(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      c: new THREE.Vector3(),
      d: new THREE.Vector3(),
      x: new THREE.Vector3(1, 0, 0),
    }),
    [],
  );

  const place = (i: number, t: number, out: THREE.Vector3) => {
    const f = data[i];
    SCHOOLS[f.school].c(t, out);
    const ang = t * f.w + f.ph;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    out.x += f.o.x * ca - f.o.z * sa;
    out.z += f.o.x * sa + f.o.z * ca;
    out.y += f.o.y + Math.sin(t * 1.45 + f.ph * 2.0) * 0.07;
    return out;
  };

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.visible = F.fish > 0.01;
    if (!mesh.visible) return;

    const t = S.time;
    uniforms.uTime.value = t;
    uniforms.uSun.value = F.sun;

    const lift = (1 - F.fish) * 38;
    // Rig space travels +X with the current, so heading carries that forward motion.
    const forward = 0.055 * Math.max(0.3, F.rigSpeed);

    for (let i = 0; i < count; i++) {
      place(i, t, tmp.a);
      place(i, t + 0.06, tmp.b);
      tmp.a.y += lift;
      tmp.b.y += lift + 0.06 * (1 - F.fish);

      // Part smoothly around the shark's personal hunting bubble
      tmp.d.copy(tmp.a).sub(F.sharkPos);
      const dist = tmp.d.length();
      const avoidR = 3.15;
      if (dist < avoidR) {
        const push = Math.pow((avoidR - dist) / avoidR, 1.35) * avoidR * 0.72;
        tmp.d.multiplyScalar(push / Math.max(dist, 0.01));
        tmp.a.add(tmp.d);
        tmp.b.add(tmp.d);
      }

      tmp.c.copy(tmp.b).sub(tmp.a);
      tmp.c.x += forward;
      tmp.c.normalize();
      tmp.o.position.copy(tmp.a);
      tmp.o.quaternion.setFromUnitVectors(tmp.x, tmp.c);
      tmp.o.scale.setScalar(data[i].s);
      tmp.o.updateMatrix();
      mesh.setMatrixAt(i, tmp.o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={ref} args={[geometry, material, count]} frustumCulled={false} />;
}
