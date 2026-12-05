import { useLayoutEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { Bloom, DepthOfField, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing';
import * as THREE from 'three';
import { F, type Quality } from '../core/store';
import { QUALITY } from '../core/quality';
import { Environment } from './Environment';
import { Rig } from './Rig';
import { Particles } from './Particles';
import { Shark } from './creatures/Shark';
import { Whale } from './creatures/Whale';
import { Fish } from './creatures/Fish';
import { Colossus } from './Colossus';
import { Eyes, Silhouettes } from './Apparitions';

function ReadySignal({ onReady }: { onReady: () => void }) {
  const n = useRef(0);
  useFrame(() => {
    n.current++;
    if (n.current === 4) onReady();
  });
  return null;
}

/** Keeps ACES Filmic tone mapping consistent across Low (no post) and Med/High (EffectComposer). */
function ToneMappingSync({ post }: { post: boolean }) {
  const { gl } = useThree();
  useLayoutEffect(() => {
    gl.toneMapping = post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.04;
  }, [gl, post]);
  return null;
}

function Post({ dof }: { dof: boolean }) {
  const dofRef = useRef<DepthOfFieldEffect>(null);
  useFrame(() => {
    const d = dofRef.current;
    if (d?.target) d.target.copy(F.focusPoint);
  });
  const bloom = <Bloom mipmapBlur luminanceThreshold={0.76} luminanceSmoothing={0.22} intensity={0.48} radius={0.72} />;
  const grain = <Noise premultiply blendFunction={BlendFunction.SCREEN} opacity={0.14} />;
  const vignette = <Vignette offset={0.3} darkness={0.72} />;
  const tone = <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />;
  if (dof) {
    return (
      <EffectComposer multisampling={0}>
        <DepthOfField ref={dofRef} target={[0, 0, 0]} worldFocusRange={7.5} bokehScale={2.2} />
        {bloom}
        {grain}
        {vignette}
        {tone}
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={0}>
      {bloom}
      {grain}
      {vignette}
      {tone}
    </EffectComposer>
  );
}

export default function Experience({
  quality,
  onReady,
  onDecline,
}: {
  quality: Quality;
  onReady: () => void;
  onDecline: () => void;
}) {
  const q = QUALITY[quality];
  return (
    <Canvas
      className="scene"
      dpr={q.dpr}
      camera={{ fov: 50, near: 0.1, far: 1500, position: [3, -5, 9] }}
      gl={{ antialias: !q.post, powerPreference: 'high-performance', alpha: false, stencil: false }}
      onCreated={({ gl }) => {
        gl.setClearColor(new THREE.Color('#03080d'));
        gl.toneMapping = q.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.04;
      }}
      aria-hidden="true"
    >
      <ToneMappingSync post={q.post} />
      <PerformanceMonitor
        onDecline={onDecline}
        flipflops={3}
        ms={400}
        iterations={16}
        threshold={0.75}
        bounds={() => [26, 52]}
      />
      <Environment />
      <Rig>
        <Shark detail={q.bodySeg} />
        <Whale />
        <Fish count={q.fish} />
        <Colossus />
        <Eyes />
        <Silhouettes />
      </Rig>
      <Particles count={q.particles} />
      {q.post ? <Post dof={q.dof} /> : null}
      <ReadySignal onReady={onReady} />
    </Canvas>
  );
}
