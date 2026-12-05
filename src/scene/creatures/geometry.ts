/**
 * Procedural creature geometry. Bodies are lofted from non-uniform cross-section
 * profiles with 3D anatomical sculpting (jaw recess, gill clefts, orbital brows,
 * caudal keels, whale wrinkles & dorsal knuckles), and fins are hydrofoil-tapered
 * bevelled extrusions. Merged into one draw call per creature with vertex colours
 * and an `aFin` mask (0 body, 1 pectoral, 2 dorsal, 3 caudal/fluke, 4 eye, 5 teeth/mouth).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Profile = (u: number) => { H: number; W: number; cy: number; ey: number; ez: number; belly: number };
type Sculptor = (u: number, yy: number, zz: number, th: number, pt: THREE.Vector3) => void;
type Colorer = (u: number, yy: number, side: number, th: number, out: THREE.Color) => void;

/** Build a smooth monotonically increasing station array with denser sampling in detail zones. */
function buildStations(nu: number, weight: (u: number) => number): number[] {
  const steps = Math.max(16, nu);
  const raw: number[] = [0];
  let acc = 0;
  const fine = steps * 4;
  for (let i = 1; i <= fine; i++) {
    const u = (i - 0.5) / fine;
    acc += weight(u);
    raw.push(acc);
  }
  const out: number[] = [0];
  for (let k = 1; k < steps; k++) {
    const target = (k / steps) * acc;
    let lo = 0;
    let hi = fine;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (raw[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const prev = raw[Math.max(0, lo - 1)];
    const cur = raw[lo];
    const frac = cur > prev ? (target - prev) / (cur - prev) : 0;
    out.push(THREE.MathUtils.clamp((Math.max(0, lo - 1) + frac) / fine, 0, 1));
  }
  out.push(1);
  return out;
}

function loftBody(
  nose: number,
  length: number,
  stations: number[] | number,
  nth: number,
  profile: Profile,
  colorer: Colorer,
  sculpt?: Sculptor,
) {
  const us =
    typeof stations === 'number'
      ? Array.from({ length: stations + 1 }, (_, i) => i / stations)
      : stations;
  const nu = us.length - 1;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const pt = new THREE.Vector3();

  for (let i = 0; i <= nu; i++) {
    const u = us[i];
    const { H, W, cy, ey, ez, belly } = profile(u);
    const x = nose - u * length;
    for (let j = 0; j < nth; j++) {
      const th = (j / nth) * Math.PI * 2;
      const s = Math.sin(th);
      const k = Math.cos(th);
      const yy = s >= 0 ? Math.pow(s, ey) : -Math.pow(-s, belly) * 0.82;
      const zz = Math.sign(k) * Math.pow(Math.abs(k), ez);
      pt.set(x, cy + H * yy, W * zz);
      if (sculpt) sculpt(u, yy, zz, th, pt);
      pos.push(pt.x, pt.y, pt.z);
      colorer(u, yy, Math.abs(zz), th, c);
      col.push(c.r, c.g, c.b);
    }
  }

  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nth; j++) {
      const a = i * nth + j;
      const b = i * nth + ((j + 1) % nth);
      const c2 = (i + 1) * nth + j;
      const d = (i + 1) * nth + ((j + 1) % nth);
      idx.push(a, c2, b, b, c2, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const ni = g.toNonIndexed();
  g.dispose();
  return ni;
}

/**
 * Hydrofoil-tapered fin: extruded from a 2D shape in XY (span along +Y or ±Y,
 * chord along X from +leading to -trailing), then sculpted so thickness tapers
 * smoothly from a flared muscular root to razor-thin trailing edge and crisp tips.
 */
function sculptedFin(
  shape: THREE.Shape,
  thick: number,
  opts?: {
    tipTaper?: number;
    rootFlare?: number;
    camber?: number;
    symmetricY?: boolean;
    curveSegments?: number;
  },
) {
  const tipTaper = opts?.tipTaper ?? 0.16;
  const rootFlare = opts?.rootFlare ?? 1.45;
  const camber = opts?.camber ?? 0;
  const symmetricY = opts?.symmetricY ?? false;

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: thick * 0.55,
    bevelSize: thick * 0.36,
    bevelSegments: 3,
    curveSegments: opts?.curveSegments ?? 18,
  });
  g.translate(0, 0, -thick / 2);
  g.deleteAttribute('uv');

  const p = g.attributes.position as THREE.BufferAttribute;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = symmetricY ? Math.max(Math.abs(minY), Math.abs(maxY), 1e-4) : Math.max(maxY - minY, 1e-4);
  const chordX = Math.max(maxX - minX, 1e-4);

  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Span factor: 0 at root, 1 at fin tip
    const span = symmetricY ? Math.abs(y) / spanY : THREE.MathUtils.clamp((y - minY) / spanY, 0, 1);
    // Chord factor: 0 at leading edge (maxX), 1 at trailing edge (minX)
    const chord = THREE.MathUtils.clamp((maxX - x) / chordX, 0, 1);
    // Hydrofoil section: thickest around 26% behind leading edge, sharp trailing edge
    const foil =
      chord < 0.28
        ? 0.55 + 0.45 * Math.sin((chord / 0.28) * (Math.PI * 0.5))
        : Math.pow(Math.max(0.08, 1 - (chord - 0.28) / 0.72), 0.78);
    // Span taper + flared root collar for seamless body blend
    const rootBoost = 1 + (rootFlare - 1) * Math.pow(Math.max(0, 1 - span / 0.24), 2.0);
    const spanScale = THREE.MathUtils.lerp(1, tipTaper, Math.pow(span, 0.82)) * rootBoost;
    const zNew = z * foil * spanScale + camber * span * span * (1 - chord * 0.35);
    p.setZ(i, zNew);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

function flipWinding(g: THREE.BufferGeometry) {
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute;
    const n = a.itemSize;
    const arr = a.array as Float32Array;
    for (let t = 0; t < a.count; t += 3) {
      for (let k = 0; k < n; k++) {
        const i1 = (t + 1) * n + k;
        const i2 = (t + 2) * n + k;
        const tmp = arr[i1];
        arr[i1] = arr[i2];
        arr[i2] = tmp;
      }
    }
    a.needsUpdate = true;
  }
  return g;
}

function mirrorZ(g: THREE.BufferGeometry) {
  const m = g.clone();
  m.scale(1, 1, -1);
  return flipWinding(m);
}

/** Paint a fin: dark above, pale below, optional dark ventral/outer tips and subtle mottling. */
function paintFin(
  g: THREE.BufferGeometry,
  top: THREE.Color,
  under: THREE.Color,
  finId: number,
  tipDark = 0,
  tipAxis: 'z' | 'y' = 'z',
) {
  g.computeVertexNormals();
  const n = g.attributes.normal as THREE.BufferAttribute;
  const p = g.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(n.count * 3);
  const fins = new Float32Array(n.count).fill(finId);
  const c = new THREE.Color();
  const darkTipCol = top.clone().multiplyScalar(0.38);

  let maxR = 0;
  for (let i = 0; i < p.count; i++) {
    maxR = Math.max(maxR, Math.abs(tipAxis === 'z' ? p.getZ(i) : p.getY(i)));
  }

  for (let i = 0; i < n.count; i++) {
    const ny = n.getY(i);
    const px = p.getX(i);
    const py = p.getY(i);
    const pz = p.getZ(i);
    c.copy(under).lerp(top, THREE.MathUtils.smoothstep(ny, -0.22, 0.24));
    // Subtle trailing-edge darkening & organic mottling
    const mott = 0.96 + 0.06 * Math.sin(px * 13.7 + py * 9.3 + pz * 7.1);
    c.multiplyScalar(mott);
    if (tipDark > 0 && maxR > 0) {
      const radial = Math.abs(tipAxis === 'z' ? pz : py) / maxR;
      const tip = THREE.MathUtils.smoothstep(radial, 0.68, 0.98);
      // Great whites have characteristically black ventral pectoral tips
      const underBias = ny < 0.15 ? 1.0 : 0.45;
      c.lerp(darkTipCol, tip * tipDark * underBias);
    }
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  g.setAttribute('aFin', new THREE.BufferAttribute(fins, 1));
  return g;
}

function tagBody(g: THREE.BufferGeometry, finId = 0) {
  g.setAttribute('aFin', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(finId), 1));
  return g;
}

/** Paint uniform vertex color + aFin ID onto an auxiliary non-indexed mesh. */
function paintSolid(g: THREE.BufferGeometry, color: THREE.Color, finId: number) {
  const ni = g.index ? g.toNonIndexed() : g;
  if (g.index) g.dispose();
  const cnt = ni.attributes.position.count;
  const cc = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) {
    cc[i * 3] = color.r;
    cc[i * 3 + 1] = color.g;
    cc[i * 3 + 2] = color.b;
  }
  ni.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  tagBody(ni, finId);
  ni.computeVertexNormals();
  return ni;
}

