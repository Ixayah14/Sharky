import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { F, S } from '../../core/store';
import { clamp, damp, smoothstep } from '../../core/tracks';
import { buildSharkGeometry, SHARK_DIM } from './geometry';
import { applySwim } from './swim';

const RIM_SURFACE = new THREE.Color('#80d4ee');
const RIM_TWILIGHT = new THREE.Color('#66add8');
const RIM_DEEP = new THREE.Color('#5a9ec9');

/**
 * Real-time great white shark.
 * Behaviour (confident -> alert -> cautious -> afraid) comes from F.
 * Accepts an optional drop-in `geometryOverride` slot so a scanned/authored GLB
 * mesh can replace the procedural geometry without changing animation or shader hooks.
 */
export function Shark({ detail = 1, geometryOverride }: { detail?: number; geometryOverride?: THREE.BufferGeometry }) {
  const procedural = useMemo(() => (geometryOverride ? null : buildSharkGeometry(detail)), [detail, geometryOverride]);
  const geometry = geometryOverride ?? procedural!;

  const { material, uniforms } = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.04,
      clearcoat: 0.42,
      clearcoatRoughness: 0.3,
      reflectivity: 0.65,
      side: THREE.DoubleSide,
    });
    const u = applySwim(m, {
      nose: SHARK_DIM.nose,
      len: SHARK_DIM.len,
      axis: 'z',
      waveK: 4.35,
      fins: true,
      caustics: true,
      key: 'shark',
      rimColor: '#6db8e2',
      rimDefault: 0.45,
      dermalScale: 34.0,
    });
    return { material: m, uniforms: u };
  }, []);

  useEffect(() => {
    return () => {
      procedural?.dispose();
    };
  }, [procedural]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  const ref = useRef<THREE.Group>(null);
  const st = useRef({ phase: 0, yaw: 0, prevYaw: 0, roll: 0, pitch: 0, turn: 0, fear: 0, rim: 0.4, init: false });

  useFrame((_, rawDt) => {
    const g = ref.current;
    if (!g) return;
    const dt = Math.min(rawDt, 0.1);
    const s = st.current;
    g.visible = F.sharkVis > 0.01;
    if (!g.visible) return;

    if (!s.init) {
      s.yaw = F.sharkYaw;
      s.prevYaw = F.sharkYaw;
      s.pitch = F.sharkPitch;
      s.init = true;
    }

    // Smooth thunniform swim cycle + banking roll into turns
    s.phase += dt * F.sharkFreq * Math.PI * 2;
    s.yaw = damp(s.yaw, F.sharkYaw, 3.4, dt);
    const yawRate = (s.yaw - s.prevYaw) / Math.max(dt, 1e-3);
    s.prevYaw = s.yaw;
    const twitchBank = F.sharkTwitch * 0.22;
    const targetRoll = clamp(-yawRate * 0.48 + twitchBank, -0.58, 0.58);
    s.roll = damp(s.roll, targetRoll, 3.2, dt);
    s.turn = damp(s.turn, clamp(yawRate * 0.24, -0.38, 0.38), 4.2, dt);
    s.pitch = damp(s.pitch, F.sharkPitch, 2.7, dt);
    s.fear = damp(s.fear, F.sharkFear, 2.4, dt);

    // Dynamic Fresnel rim light so the shark's predatory silhouette reads sharply
    // from surface through twilight (128m-1,200m), scale reveal, and abandonment
    const deepBlend = smoothstep(80, 750, F.depth);
    const abyssBlend = smoothstep(900, 2600, F.depth);
    const lightFloor = Math.max(F.sun * 0.55, F.hemi * 0.72, F.key * 0.9, F.lamp * 0.85, 0.44);
    const targetRim = clamp(0.32 + lightFloor * 0.46, 0.32, 0.78) * (1 - F.blackout);
    s.rim = damp(s.rim, targetRim, 3.5, dt);

    uniforms.uPhase.value = s.phase;
    uniforms.uAmp.value = 0.185 * F.sharkAmp;
    uniforms.uTurn.value = s.turn;
    uniforms.uFinDrop.value = damp(uniforms.uFinDrop.value, clamp(F.sharkFear * 0.95 + F.sharkTwitch * 0.25, 0, 1.1), 2.4, dt);
    uniforms.uCaustic.value = F.caustic;
    uniforms.uTime.value = S.time;
    uniforms.uFear.value = s.fear;
    uniforms.uRim.value = s.rim;
    uniforms.uRimColor.value.copy(RIM_SURFACE).lerp(RIM_TWILIGHT, deepBlend).lerp(RIM_DEEP, abyssBlend);

    g.position.copy(F.sharkPos);
    g.rotation.set(s.roll, s.yaw, s.pitch, 'YZX');
  });

  return (
    <group ref={ref}>
      <mesh geometry={geometry} material={material} frustumCulled={false} />
    </group>
  );
}
