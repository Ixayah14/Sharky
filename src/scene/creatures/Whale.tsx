import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { F, S } from '../../core/store';
import { clamp, damp } from '../../core/tracks';
import { buildWhaleGeometry, WHALE_DIM } from './geometry';
import { applySwim } from './swim';

const WHALE_RIM = new THREE.Color('#6ca8cc');

/** Sperm whale: the colossal 16 m real-world step on the scale ladder (shark < whale). */
export function Whale() {
  const geometry = useMemo(() => buildWhaleGeometry(), []);
  const { material, uniforms } = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.02,
      clearcoat: 0.22,
      clearcoatRoughness: 0.52,
      side: THREE.DoubleSide,
    });
    const u = applySwim(m, {
      nose: WHALE_DIM.nose,
      len: WHALE_DIM.len,
      axis: 'y',
      waveK: 2.9,
      fins: false,
      caustics: false,
      key: 'whale',
      rimColor: '#6ca8cc',
      rimDefault: 0.58,
      dermalScale: 9.5,
    });
    return { material: m, uniforms: u };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  const ref = useRef<THREE.Group>(null);
  const st = useRef({ phase: 0, yaw: Math.PI, rim: 0.55 });

  useFrame((_, rawDt) => {
    const g = ref.current;
    if (!g) return;
    const dt = Math.min(rawDt, 0.1);
    g.visible = F.whaleVis > 0.01;
    if (!g.visible) return;
    const s = st.current;
    s.phase += dt * 0.26 * Math.PI * 2;
    s.yaw = damp(s.yaw, F.whaleYaw, 4, dt);

    // Cool pelagic rim highlight so the massive squared head, dorsal hump, and flukes
    // read unmistakably in Twilight (z = -18) and Scale Reveal (z = -6)
    const targetRim = clamp(0.42 + F.key * 0.55 + F.hemi * 0.35 + F.lamp * 0.25, 0.42, 0.85) * (1 - F.blackout);
    s.rim = damp(s.rim, targetRim, 3.0, dt);

    uniforms.uPhase.value = s.phase;
    uniforms.uAmp.value = 0.58;
    uniforms.uTime.value = S.time;
    uniforms.uRim.value = s.rim;
    uniforms.uRimColor.value.copy(WHALE_RIM);

    g.position.copy(F.whalePos);
    g.position.y += Math.sin(S.time * 0.22) * 0.36;
    const bank = Math.sin(S.time * 0.14) * 0.045;
    g.rotation.set(bank, s.yaw, -0.035 + Math.sin(S.time * 0.16) * 0.028);
  });

  return (
    <group ref={ref}>
      <mesh geometry={geometry} material={material} frustumCulled={false} />
    </group>
  );
}