// ───────────────────────────────────────────────────────────────────────────
// Great white shark · 4.6 units nose to tail tip
// ───────────────────────────────────────────────────────────────────────────
export const SHARK_DIM = { nose: 2.25, len: 4.6 };

export function buildSharkGeometry(detail = 1) {
  const NOSE = SHARK_DIM.nose;
  const BODY = 3.55;

  // Anatomical Great White torpedo profile:
  // Sharper conical snout -> muscular raised shoulder hump (u ~ 0.30) -> slender caudal peduncle
  const sharkProfile: Profile = (u) => {
    const peak = 0.305;
    let f: number;
    let wf: number;
    if (u < peak) {
      const t = u / peak;
      // Sharper conical snout tip rising smoothly into massive gill/shoulder girth
      const cone = Math.pow(t, 0.72);
      const shoulder = Math.pow(Math.sin(t * Math.PI * 0.5), 0.58);
      f = THREE.MathUtils.lerp(cone, shoulder, THREE.MathUtils.smoothstep(t, 0.06, 0.42));
      wf = THREE.MathUtils.lerp(Math.pow(t, 0.68), Math.pow(Math.sin(t * Math.PI * 0.5), 0.55), 0.55);
    } else {
      const t = (u - peak) / (1 - peak);
      // Heavy muscular midsection tapering into narrow athletic peduncle
      f = 1 - 0.895 * Math.pow(t, 1.32);
      wf = 1 - 0.855 * Math.pow(t, 1.18);
    }
    // Slight dorsal crest hump right ahead of the first dorsal fin
    const shoulderHump = 1 + 0.065 * Math.exp(-Math.pow((u - 0.28) / 0.11, 2));
    // Precaudal dorsal notch just before the caudal fin
    const precaudal = 1 - 0.16 * Math.exp(-Math.pow((u - 0.965) / 0.022, 2));
    // Snout slightly upturned at the very tip, heavy ventral belly chest under pectorals
    const snoutLift = 0.045 * Math.exp(-Math.pow(u / 0.085, 2));
    const chestDrop = -0.045 * Math.exp(-Math.pow((u - 0.25) / 0.14, 2));
    return {
      H: 0.485 * f * shoulderHump * precaudal,
      W: 0.415 * wf,
      cy: -0.025 * (1 - u) + 0.025 * Math.sin(u * Math.PI) + snoutLift + chestDrop,
      ey: THREE.MathUtils.lerp(0.82, 0.94, THREE.MathUtils.smoothstep(u, 0.08, 0.5)),
      ez: THREE.MathUtils.lerp(0.76, 0.88, THREE.MathUtils.smoothstep(u, 0.06, 0.4)),
      belly: THREE.MathUtils.lerp(0.62, 0.82, THREE.MathUtils.smoothstep(u, 0.12, 0.55)),
    };
  };

  // Helper to evaluate recessed jaw cleft intensity (shared by sculptor & colorer)
  const jawCleftMask = (u: number, yy: number, side: number) => {
    // Arched ventral mouth starting at u = 0.052 (under snout) sweeping back to jaw corners at u = 0.155
    if (u < 0.042 || u > 0.172 || yy > 0.02) return 0;
    const t = THREE.MathUtils.clamp((u - 0.05) / 0.105, 0, 1);
    // U-shaped parabolic jaw arch: ventral center at front, rising toward jaw corners at rear
    const archY = THREE.MathUtils.lerp(-0.74, -0.14, Math.pow(t, 0.82));
    // Mouth width spans across belly at front and narrows to lateral corners at rear
    const halfBand = THREE.MathUtils.lerp(0.16, 0.045, t);
    const dy = Math.abs(yy - archY);
    const inArch = 1 - THREE.MathUtils.smoothstep(dy, halfBand * 0.25, halfBand * 1.45);
    const frontOpen = THREE.MathUtils.smoothstep(u, 0.046, 0.064) * (1 - THREE.MathUtils.smoothstep(u, 0.142, 0.166));
    const sideFade = t < 0.3 ? 1 : THREE.MathUtils.smoothstep(side, 0.12, 0.45);
    return inArch * frontOpen * sideFade;
  };

  // Sculpt 3D anatomical reliefs directly into the lofted mesh
  const sculptShark: Sculptor = (u, yy, zz, _th, pt) => {
    const side = Math.abs(zz);
    const sgnZ = zz >= 0 ? 1 : -1;

    // 1. Conical snout dorsal-ventral chisel & slight flat underside ahead of mouth
    if (u < 0.075 && yy < -0.15) {
      const flat = (1 - u / 0.075) * THREE.MathUtils.smoothstep(-yy, 0.15, 0.75);
      pt.y += 0.022 * flat;
    }

    // 2. Nasal pits (nares) on ventral-lateral snout (u ~ 0.042)
    const narU = (u - 0.041) / 0.009;
    const narY = (yy + 0.34) / 0.14;
    const narS = (side - 0.56) / 0.16;
    const narD2 = narU * narU + narY * narY + narS * narS;
    if (narD2 < 2.2) {
      const pit = Math.exp(-narD2 * 1.8);
      pt.y += 0.011 * pit;
      pt.z -= sgnZ * 0.012 * pit;
    }

    // 3. Recessed ventral jaw & mouth cleft with overhanging upper lip + lower chin curve
    const cleft = jawCleftMask(u, yy, side);
    if (cleft > 0.001) {
      // Deep inward carve forming a menacing dark open-slightly mouth recess
      pt.y += 0.056 * cleft;
      pt.z -= sgnZ * 0.036 * cleft * side;
      pt.x -= 0.028 * cleft;
    }
    // Muscular lower jaw chin bulge behind the cleft
    if (u > 0.075 && u < 0.19 && yy < -0.42) {
      const chin =
        Math.exp(-Math.pow((u - 0.12) / 0.045, 2)) *
        THREE.MathUtils.smoothstep(-yy, 0.42, 0.82) *
        (1 - side * 0.55);
      pt.y -= 0.026 * chin;
    }

    // 4. Deep-set orbital brow ridge & recessed eye socket (u ~ 0.106, yy ~ 0.34)
    const eyeU = (u - 0.106) / 0.016;
    const eyeY = (yy - 0.31) / 0.16;
    const eyeS = THREE.MathUtils.smoothstep(side, 0.6, 0.92);
    const eyeD2 = eyeU * eyeU + eyeY * eyeY;
    if (eyeD2 < 3.6 && eyeS > 0.01) {
      const socket = Math.exp(-eyeD2 * 1.35) * eyeS;
      pt.z -= sgnZ * 0.024 * socket;
      // Pronounced menacing supraorbital brow ridge just above the eye
      const browY = (yy - 0.47) / 0.12;
      const brow = Math.exp(-(eyeU * eyeU * 0.65 + browY * browY * 1.4)) * eyeS;
      pt.z += sgnZ * 0.018 * brow;
      pt.y += 0.01 * brow;
    }

    // 5. Five sculpted 3D gill-slit reliefs on both sides (u = 0.188 .. 0.272)
    if (u > 0.174 && u < 0.288 && side > 0.38 && yy > -0.46 && yy < 0.52) {
      const vertEnv =
        THREE.MathUtils.smoothstep(yy, -0.44, -0.22) * (1 - THREE.MathUtils.smoothstep(yy, 0.28, 0.5));
      const sideEnv = THREE.MathUtils.smoothstep(side, 0.42, 0.78);
      for (let k = 0; k < 5; k++) {
        // Slight backward curve on gill slits; 5th slit slightly shorter above pectoral root
        const uk = 0.188 + k * 0.0195 + 0.0055 * yy - 0.004 * yy * yy;
        const du = u - uk;
        const slit = Math.exp(-Math.pow(du / 0.0031, 2));
        // Raised anterior gill-septum lip immediately in front of each cleft
        const lip = Math.exp(-Math.pow((du + 0.0048) / 0.0036, 2));
        const fifthScale = k === 4 ? 0.85 : 1.0;
        pt.z += sgnZ * (-0.017 * slit + 0.0065 * lip) * vertEnv * sideEnv * fifthScale;
      }
    }

    // 6. Subtle muscular lateral torso ridge & dorsal spine fullness
    if (u > 0.22 && u < 0.78) {
      const midEnv = Math.sin(((u - 0.22) / 0.56) * Math.PI);
      const latMuscle = Math.exp(-Math.pow((yy - 0.12) / 0.28, 2)) * side;
      pt.z += sgnZ * 0.014 * latMuscle * midEnv;
    }

    // 7. Distinct lamnid caudal peduncle lateral keels (u = 0.78 .. 0.995)
    if (u > 0.77) {
      const keelU = THREE.MathUtils.smoothstep(u, 0.78, 0.91) * (1 - THREE.MathUtils.smoothstep(u, 0.96, 1.0));
      const keelBand = Math.exp(-Math.pow(yy / 0.21, 2));
      const keelOut = Math.pow(side, 1.4);
      pt.z += sgnZ * 0.088 * keelU * keelBand * keelOut;
    }
  };

  // Photorealistic pelagic Great White countershading palette
  const dorsalCrest = new THREE.Color('#273541');
  const dorsalSlate = new THREE.Color('#475a69');
  const flankMid = new THREE.Color('#647683');
  const bellyPale = new THREE.Color('#cdd7dc'); // Cool chalky off-white (doesn't clip under lamp)
  const gillShadow = new THREE.Color('#11171c');
  const mouthDark = new THREE.Color('#130c10');
  const scarPale = new THREE.Color('#8c9aa3');
  const scarDark = new THREE.Color('#242f38');
  const axilSpot = new THREE.Color('#1b242c');
  const tmp = new THREE.Color();

  const colorer: Colorer = (u, yy, side, th, out) => {
    // Organic jagged Great White countershading boundary (higher near head/pectoral, lower aft)
    const baseLine =
      -0.08 +
      0.06 * Math.sin(u * Math.PI * 1.4) +
      0.085 * Math.sin(u * 19.3 + 0.4) +
      0.045 * Math.sin(u * 47.1 + th * 2.0) +
      0.022 * Math.cos(u * 83.0 - th * 3.0);
    // Keep dorsal color sweeping slightly lower around eye and gill area like real C. carcharias
    const headDrop = -0.14 * Math.exp(-Math.pow((u - 0.14) / 0.08, 2));
    const boundary = baseLine + headDrop;
    const shade = THREE.MathUtils.smoothstep(yy, boundary - 0.065, boundary + 0.065);

    out.copy(bellyPale).lerp(flankMid, shade * 0.75);
    out.lerp(dorsalSlate, THREE.MathUtils.smoothstep(yy, boundary + 0.04, 0.48));
    out.lerp(dorsalCrest, THREE.MathUtils.smoothstep(yy, 0.48, 0.98) * 0.85);

    // Subtle organic pelagic mottling across dorsal skin
    const mott =
      1 +
      0.065 * Math.sin(u * 91.0 + th * 7.0) * Math.sin(u * 37.0 - th * 3.0) +
      0.03 * Math.cos(u * 149.0 + th * 11.0);
    out.multiplyScalar(mott);

    // Signature Great White dark axillary blotch just behind pectoral fin base (u ~ 0.30..0.35)
    const axD2 = Math.pow((u - 0.325) / 0.024, 2) + Math.pow((yy + 0.24) / 0.16, 2);
    if (axD2 < 2.5 && side > 0.5) {
      out.lerp(axilSpot, Math.exp(-axD2 * 1.6) * 0.65 * THREE.MathUtils.smoothstep(side, 0.5, 0.85));
    }

    // Healed battle scars (subtle oblique scratches on snout and flanks)
    const scar1 = Math.exp(-Math.pow((u - 0.22 - yy * 0.05) / 0.0038, 2)) * THREE.MathUtils.smoothstep(yy, -0.05, 0.25) * (1 - THREE.MathUtils.smoothstep(yy, 0.45, 0.62));
    const scar2 = Math.exp(-Math.pow((u - 0.44 + yy * 0.04) / 0.0042, 2)) * THREE.MathUtils.smoothstep(yy, 0.05, 0.35) * (1 - THREE.MathUtils.smoothstep(yy, 0.55, 0.72));
    const scar3 = Math.exp(-Math.pow((u - 0.082 - yy * 0.025) / 0.0028, 2)) * THREE.MathUtils.smoothstep(yy, -0.1, 0.18) * (1 - THREE.MathUtils.smoothstep(yy, 0.32, 0.45));
    const scarAmt = Math.min(1, (scar1 * 0.55 + scar2 * 0.48 + scar3 * 0.42) * THREE.MathUtils.smoothstep(side, 0.55, 0.85));
    if (scarAmt > 0.02) {
      out.lerp(scarPale, scarAmt * 0.55);
      // Thin shadow border next to scar
      out.lerp(scarDark, scarAmt * 0.15);
    }

    // Deep-set dark peri-orbital eye socket shadow
    const eyeD2 = Math.pow((u - 0.106) / 0.02, 2) + Math.pow((yy - 0.31) / 0.18, 2);
    if (eyeD2 < 2.2 && side > 0.55) {
      out.lerp(gillShadow, Math.exp(-eyeD2 * 1.4) * 0.72 * THREE.MathUtils.smoothstep(side, 0.55, 0.88));
    }

    // Nasal pit dark interior
    const narD2 = Math.pow((u - 0.041) / 0.008, 2) + Math.pow((yy + 0.34) / 0.12, 2) + Math.pow((side - 0.56) / 0.14, 2);
    if (narD2 < 1.8) {
      out.lerp(gillShadow, Math.exp(-narD2 * 2.0) * 0.88);
    }

    // 5 Gill clefts shaded dark inside the carved grooves
    if (u > 0.175 && u < 0.286 && side > 0.38 && yy > -0.45 && yy < 0.5) {
      const vertEnv =
        THREE.MathUtils.smoothstep(yy, -0.44, -0.22) * (1 - THREE.MathUtils.smoothstep(yy, 0.28, 0.5));
      for (let k = 0; k < 5; k++) {
        const uk = 0.188 + k * 0.0195 + 0.0055 * yy - 0.004 * yy * yy;
        const gDepth = Math.exp(-Math.pow((u - uk) / 0.0028, 2)) * vertEnv;
        if (gDepth > 0.02) out.lerp(gillShadow, Math.min(0.94, gDepth * 0.94));
      }
    }

    // Recessed ventral jaw dark cavity
    const cleft = jawCleftMask(u, yy, side);
    if (cleft > 0.02) {
      out.lerp(mouthDark, Math.min(0.96, cleft * 1.15));
    }

    // Caudal keel highlight edge
    if (u > 0.8) {
      const keelRim =
        THREE.MathUtils.smoothstep(u, 0.8, 0.92) *
        Math.exp(-Math.pow(yy / 0.18, 2)) *
        THREE.MathUtils.smoothstep(side, 0.72, 0.98);
      out.lerp(flankMid, keelRim * 0.45);
    }

    // Darkened conical snout tip
    out.lerp(tmp.copy(dorsalCrest), Math.max(0, 1 - u / 0.042) * 0.48);
  };

  // Concentrate cross-section rings on snout/mouth/eye/gills (0..0.32) and caudal keel (0.82..1.0)
  const sharkStations = buildStations(Math.round(250 * detail), (u) => {
    const headBoost = 2.6 * Math.exp(-Math.pow((u - 0.12) / 0.14, 2));
    const gillBoost = 2.4 * Math.exp(-Math.pow((u - 0.23) / 0.065, 2));
    const keelBoost = 1.4 * Math.exp(-Math.pow((u - 0.93) / 0.09, 2));
    return 1 + headBoost + gillBoost + keelBoost;
  });

  const body = tagBody(
    loftBody(NOSE, BODY, sharkStations, Math.round(48 * detail), sharkProfile, colorer, sculptShark),
    0,
  );
  const xAt = (u: number) => NOSE - u * BODY;
  const prof = sharkProfile;

  // ── First Dorsal Fin (tall, swept falcate Great White dorsal with free rear tip) ──
  const dShape = new THREE.Shape();
  dShape.moveTo(0.14, -0.1);
  dShape.bezierCurveTo(-0.04, 0.24, -0.22, 0.56, -0.44, 0.76);
  dShape.quadraticCurveTo(-0.49, 0.79, -0.52, 0.71);
  // Subtle concave scalloped trailing edge + free rear tip
  dShape.bezierCurveTo(-0.48, 0.46, -0.51, 0.22, -0.66, 0.05);
  dShape.quadraticCurveTo(-0.74, 0.01, -0.78, 0.04);
  dShape.lineTo(-0.62, -0.1);
  dShape.lineTo(0.14, -0.1);
  const dorsal = sculptedFin(dShape, 0.068, { tipTaper: 0.14, rootFlare: 1.65 });
  const pd = prof(0.325);
  dorsal.translate(xAt(0.325), pd.cy + pd.H - 0.045, 0);
  paintFin(dorsal, dorsalCrest, dorsalSlate, 2, 0.22, 'y');

  // ── Pectoral Fins (long, sweeping sickle hydrofoils with dark ventral tips) ──
  const pShape = new THREE.Shape();
  pShape.moveTo(0.16, -0.06);
  pShape.bezierCurveTo(0.08, 0.34, -0.16, 0.78, -0.56, 1.12);
  pShape.quadraticCurveTo(-0.62, 1.15, -0.58, 1.04);
  pShape.bezierCurveTo(-0.38, 0.64, -0.34, 0.32, -0.42, 0.02);
  pShape.lineTo(-0.36, -0.08);
  pShape.lineTo(0.16, -0.06);
  const pec = sculptedFin(pShape, 0.058, { tipTaper: 0.12, rootFlare: 1.75, camber: -0.04 });
  pec.rotateX(Math.PI / 2);
  pec.rotateX(0.38);
  pec.rotateY(-0.08);
  const pp = prof(0.265);
  pec.translate(xAt(0.265), pp.cy - 0.52 * pp.H, pp.W * 0.66);
  paintFin(pec, dorsalSlate, bellyPale, 1, 0.92, 'z');
  const pecL = paintFin(mirrorZ(pec), dorsalSlate, bellyPale, 1, 0.92, 'z');

  // ── Pelvic Fins ──
  const vShape = new THREE.Shape();
  vShape.moveTo(0.08, -0.04);
  vShape.quadraticCurveTo(-0.06, 0.18, -0.24, 0.3);
  vShape.quadraticCurveTo(-0.22, 0.12, -0.31, -0.02);
  vShape.lineTo(0.08, -0.04);
  const pel = sculptedFin(vShape, 0.036, { tipTaper: 0.18, rootFlare: 1.5 });
  pel.rotateX(Math.PI / 2);
  pel.rotateX(0.92);
  const pv = prof(0.615);
  pel.translate(xAt(0.615), pv.cy - 0.72 * pv.H, pv.W * 0.42);
  paintFin(pel, dorsalSlate, bellyPale, 0, 0.35, 'z');
  const pelL = paintFin(mirrorZ(pel), dorsalSlate, bellyPale, 0, 0.35, 'z');

  // ── Second Dorsal & Anal Fin ──
  const sShape = new THREE.Shape();
  sShape.moveTo(0.04, -0.04);
  sShape.quadraticCurveTo(-0.04, 0.09, -0.12, 0.14);
  sShape.quadraticCurveTo(-0.11, 0.04, -0.18, -0.02);
  sShape.lineTo(0.04, -0.04);
  const d2 = sculptedFin(sShape, 0.024, { tipTaper: 0.16, rootFlare: 1.4 });
  const p2 = prof(0.79);
  d2.translate(xAt(0.79), p2.cy + p2.H - 0.015, 0);
  paintFin(d2, dorsalCrest, dorsalSlate, 0);

  const anal = sculptedFin(sShape, 0.024, { tipTaper: 0.16, rootFlare: 1.4 });
  anal.rotateX(Math.PI);
  const p3 = prof(0.82);
  anal.translate(xAt(0.82), p3.cy - p3.H * 0.76 + 0.015, 0);
  paintFin(anal, dorsalSlate, bellyPale, 0);

  // ── Caudal Fin (asymmetric crescent/lunate mackerel-shark tail with subterminal notch) ──
  const cShape = new THREE.Shape();
  cShape.moveTo(0.18, 0.1);
  // Sweeping upper lobe leading edge
  cShape.bezierCurveTo(-0.12, 0.38, -0.52, 0.82, -0.88, 1.14);
  cShape.quadraticCurveTo(-0.92, 1.14, -0.88, 1.04);
  // Subterminal notch near tip of upper lobe (signature Great White anatomical detail)
  cShape.lineTo(-0.76, 0.86);
  cShape.lineTo(-0.81, 0.83);
  cShape.bezierCurveTo(-0.62, 0.56, -0.48, 0.24, -0.42, 0.02);
  // Lower lobe (slightly shorter, muscular crescent)
  cShape.bezierCurveTo(-0.47, -0.24, -0.58, -0.56, -0.74, -0.9);
  cShape.quadraticCurveTo(-0.76, -0.94, -0.69, -0.88);
  cShape.bezierCurveTo(-0.36, -0.56, -0.08, -0.26, 0.18, -0.09);
  cShape.lineTo(0.18, 0.1);
  const caudal = sculptedFin(cShape, 0.052, { tipTaper: 0.12, rootFlare: 1.6, symmetricY: true });
  caudal.translate(xAt(1) + 0.06, prof(1).cy, 0);
  paintFin(caudal, dorsalCrest, dorsalSlate, 3, 0.28, 'y');

  // ── Deep-set Glossy Obsidian Eyes (aFin = 4 -> glossy wet specular override in shader) ──
  const eyeGeo = new THREE.SphereGeometry(0.038, 16, 12);
  eyeGeo.deleteAttribute('uv');
  const pe = prof(0.106);
  const eyeYy = 0.31;
  const eyeSin = Math.pow(eyeYy, 1 / pe.ey);
  const ezSurf = pe.W * Math.pow(Math.max(0.01, Math.cos(Math.asin(Math.min(0.99, eyeSin)))), pe.ez);
  const eyeBlack = new THREE.Color('#020406');

  const eyeR = eyeGeo.clone();
  eyeR.scale(1.08, 0.96, 0.88);
  eyeR.translate(xAt(0.106), pe.cy + eyeYy * pe.H, ezSurf - 0.024);
  const eyeL = eyeGeo.clone();
  eyeL.scale(1.08, 0.96, 0.88);
  eyeL.translate(xAt(0.106), pe.cy + eyeYy * pe.H, -(ezSurf - 0.024));
  eyeGeo.dispose();

  const eyeRn = paintSolid(eyeR, eyeBlack, 4);
  const eyeLn = paintSolid(eyeL, eyeBlack, 4);

  // ── Subtle Serrated Upper & Lower Tooth-Line Rim (tucked inside recessed ventral jaw) ──
  const toothGeos: THREE.BufferGeometry[] = [];
  const toothCol = new THREE.Color('#d8dad2');
  const numUpper = 11;
  for (let i = 0; i < numUpper; i++) {
    const frac = i / (numUpper - 1); // 0..1 from left jaw corner around front to right jaw corner
    const ang = (frac - 0.5) * Math.PI * 0.86; // -0.43pi .. +0.43pi
    const uTooth = 0.06 + (1 - Math.cos(ang)) * 0.072;
    const pt = prof(uTooth);
    const tArch = THREE.MathUtils.clamp((uTooth - 0.05) / 0.105, 0, 1);
    const archY = THREE.MathUtils.lerp(-0.7, -0.17, Math.pow(tArch, 0.82));
    const widthAt = pt.W * Math.pow(Math.max(0.05, Math.sqrt(Math.max(0, 1 - archY * archY))), pt.ez);
    const zPos = Math.sin(ang) * widthAt * 0.86;
    const yPos = pt.cy + archY * pt.H + 0.022;
    const xPos = xAt(uTooth) - 0.008;
    const size = THREE.MathUtils.lerp(0.023, 0.014, Math.abs(frac - 0.5) * 2);

    const cone = new THREE.ConeGeometry(size * 0.52, size * 1.38, 4, 1);
    cone.deleteAttribute('uv');
    // Point tooth downward & slightly inward into the dark jaw cavity
    cone.rotateX(Math.PI);
    cone.rotateZ(0.18);
    cone.rotateY(-ang * 0.65);
    cone.translate(xPos, yPos, zPos);
    toothGeos.push(paintSolid(cone, toothCol, 5));
  }

  const parts = [body, dorsal, pec, pecL, pel, pelL, d2, anal, caudal, eyeRn, eyeLn, ...toothGeos];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Shark geometry merge failed');
  merged.computeBoundingSphere();
  merged.boundingSphere!.radius += 1.4;
  return merged;
}

