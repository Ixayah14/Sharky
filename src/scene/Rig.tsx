import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { F, S } from '../core/store';
import { damp, noise1, smoothstep } from '../core/tracks';
import { NOISE_GLSL, U } from './uniforms';

const tmp = {
  local: new THREE.Vector3(),
  look: new THREE.Vector3(),
  world: new THREE.Vector3(),
  lookW: new THREE.Vector3(),
  fwd: new THREE.Vector3(),
  right: new THREE.Vector3(),
  up: new THREE.Vector3(),
  ray: new THREE.Vector3(),
  shark: new THREE.Vector3(),
  yAxis: new THREE.Vector3(0, -1, 0),
};

function createBeamMaterial(color: string, alpha: number, power: number, falloff: number, length: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uI: { value: 0 },
      uTime: U.uTime,
      uColor: { value: new THREE.Color(color) },
      uAlpha: { value: alpha },
      uPower: { value: power },
      uFalloff: { value: falloff },
      uLen: { value: length },
    },
    vertexShader: /* glsl */ `
      uniform float uLen;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWorld;
      void main(){
        vAlong = clamp(-position.y / uLen, 0.0, 1.0);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uI;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uPower;
      uniform float uFalloff;
      varying float vAlong;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vWorld;
      ${NOISE_GLSL}
      void main(){
        float facing = pow(abs(dot(normalize(vN), normalize(vV))), uPower);
        float entry = smoothstep(0.0, 0.048, vAlong);
        float decay = pow(max(0.0, 1.0 - vAlong), uFalloff);
        // Drifting abyssal haze & particulate scatter so sweeping the beam slices through water.
        float mist = 0.72 + 0.28 * snoise(vWorld * 0.28 + vec3(0.0, uTime * 0.14, uTime * 0.07));
        float motes = 0.84 + 0.16 * snoise(vWorld * 0.82 - vec3(uTime * 0.08, uTime * 0.22, 0.0));
        float hotspot = 1.0 + 0.65 * exp(-vAlong * 5.0);
        float a = facing * entry * decay * mist * motes * hotspot * uI * uAlpha;
        vec3 col = mix(uColor * 1.15, uColor * 0.78, vAlong);
        gl_FragColor = vec4(col * a, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Rig space. Children move with the descent (x travels with the current,
 * y follows depth). The camera is damped in rig space so it feels heavy
 * without lagging behind the rig.
 */
export function Rig({ children }: { children: ReactNode }) {
  const rig = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.SpotLight>(null);
  const lampBeam = useRef<THREE.Mesh>(null);
  const beamOuter = useRef<THREE.Mesh>(null);
  const beamCore = useRef<THREE.Mesh>(null);
  const st = useRef({ init: false, fov: 50, fx: 0, fy: 0, pushOff: 0, pushRoll: 0 });
  const camLocal = useMemo(() => new THREE.Vector3(), []);
  const lookLocal = useMemo(() => new THREE.Vector3(), []);

  const beams = useMemo(() => {
    const outerGeo = new THREE.ConeGeometry(5.8, 22, 48, 16, true);
    outerGeo.translate(0, -11, 0);
    const coreGeo = new THREE.ConeGeometry(2.4, 20, 40, 12, true);
    coreGeo.translate(0, -10, 0);
    const lampGeo = new THREE.ConeGeometry(6.8, 18, 40, 8, true);
    lampGeo.translate(0, -9, 0);

    const outerMat = createBeamMaterial('#7cc8f2', 0.115, 1.75, 1.55, 22);
    const coreMat = createBeamMaterial('#dff2ff', 0.195, 2.2, 1.95, 20);
    const lampMat = createBeamMaterial('#dbe6df', 0.055, 1.9, 1.75, 18);

    return { outerGeo, coreGeo, lampGeo, outerMat, coreMat, lampMat };
  }, []);

  useEffect(
    () => () => {
      beams.outerGeo.dispose();
      beams.coreGeo.dispose();
      beams.lampGeo.dispose();
      beams.outerMat.dispose();
      beams.coreMat.dispose();
      beams.lampMat.dispose();
    },
    [beams],
  );

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const cam = camera as THREE.PerspectiveCamera;
    const s = st.current;
    const g = rig.current;
    if (g) g.position.set(F.rigX, F.rigY, 0);

    const lambda = S.reducedMotion ? 6 : 2.1;
    if (!s.init) {
      camLocal.copy(F.camPos);
      lookLocal.copy(F.camLook);
      s.fov = F.fov;
      s.init = true;
    }
    camLocal.x = damp(camLocal.x, F.camPos.x, lambda, dt);
    camLocal.y = damp(camLocal.y, F.camPos.y, lambda, dt);
    camLocal.z = damp(camLocal.z, F.camPos.z, lambda, dt);
    lookLocal.x = damp(lookLocal.x, F.camLook.x, lambda * 1.3, dt);
    lookLocal.y = damp(lookLocal.y, F.camLook.y, lambda * 1.3, dt);
    lookLocal.z = damp(lookLocal.z, F.camLook.z, lambda * 1.3, dt);
    s.fov = damp(s.fov, F.fov, 2.5, dt);

    // Breathing handheld drift, impulse shake, and THUMP 2 hydrodynamic sideways shove.
    const t = S.time;
    const breathe = S.reducedMotion ? 0 : 1;
    s.pushOff = damp(s.pushOff, F.pushVel * 0.24 * breathe, 2.8, dt);
    s.pushRoll = damp(s.pushRoll, -F.pushVel * 0.0085 * breathe, 2.4, dt);

    // Subtle heavy gimbal parallax while sweeping the abyssal flashlight.
    const flashLean = F.flash * breathe;

    tmp.local.copy(camLocal);
    tmp.local.x +=
      Math.sin(t * 0.21) * 0.08 * breathe +
      noise1(t * 14) * F.shake * 0.22 +
      s.pushOff +
      s.fx * 0.14 * flashLean;
    tmp.local.y +=
      Math.sin(t * 0.27 + 1) * 0.06 * breathe +
      noise1(t * 12 + 9) * F.shake * 0.28 +
      s.fy * 0.1 * flashLean;

    tmp.look.copy(lookLocal);
    tmp.look.x += s.pushOff * 0.55 + s.fx * 0.42 * flashLean;
    tmp.look.y += noise1(t * 10 + 3) * F.shake * 0.15 + s.fy * 0.28 * flashLean;

    tmp.world.set(F.rigX, F.rigY, 0).add(tmp.local);
    tmp.lookW.set(F.rigX, F.rigY, 0).add(tmp.look);
    cam.position.copy(tmp.world);
    cam.lookAt(tmp.lookW);
    if (Math.abs(s.pushRoll) > 1e-4) cam.rotateZ(s.pushRoll);
    if (Math.abs(cam.fov - s.fov) > 0.01) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    U.uCamPos.value.copy(cam.position);

    cam.getWorldDirection(tmp.fwd);
    tmp.right.setFromMatrixColumn(cam.matrixWorld, 0);
    tmp.up.setFromMatrixColumn(cam.matrixWorld, 1);

    // Focus: the shark while it is with us.
    tmp.shark.set(F.rigX, F.rigY, 0).add(F.sharkPos);
    if (F.sharkVis > 0.01) {
      F.focus = cam.position.distanceTo(tmp.shark);
      F.focusPoint.copy(tmp.shark);
    } else {
      F.focus = 10;
      F.focusPoint.copy(cam.position).addScaledVector(tmp.fwd, 10);
    }

    // Submersible lamp: warm-natural underwater beam mounted above-right to sculpt dorsal/flank contours.
    const L = lamp.current;
    if (L) {
      const lampGain = F.cliffVis > 0 ? 44 : 24;
      L.intensity = F.lamp * lampGain;
      L.visible = F.lamp > 0.01;
      L.position.copy(cam.position).addScaledVector(tmp.right, 0.55).addScaledVector(tmp.up, 0.28);
      L.target.position.copy(cam.position).addScaledVector(tmp.fwd, 12);
      L.target.updateMatrixWorld();
      U.uLampPos.value.copy(L.position);
      U.uLampDir.value.copy(tmp.fwd);
      U.uLamp.value = F.lamp;

      const lb = lampBeam.current;
      if (lb) {
        const deepVis = smoothstep(750, 1250, F.depth) * (1 - F.cliffVis * 0.45);
        const li = F.lamp * deepVis;
        lb.visible = li > 0.01;
        if (lb.visible) {
          lb.position.copy(L.position);
          lb.quaternion.setFromUnitVectors(tmp.yAxis, tmp.fwd);
          beams.lampMat.uniforms.uI.value = li;
        }
      }
    }

    // Cursor flashlight (weighted gimbal follow; organic exploratory sweep when idle or on touch).
    const idle = t - S.pointer.lastMove > 2.6;
    let tx = S.pointer.x;
    let ty = S.pointer.y;
    if (idle) {
      tx = Math.sin(t * 0.31) * 0.72 + Math.sin(t * 0.13) * 0.12;
      ty = Math.sin(t * 0.22 + 1.1) * 0.42 - 0.06;
    }
    const flashRate = idle ? 1.05 : 4.2;
    s.fx = damp(s.fx, tx, flashRate, dt);
    s.fy = damp(s.fy, ty, flashRate, dt);
    F.flashX = s.fx;
    F.flashY = s.fy;
    tmp.ray.set(s.fx, s.fy, 0.5).unproject(cam).sub(cam.position).normalize();
    const origin = U.uFlashPos.value
      .copy(cam.position)
      .addScaledVector(tmp.right, 0.48)
      .addScaledVector(tmp.up, -0.52)
      .addScaledVector(tmp.fwd, 0.15);
    const target = tmp.lookW.copy(cam.position).addScaledVector(tmp.ray, 14);
    U.uFlashDir.value.copy(target).sub(origin).normalize();
    U.uFlash.value = F.flash;

    const bo = beamOuter.current;
    const bc = beamCore.current;
    const flashVis = F.flash > 0.01;
    if (bo) {
      bo.visible = flashVis;
      if (flashVis) {
        bo.position.copy(origin);
        bo.quaternion.setFromUnitVectors(tmp.yAxis, U.uFlashDir.value);
        beams.outerMat.uniforms.uI.value = F.flash;
      }
    }
    if (bc) {
      bc.visible = flashVis;
      if (flashVis) {
        bc.position.copy(origin);
        bc.quaternion.setFromUnitVectors(tmp.yAxis, U.uFlashDir.value);
        beams.coreMat.uniforms.uI.value = F.flash;
      }
    }
  }, -1);

  return (
    <>
      <group ref={rig}>{children}</group>
      <spotLight ref={lamp} color="#f3ead8" angle={0.48} penumbra={0.86} decay={1.85} distance={55} />
      <mesh ref={lampBeam} geometry={beams.lampGeo} material={beams.lampMat} frustumCulled={false} renderOrder={4} />
      <mesh ref={beamOuter} geometry={beams.outerGeo} material={beams.outerMat} frustumCulled={false} renderOrder={5} />
      <mesh ref={beamCore} geometry={beams.coreGeo} material={beams.coreMat} frustumCulled={false} renderOrder={6} />
    </>
  );
}