// ───────────────────────────────────────────────────────────────────────────
// Sperm whale (Physeter macrocephalus) · 16.4 units
// ───────────────────────────────────────────────────────────────────────────
export const WHALE_DIM = { nose: 8, len: 16.4 };

export function buildWhaleGeometry() {
  const NOSE = WHALE_DIM.nose;
  const BODY = 14.5;

  // Massive squared spermaceti head (front 36%) -> rounded dorsal hump + spine knuckles -> broad flukes
  const profile: Profile = (u) => {
    // Blunt, squared-off vertical prow characteristic of a bull sperm whale
    const front = Math.pow(Math.min(1, u / 0.028), 0.32);
    // Distinct thick rounded dorsal hump at u ~ 0.62
    const hump = 1 + 0.135 * Math.exp(-Math.pow((u - 0.615) / 0.028, 2));
    // 4 smaller dorsal knuckles marching down the spine aft of the hump
    let knuckles = 0;
    for (let k = 0; k < 4; k++) {
      const uk = 0.695 + k * 0.048;
      knuckles += 0.042 * Math.exp(-Math.pow((u - uk) / 0.011, 2));
    }
    const bodyF = u < 0.39 ? 1 + 0.03 * Math.sin((u / 0.39) * Math.PI) : 1 - 0.875 * Math.pow((u - 0.39) / 0.61, 1.36);
    const wF = u < 0.37 ? 0.94 + 0.08 * Math.sin((u / 0.37) * Math.PI) : 1 - 0.895 * Math.pow((u - 0.37) / 0.63, 1.18);
    // Boxy-tall head transitioning to rounded oval body
    const box = THREE.MathUtils.smoothstep(u, 0.24, 0.52);
    return {
      H: 1.88 * front * bodyF * (hump + knuckles),
      W: 1.48 * front * wF,
      cy: 0.18 * (1 - u) + 0.1 * Math.exp(-Math.pow((u - 0.08) / 0.14, 2)),
      ey: THREE.MathUtils.lerp(0.42, 0.92, box),
      ez: THREE.MathUtils.lerp(0.48, 0.86, box),
      belly: THREE.MathUtils.lerp(0.5, 0.82, box),
    };
  };

  const sculptWhale: Sculptor = (u, yy, zz, th, pt) => {
    const side = Math.abs(zz);
    const sgnZ = zz >= 0 ? 1 : -1;

    // 1. Overhanging squared spermaceti brow & narrow underslung lower jaw (u = 0.03 .. 0.33)
    if (u < 0.34 && yy < -0.25) {
      const jawEnv = THREE.MathUtils.smoothstep(u, 0.025, 0.075) * (1 - THREE.MathUtils.smoothstep(u, 0.27, 0.34));
      const under = THREE.MathUtils.smoothstep(-yy, 0.25, 0.85);
      // Narrow the ventral lower jaw inward dramatically like a real sperm whale
      pt.z -= sgnZ * 0.56 * jawEnv * under * side;
      pt.y += 0.22 * jawEnv * THREE.MathUtils.smoothstep(-yy, 0.22, 0.52) * (1 - THREE.MathUtils.smoothstep(-yy, 0.55, 0.82));
    }
    // Slight forward brow overhang on the blunt forehead
    if (u < 0.08 && yy > 0.1) {
      pt.x += 0.24 * (1 - u / 0.08) * THREE.MathUtils.smoothstep(yy, 0.1, 0.8);
    }

    // 2. Sculpted eye boss low on the head near the corner of the jaw (u ~ 0.26, yy ~ -0.24)
    const eyeD2 = Math.pow((u - 0.265) / 0.022, 2) + Math.pow((yy + 0.22) / 0.14, 2);
    if (eyeD2 < 2.4 && side > 0.65) {
      pt.z += sgnZ * 0.075 * Math.exp(-eyeD2 * 1.5) * THREE.MathUtils.smoothstep(side, 0.65, 0.95);
    }

    // 3. Corrugated prune-like flank wrinkles across the posterior two-thirds (u = 0.30 .. 0.88)
    if (u > 0.28 && u < 0.9) {
      const wEnv = THREE.MathUtils.smoothstep(u, 0.28, 0.44) * (1 - THREE.MathUtils.smoothstep(u, 0.8, 0.9));
      const flank = THREE.MathUtils.smoothstep(side, 0.25, 0.85);
      // Oblique corrugated skin folds
      const corrug =
        Math.sin(u * 135.0 + yy * 5.2 + Math.sin(th * 3.0) * 1.4) * 0.038 +
        Math.sin(u * 62.0 - yy * 3.8) * 0.028;
      pt.z += sgnZ * corrug * wEnv * flank;
      pt.y += corrug * 0.35 * wEnv * (1 - flank * 0.5);
    }

    // 4. Ventral post-anal keel near the tail stock (u = 0.72 .. 0.94)
    if (u > 0.7 && u < 0.95 && yy < -0.5) {
      const keel =
        Math.sin(((u - 0.7) / 0.25) * Math.PI) * THREE.MathUtils.smoothstep(-yy, 0.5, 0.95) * (1 - side);
      pt.y -= 0.14 * keel;
    }
  };

  const skin = new THREE.Color('#3f4852');
  const dark = new THREE.Color('#232a32');
  const jawPale = new THREE.Color('#8e9597');
  const scarCol = new THREE.Color('#7f8a92');

  const colorer: Colorer = (u, yy, side, th, out) => {
    out.copy(skin).lerp(dark, THREE.MathUtils.smoothstep(yy, 0.15, 0.95) * 0.65);

    // Corrugated wrinkle crevice shading matching the sculpted folds
    const wEnv = THREE.MathUtils.smoothstep(u, 0.28, 0.44) * (1 - THREE.MathUtils.smoothstep(u, 0.82, 0.92));
    const corrug = Math.sin(u * 135.0 + yy * 5.2 + Math.sin(th * 3.0) * 1.4);
    out.multiplyScalar(1 + 0.11 * corrug * wEnv);

    // Giant-squid battle scars across the massive squared head & flanks
    const squidRake1 =
      Math.exp(-Math.pow((u - 0.11 - yy * 0.04) / 0.0045, 2)) *
      THREE.MathUtils.smoothstep(side, 0.55, 0.9) *
      THREE.MathUtils.smoothstep(yy, -0.2, 0.5);
    const squidRake2 =
      Math.exp(-Math.pow((u - 0.17 + yy * 0.03) / 0.004, 2)) *
      THREE.MathUtils.smoothstep(side, 0.5, 0.88) *
      THREE.MathUtils.smoothstep(yy, -0.3, 0.4);
    const suckerMott =
      Math.max(0, Math.sin(u * 78.0 + th * 9.0) * Math.cos(u * 53.0 - th * 5.0) - 0.62) *
      2.2 *
      (1 - THREE.MathUtils.smoothstep(u, 0.25, 0.48));
    const scar = Math.min(1, squidRake1 * 0.65 + squidRake2 * 0.55 + suckerMott * 0.45);
    if (scar > 0.02) out.lerp(scarCol, scar * 0.55);

    // Pale mottled lower jaw lip (signature sperm whale marking)
    if (u > 0.04 && u < 0.31 && yy < -0.52 && side < 0.55) {
      const lip = THREE.MathUtils.smoothstep(-yy, 0.52, 0.78) * (1 - THREE.MathUtils.smoothstep(side, 0.28, 0.55));
      out.lerp(jawPale, lip * 0.68);
    }
  };

  const whaleStations = buildStations(180, (u) => {
    const prow = 2.0 * Math.exp(-Math.pow(u / 0.08, 2));
    const hump = 1.4 * Math.exp(-Math.pow((u - 0.62) / 0.08, 2));
    return 1 + prow + hump;
  });

  const body = tagBody(loftBody(NOSE, BODY, whaleStations, 42, profile, colorer, sculptWhale), 0);
  const xAt = (u: number) => NOSE - u * BODY;

  // ── Broad Horizontal Flukes with Deep Median Notch ──
  const f = new THREE.Shape();
  f.moveTo(0.32, 0);
  f.bezierCurveTo(-0.18, 0.88, -0.68, 1.78, -1.28, 2.38);
  f.quadraticCurveTo(-1.38, 2.42, -1.35, 2.26);
  // Broad straight-slightly-convex trailing edge curving into deep median V-notch
  f.bezierCurveTo(-1.12, 1.4, -1.18, 0.55, -1.24, 0.14);
  f.lineTo(-0.92, 0);
  f.lineTo(-1.24, -0.14);
  f.bezierCurveTo(-1.18, -0.55, -1.12, -1.4, -1.35, -2.26);
  f.quadraticCurveTo(-1.38, -2.42, -1.28, -2.38);
  f.bezierCurveTo(-0.68, -1.78, -0.18, -0.88, 0.32, 0);
  const fluke = sculptedFin(f, 0.16, { tipTaper: 0.18, rootFlare: 1.55, symmetricY: true });
  fluke.rotateX(Math.PI / 2);
  fluke.translate(xAt(1) + 0.15, profile(1).cy, 0);
  paintFin(fluke, dark, skin, 3, 0.2, 'z');

  // ── Stubby Paddle-like Pectoral Flippers ──
  const fl = new THREE.Shape();
  fl.moveTo(0.22, -0.06);
  fl.bezierCurveTo(0.14, 0.45, -0.1, 0.88, -0.44, 0.94);
  fl.bezierCurveTo(-0.68, 0.92, -0.66, 0.42, -0.52, -0.04);
  fl.lineTo(0.22, -0.06);
  const flip = sculptedFin(fl, 0.12, { tipTaper: 0.25, rootFlare: 1.5 });
  flip.rotateX(Math.PI / 2);
  flip.rotateX(0.58);
  const pf = profile(0.35);
  flip.translate(xAt(0.35), pf.cy - pf.H * 0.56, pf.W * 0.78);
  paintFin(flip, dark, skin, 1);
  const flipL = paintFin(mirrorZ(flip), dark, skin, 1);

  const parts = [body, fluke, flip, flipL];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Whale geometry merge failed');
  merged.computeBoundingSphere();
  merged.boundingSphere!.radius += 3.5;
  return merged;
}

// ───────────────────────────────────────────────────────────────────────────
// Small schooling baitfish (sleek silvery sardine / mackerel, instanced)
// ───────────────────────────────────────────────────────────────────────────
export function buildFishGeometry() {
  // Sleeker fusiform sardine proportions (longer, slimmer, pointed snout, narrow tail stock)
  const prof: Profile = (u) => {
    const f =
      u < 0.32
        ? Math.pow(Math.sin(((u / 0.32) * Math.PI) / 2), 0.68)
        : Math.pow(Math.max(0, 1 - (u - 0.32) / 0.68), 0.92);
    return {
      H: 0.031 * f + 0.0022,
      W: 0.0115 * f + 0.0014,
      cy: 0.0015 * Math.sin(u * Math.PI),
      ey: 0.88,
      ez: 0.86,
      belly: 0.82,
    };
  };

  const bellySilver = new THREE.Color('#eef7fc');
  const flankSilver = new THREE.Color('#c7dfeb');
  const backBlue = new THREE.Color('#3b7391');
  const dorsalDark = new THREE.Color('#1c3c52');
  const eyeSpot = new THREE.Color('#0a141c');

  const body = loftBody(0.14, 0.27, 16, 10, prof, (u, yy, side, _th, out) => {
    out.copy(bellySilver).lerp(flankSilver, THREE.MathUtils.smoothstep(yy, -0.35, 0.25));
    out.lerp(backBlue, THREE.MathUtils.smoothstep(yy, 0.28, 0.68));
    out.lerp(dorsalDark, THREE.MathUtils.smoothstep(yy, 0.68, 0.98) * 0.85);
    // Subtle dark eye spot near head
    const eyeD2 = Math.pow((u - 0.14) / 0.055, 2) + Math.pow((yy - 0.15) / 0.28, 2);
    if (eyeD2 < 1.2 && side > 0.65) out.lerp(eyeSpot, Math.exp(-eyeD2 * 2.2) * 0.8);
  });

  // Crisp deeply-forked mackerel tail fin
  const t = new THREE.Shape();
  t.moveTo(0.01, 0.006);
  t.lineTo(-0.082, 0.048);
  t.lineTo(-0.042, 0);
  t.lineTo(-0.082, -0.048);
  t.lineTo(0.01, -0.006);
  t.lineTo(0.01, 0.006);
  const tail = new THREE.ShapeGeometry(t);
  tail.deleteAttribute('uv');
  tail.translate(-0.125, 0, 0);
  const tailN = tail.toNonIndexed();
  tail.dispose();
  const tailCol = new THREE.Color('#88aec2');
  const tCnt = tailN.attributes.position.count;
  const tCc = new Float32Array(tCnt * 3);
  for (let i = 0; i < tCnt; i++) {
    tCc[i * 3] = tailCol.r;
    tCc[i * 3 + 1] = tailCol.g;
    tCc[i * 3 + 2] = tailCol.b;
  }
  tailN.setAttribute('color', new THREE.BufferAttribute(tCc, 3));
  tailN.computeVertexNormals();

  // Subtle swept dorsal fin silhouette
  const d = new THREE.Shape();
  d.moveTo(0.025, 0);
  d.lineTo(-0.022, 0.024);
  d.lineTo(-0.042, 0);
  d.lineTo(0.025, 0);
  const dorsal = new THREE.ShapeGeometry(d);
  dorsal.deleteAttribute('uv');
  dorsal.translate(0.015, 0.027, 0);
  const dorsalN = dorsal.toNonIndexed();
  dorsal.dispose();
  const dCnt = dorsalN.attributes.position.count;
  const dCc = new Float32Array(dCnt * 3);
  for (let i = 0; i < dCnt; i++) {
    dCc[i * 3] = backBlue.r;
    dCc[i * 3 + 1] = backBlue.g;
    dCc[i * 3 + 2] = backBlue.b;
  }
  dorsalN.setAttribute('color', new THREE.BufferAttribute(dCc, 3));
  dorsalN.computeVertexNormals();

  const merged = mergeGeometries([body, tailN, dorsalN], false);
  body.dispose();
  tailN.dispose();
  dorsalN.dispose();
  if (!merged) throw new Error('Fish geometry merge failed');
  return merged;
}
