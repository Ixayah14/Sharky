import { useEffect, useMemo, useRef } from 'react';
import { F, S, bus } from '../core/store';
import { onTick } from '../core/scroll';
import { clamp, mulberry32 } from '../core/tracks';

type ScatterPt = {
  /** Normalized dish coordinates (-1..1). */
  u: number;
  v: number;
  /** Radial distance from dish center for wavefront reveal. */
  r: number;
  /** Relative brightness weight (0..1). */
  a: number;
  /** Point size multiplier. */
  s: number;
};

type Contour = {
  pts: { u: number; v: number; r: number }[];
  alpha: number;
};

type LeviathanData = {
  /** Outer leading-edge contour (index 0) + inner bathymetric contour arcs. */
  contours: Contour[];
  /** Closed polygon points for soft acoustic fill. */
  hull: { u: number; v: number }[];
  /** Dense organic acoustic-scatter point cloud. */
  scatter: ScatterPt[];
  /** Approximate leading-edge radial distance for wavefront timing. */
  minR: number;
};

/**
 * Generates an immense organic bathymetric acoustic return entering from the
 * right side of the sonar dish, matching Storyboard Frame 07.
 */
function buildLeviathan(
  seed: number,
  tipU: number,
  tipV: number,
  angle: number,
  scaleU: number,
  scaleV: number,
  scatterCount: number,
): LeviathanData {
  const rnd = mulberry32(seed);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  const toDish = (lx: number, ly: number) => {
    const sx = lx * scaleU;
    const sy = ly * scaleV;
    const u = tipU + sx * cosA - sy * sinA;
    const v = tipV + sx * sinA + sy * cosA;
    return { u, v, r: Math.hypot(u, v) };
  };

  // Organic colossal snout/forebody profile in local space: broad curved biological head
  // sweeping cleanly past the circular dish edge with zero straight-line corners.
  const profilePoint = (s: number, inset: number) => {
    const absS = Math.abs(s);
    const s2 = s * s;
    const ridge =
      0.026 * Math.sin(s * 6.5 + seed * 0.7) +
      0.015 * Math.cos(s * 12.0 + inset * 3.8) +
      0.02 * Math.sin(s * 2.8 - 0.4) * s2;
    const lx = inset + 0.56 * s2 + 0.16 * Math.pow(absS, 3) + ridge;
    const widthScale = 0.62 - inset * 0.11;
    const ly = s * Math.max(0.2, widthScale) + 0.022 * Math.sin(s * 4.8 + inset * 2.5);
    return toDish(lx, ly);
  };

  const contourInsets = [0, 0.036, 0.095, 0.17, 0.26, 0.37, 0.49, 0.63, 0.79, 0.96];
  const contours: Contour[] = contourInsets.map((inset, idx) => {
    const steps = idx === 0 ? 96 : 68;
    const pts: { u: number; v: number; r: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const s = -1.65 + (3.3 * i) / steps;
      pts.push(profilePoint(s, inset));
    }
    const alpha = idx === 0 ? 1 : clamp(0.46 * Math.pow(0.77, idx - 1), 0.06, 0.5);
    return { pts, alpha };
  });

  // Build closed hull polygon extending deep past the right rim of the clipped dish.
  const outer = contours[0].pts;
  const hull: { u: number; v: number }[] = outer.map((p) => ({ u: p.u, v: p.v }));
  const backA = toDish(2.6, 1.8);
  const backB = toDish(2.6, -1.8);
  hull.push({ u: backA.u, v: backA.v }, { u: backB.u, v: backB.v });

  // Dense organic sonar-scatter point cloud clustered heavily along the leading ridge
  // and trailing across the colossal flank in mottled bathymetric striations.
  const scatter: ScatterPt[] = [];
  for (let i = 0; i < scatterCount; i++) {
    const s = (rnd() * 2 - 1) * 1.55;
    // Skew heavily toward the leading acoustic edge (inset near 0) with deep interior speckle.
    const uRnd = rnd();
    const inset =
      uRnd < 0.36
        ? Math.pow(rnd(), 2.2) * 0.11
        : uRnd < 0.72
          ? 0.06 + Math.pow(rnd(), 1.5) * 0.48
          : 0.3 + rnd() * 0.92;
    const bandMod = 0.55 + 0.45 * Math.sin(inset * 22 + s * 5.5 + seed);
    const jitterX = (rnd() - 0.5) * 0.032;
    const jitterY = (rnd() - 0.5) * 0.036;
    const base = profilePoint(s, inset);
    const ptU = base.u + jitterX;
    const ptV = base.v + jitterY;
    const r = Math.hypot(ptU, ptV);
    if (r > 1.02) continue;
    const edgeWeight = Math.exp(-inset * 2.8);
    const alpha = clamp((0.18 + 0.78 * edgeWeight) * bandMod * (0.55 + rnd() * 0.45), 0.08, 1);
    const size = edgeWeight > 0.55 ? 0.9 + rnd() * 1.35 : 0.65 + rnd() * 1.1;
    scatter.push({ u: ptU, v: ptV, r, a: alpha, s: size });
  }

  let minR = 1;
  for (const p of outer) if (p.r < minR) minR = p.r;

  return { contours, hull, scatter, minR };
}

/** Crisp top-down great white shark dorsal silhouette icon (Contact 01 · 4.6 M). */
function drawSharkIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  alpha: number,
  flash: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);

  // Soft cyan phosphor halo around the contact
  ctx.shadowColor = `rgba(127, 211, 230, ${(0.75 * alpha).toFixed(3)})`;
  ctx.shadowBlur = size * (0.45 + flash * 0.6);

  // Main streamlined fuselage + pointed snout + lunate caudal fin
  ctx.beginPath();
  ctx.moveTo(1.0, 0); // snout tip
  ctx.bezierCurveTo(0.76, -0.15, 0.36, -0.22, -0.02, -0.18);
  ctx.bezierCurveTo(-0.36, -0.14, -0.62, -0.08, -0.82, -0.045);
  // Upper tail lobe
  ctx.lineTo(-1.08, -0.28);
  ctx.quadraticCurveTo(-0.96, -0.06, -0.88, 0);
  // Lower tail lobe
  ctx.quadraticCurveTo(-0.96, 0.06, -1.04, 0.24);
  ctx.lineTo(-0.82, 0.045);
  ctx.bezierCurveTo(-0.62, 0.08, -0.36, 0.14, -0.02, 0.18);
  ctx.bezierCurveTo(0.36, 0.22, 0.76, 0.15, 1.0, 0);
  ctx.closePath();

  // Left & right swept pectoral fins
  ctx.moveTo(0.32, -0.16);
  ctx.quadraticCurveTo(0.08, -0.64, -0.18, -0.62);
  ctx.quadraticCurveTo(-0.04, -0.34, -0.04, -0.17);
  ctx.closePath();

  ctx.moveTo(0.32, 0.16);
  ctx.quadraticCurveTo(0.08, 0.64, -0.18, 0.62);
  ctx.quadraticCurveTo(-0.04, 0.34, -0.04, 0.17);
  ctx.closePath();

  // Small pelvic fins
  ctx.moveTo(-0.34, -0.11);
  ctx.quadraticCurveTo(-0.46, -0.26, -0.56, -0.23);
  ctx.lineTo(-0.48, -0.09);
  ctx.closePath();

  ctx.moveTo(-0.34, 0.11);
  ctx.quadraticCurveTo(-0.46, 0.26, -0.56, 0.23);
  ctx.lineTo(-0.48, 0.09);
  ctx.closePath();

  const core = Math.min(1, alpha * (0.9 + flash * 0.25));
  ctx.fillStyle = `rgba(195, 240, 250, ${core.toFixed(3)})`;
  ctx.fill();

  // Subtle bright dorsal ridge highlight
  ctx.shadowBlur = 0;
  ctx.strokeStyle = `rgba(235, 252, 255, ${(alpha * 0.7).toFixed(3)})`;
  ctx.lineWidth = 0.055;
  ctx.beginPath();
  ctx.moveTo(0.75, 0);
  ctx.lineTo(-0.6, 0);
  ctx.stroke();

  ctx.restore();

  // Crisp subtle tactical lock-on corner brackets around Contact 01
  const br = size * 1.48;
  const arm = size * 0.44;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = `rgba(127, 211, 230, ${(alpha * 0.45).toFixed(3)})`;
  ctx.lineWidth = Math.max(1, size * 0.06);
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(sx * br, sy * (br - arm));
    ctx.lineTo(sx * br, sy * br);
    ctx.lineTo(sx * (br - arm), sy * br);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Active Deep-Sea Sonar Display (Storyboard Frame 07).
 * Ping 1: Contact 01 (4.6 m shark silhouette).
 * Ping 2: Immense acoustic bathymetric silhouette emerging across the right rim.
 * Ping 3: Leviathan closing in, dwarfing Contact 01.
 * Ping 4: Empty sweep decaying into silence (NO RETURN / SIGNAL LOST).
 */
export function Sonar() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const lastPing = useRef(-10);

  const bathymetry = useMemo(
    () => ({
      // Ping 2: looming across the right ~40% of the sonar scope
      bigFar: buildLeviathan(17, 0.22, -0.06, 0.36, 0.92, 0.9, 1150),
      // Ping 3: closing dramatically across more than half the dish
      bigNear: buildLeviathan(17, -0.04, -0.1, 0.32, 1.08, 1.05, 1450),
    }),
    [],
  );

  useEffect(() => bus.on((n) => n === 'ping' && (lastPing.current = S.time)), []);

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;

    const resize = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(r.width * dpr));
      cv.height = Math.max(1, Math.round(r.height * dpr));
    };
    resize();
    window.addEventListener('resize', resize);

    let prevPing = 0;

    const off = onTick(() => {
      const vis = F.sonar;
      if (wrap.current) {
        wrap.current.style.opacity = vis.toFixed(3);
        wrap.current.style.visibility = vis > 0.002 ? 'visible' : 'hidden';
      }
      if (vis < 0.002) {
        prevPing = F.sonarPing;
        return;
      }

      const n = F.sonarPing;
      if (n !== prevPing) {
        prevPing = n;
        if (n > 0) lastPing.current = S.time;
      }

      const W = cv.width;
      const H = cv.height;
      const R = Math.min(W, H) * 0.395;
      const cx = W / 2;
      const cy = H / 2;
      const px = (u: number) => cx + u * R;
      const py = (v: number) => cy + v * R;
      const t = S.time;
      const unit = Math.max(1, W / 600);

      ctx.clearRect(0, 0, W, H);
      const cyan = (a: number) => `rgba(127, 211, 230, ${clamp(a, 0, 1).toFixed(3)})`;
      const ice = (a: number) => `rgba(212, 244, 252, ${clamp(a, 0, 1).toFixed(3)})`;

      // ── 1. Outer phosphor ambient glow & dark scope dish ─────────────────
      const halo = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R * 1.14);
      halo.addColorStop(0, 'rgba(20, 74, 102, 0.14)');
      halo.addColorStop(0.75, 'rgba(127, 211, 230, 0.075)');
      halo.addColorStop(1, 'rgba(127, 211, 230, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.14, 0, Math.PI * 2);
      ctx.fill();

      const disc = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      disc.addColorStop(0, 'rgba(6, 24, 38, 0.78)');
      disc.addColorStop(0.68, 'rgba(3, 13, 22, 0.84)');
      disc.addColorStop(1, 'rgba(1, 6, 12, 0.92)');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      // ── 2. Concentric range rings, bearings & crosshairs ─────────────────
      ctx.lineWidth = unit;
      for (let i = 1; i <= 4; i++) {
        const rr = (R * i) / 4;
        ctx.strokeStyle = cyan(i === 4 ? 0.42 : 0.13);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Subtle inner phosphor bezel ring
      ctx.strokeStyle = cyan(0.16);
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.972, 0, Math.PI * 2);
      ctx.stroke();

      // Cardinal + 45° radial guide lines
      ctx.strokeStyle = cyan(0.11);
      ctx.beginPath();
      ctx.moveTo(cx - R, cy);
      ctx.lineTo(cx + R, cy);
      ctx.moveTo(cx, cy - R);
      ctx.lineTo(cx, cy + R);
      ctx.stroke();

      const diag = R * Math.SQRT1_2;
      ctx.strokeStyle = cyan(0.055);
      ctx.beginPath();
      ctx.moveTo(cx - diag, cy - diag);
      ctx.lineTo(cx + diag, cy + diag);
      ctx.moveTo(cx + diag, cy - diag);
      ctx.lineTo(cx - diag, cy + diag);
      ctx.stroke();

      // Degree ticks around perimeter (5° minor, 15° medium, 30° major)
      for (let d = 0; d < 360; d += 5) {
        const a = ((d - 90) * Math.PI) / 180;
        const isMajor = d % 30 === 0;
        const isMed = d % 15 === 0;
        const r0 = isMajor ? R * 0.942 : isMed ? R * 0.962 : R * 0.978;
        ctx.strokeStyle = cyan(isMajor ? 0.5 : isMed ? 0.28 : 0.14);
        ctx.lineWidth = isMajor ? unit * 1.25 : unit * 0.85;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.stroke();
      }
      ctx.lineWidth = unit;

      // Subtle range labels along top vertical axis
      const tinyFont = `${Math.max(8, Math.round(W / 66))}px "IBM Plex Mono", monospace`;
      const monoFont = `${Math.max(9, Math.round(W / 54))}px "IBM Plex Mono", monospace`;
      ctx.font = tinyFont;
      ctx.fillStyle = cyan(0.32);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('500M', cx + W * 0.012, cy - R * 0.25);
      ctx.fillText('1000M', cx + W * 0.012, cy - R * 0.5);
      ctx.fillText('1500M', cx + W * 0.012, cy - R * 0.75);

      // Cardinal bearing readouts
      ctx.font = monoFont;
      ctx.fillStyle = cyan(0.58);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const pad = W * 0.032;
      ctx.fillText('000', cx, cy - R - pad * 0.85);
      ctx.fillText('180', cx, cy + R + pad * 0.85);
      ctx.fillText('090', cx + R + pad * 1.15, cy);
      ctx.fillText('270', cx - R - pad * 1.15, cy);

      // Acoustic depth scale rail (split symmetrically around 270° bearing so it never overlaps)
      const scaleX = cx - R - pad * 1.15;
      for (const dir of [-1, 1]) {
        const yA = cy + dir * R * 0.16;
        const yB = cy + dir * R * 0.64;
        ctx.strokeStyle = cyan(0.18);
        ctx.beginPath();
        ctx.moveTo(scaleX, yA);
        ctx.lineTo(scaleX, yB);
        ctx.stroke();
        for (let i = 0; i <= 4; i++) {
          const y = yA + ((yB - yA) * i) / 4;
          const tickW = i === 0 || i === 4 ? W * 0.014 : W * 0.007;
          ctx.strokeStyle = cyan(i === 0 || i === 4 ? 0.42 : 0.2);
          ctx.beginPath();
          ctx.moveTo(scaleX - tickW * 0.5, y);
          ctx.lineTo(scaleX + tickW * 0.5, y);
          ctx.stroke();
        }
      }

      // Perimeter telemetry readouts
      ctx.font = tinyFont;
      ctx.fillStyle = cyan(0.5);
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.fillText('ACTIVE SONAR · 12.4 KHZ', cx - R, cy - R - pad * 1.65);
      ctx.fillText('RANGE 2,000 M', cx - R, cy + R + pad * 2.15);
      ctx.textAlign = 'right';
      ctx.fillText(n >= 4 ? 'SIGNAL · LOST' : 'GAIN · +18 DB', cx + R, cy - R - pad * 1.65);
      ctx.fillText(`${Math.round(F.depth).toLocaleString('en-US')} M`, cx + R, cy + R + pad * 2.15);

      // ── 3. Clipped interior: rotating sweep, ping wave, contacts ─────────
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.992, 0, Math.PI * 2);
      ctx.clip();

      // Rotating sonar sweep (paused on reduced-motion)
      const sweep = S.reducedMotion ? -0.4 : t * 0.55;
      if (ctx.createConicGradient) {
        const grad = ctx.createConicGradient(sweep - 0.55, cx, cy);
        grad.addColorStop(0, cyan(0));
        grad.addColorStop(0.085, cyan(n >= 4 ? 0.035 : 0.095));
        grad.addColorStop(0.092, cyan(0));
        grad.addColorStop(1, cyan(0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fill();
      }

      const since = Math.max(0, t - lastPing.current);
      const pingDur = 2.1;
      const waveNorm = Math.min(1.38, (since / pingDur) * 1.18);
      const fade = n >= 4 ? clamp(1 - since / 2.8, 0, 1) : Math.max(0.48, 1 - Math.max(0, since - 0.8) / 7);

      // Helper to render the massive bathymetric leviathan silhouette
      const drawLeviathan = (data: LeviathanData, intensity: number) => {
        if (intensity <= 0.004) return;
        const reach = clamp((waveNorm - data.minR + 0.04) / 0.45, 0, 1);
        if (reach <= 0.002) return;

        // 3a. Soft acoustic mass fill inside the body silhouette
        const fillAlpha = intensity * fade * reach;
        const apex = data.contours[0].pts[Math.floor(data.contours[0].pts.length / 2)];
        const bodyGrad = ctx.createRadialGradient(
          px(apex.u),
          py(apex.v),
          R * 0.02,
          px(apex.u + 0.55),
          py(apex.v + 0.25),
          R * 0.98,
        );
        bodyGrad.addColorStop(0, `rgba(110, 206, 232, ${(0.22 * fillAlpha).toFixed(3)})`);
        bodyGrad.addColorStop(0.45, `rgba(42, 118, 152, ${(0.14 * fillAlpha).toFixed(3)})`);
        bodyGrad.addColorStop(1, `rgba(6, 26, 40, ${(0.06 * fillAlpha).toFixed(3)})`);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        data.hull.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(px(pt.u), py(pt.v));
          else ctx.lineTo(px(pt.u), py(pt.v));
        });
        ctx.closePath();
        ctx.fill();

        // 3b. Layered bathymetric topographic contour arcs
        for (let c = 1; c < data.contours.length; c++) {
          const cont = data.contours[c];
          ctx.beginPath();
          let started = false;
          for (const pt of cont.pts) {
            if (pt.r > waveNorm + 0.02) {
              started = false;
              continue;
            }
            const x = px(pt.u);
            const y = py(pt.v);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.strokeStyle = cyan(cont.alpha * intensity * fade);
          ctx.lineWidth = unit * (c <= 2 ? 1.15 : 0.85);
          ctx.stroke();
        }

        // 3c. Dense organic sonar-scatter point cloud
        const baseDot = Math.max(1.1, W / 420);
        for (const pt of data.scatter) {
          if (pt.r > waveNorm + 0.015) continue;
          const behind = Math.max(0, waveNorm - pt.r);
          const flashBoost = Math.exp(-behind * 11) * 0.55;
          const a = (pt.a * intensity * fade + flashBoost * intensity) * 0.92;
          if (a < 0.02) continue;
          const sz = baseDot * pt.s;
          ctx.fillStyle = flashBoost > 0.25 ? ice(a) : cyan(a);
          ctx.fillRect(px(pt.u) - sz * 0.5, py(pt.v) - sz * 0.5, sz, sz);
        }

        // 3d. Luminous leading-edge acoustic echo curve (double-pass bloom + crisp crest)
        const lead = data.contours[0];
        const strokeLead = (width: number, style: string) => {
          ctx.beginPath();
          let started = false;
          for (const pt of lead.pts) {
            if (pt.r > waveNorm + 0.02) {
              started = false;
              continue;
            }
            const x = px(pt.u);
            const y = py(pt.v);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.lineCap = 'round';
          ctx.stroke();
        };
        const leadFlash = Math.exp(-Math.max(0, waveNorm - data.minR) * 6) * 0.35;
        strokeLead(unit * 9.5, cyan(0.14 * intensity * fade));
        strokeLead(unit * 4.0, cyan((0.36 + leadFlash * 0.3) * intensity * fade));
        strokeLead(unit * 1.75, ice((0.88 + leadFlash * 0.12) * intensity * fade));
      };

      // Render contacts for the active ping beat
      const sharkU = n === 3 ? -0.35 : -0.24;
      const sharkV = n === 3 ? 0.08 : 0.03;
      const sharkAngle = n === 3 ? -2.35 : -0.08;
      const sharkR = Math.hypot(sharkU, sharkV);
      const sharkHit = waveNorm >= sharkR - 0.02;
      const sharkFlash = sharkHit ? Math.exp(-Math.max(0, waveNorm - sharkR) * 8) : 0;

      if (n === 1) {
        if (sharkHit) {
          drawSharkIcon(ctx, px(sharkU), py(sharkV), R * 0.068, sharkAngle, fade, sharkFlash);
        }
      } else if (n === 2) {
        if (sharkHit) {
          drawSharkIcon(ctx, px(sharkU), py(sharkV), R * 0.068, sharkAngle, fade, sharkFlash);
        }
        drawLeviathan(bathymetry.bigFar, 0.94);
      } else if (n === 3) {
        if (sharkHit) {
          drawSharkIcon(ctx, px(sharkU), py(sharkV), R * 0.068, sharkAngle, fade * 0.92, sharkFlash);
        }
        drawLeviathan(bathymetry.bigNear, 1.0);
      } else if (n >= 4) {
        // Rapidly decaying ghost afterimage right as Ping 4 sweeps empty water
        const ghost = clamp(1 - since / 0.9, 0, 1) * 0.24;
        if (ghost > 0.005) {
          drawLeviathan(bathymetry.bigNear, ghost);
        }
      }

      // Expanding active ping ring wave
      if (since < pingDur && n > 0) {
        const k = since / pingDur;
        const ringR = R * Math.min(1.02, k * 1.12);
        ctx.strokeStyle = cyan(0.68 * (1 - k));
        ctx.lineWidth = unit * (2.2 - k * 1.0);
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Faint trailing acoustic harmonic ring
        if (k > 0.08) {
          ctx.strokeStyle = cyan(0.22 * (1 - k));
          ctx.lineWidth = unit;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(0, ringR - R * 0.05), 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Submersible / emitter origin dot at center
      ctx.fillStyle = ice(0.92);
      ctx.beginPath();
      ctx.arc(cx, cy, unit * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = cyan(0.45);
      ctx.lineWidth = unit;
      ctx.beginPath();
      ctx.arc(cx, cy, unit * 7, 0, Math.PI * 2);
      ctx.stroke();

      // Contact callouts (clean leader lines, never overlapping silhouettes)
      ctx.font = tinyFont;
      ctx.textBaseline = 'middle';
      if (n >= 1 && n <= 3 && since > 0.45) {
        const la = clamp((since - 0.45) / 0.45, 0, 1) * fade;
        const sx = px(sharkU);
        const sy = py(sharkV);
        const lx = sx - R * 0.08;
        const ly = sy + R * 0.16;
        ctx.strokeStyle = cyan(0.42 * la);
        ctx.lineWidth = unit * 0.85;
        ctx.beginPath();
        ctx.moveTo(sx - R * 0.04, sy + R * 0.06);
        ctx.lineTo(lx, ly);
        ctx.lineTo(lx - R * 0.06, ly);
        ctx.stroke();
        ctx.fillStyle = cyan(0.86 * la);
        ctx.textAlign = 'left';
        ctx.fillText('CONTACT 01 · 4.6 M', lx - R * 0.24, ly + R * 0.06);
      }
      if ((n === 2 || n === 3) && since > 0.65) {
        const la = clamp((since - 0.65) / 0.5, 0, 1) * fade;
        const labelTxt = n === 2 ? 'CONTACT 02 · SIZE UNRESOLVED' : 'CONTACT 02 · CLOSING';
        const tx = n === 2 ? px(0.36) : px(0.28);
        const ty = n === 2 ? py(-0.56) : py(-0.62);
        const ax = n === 2 ? px(0.42) : px(0.18);
        const ay = n === 2 ? py(-0.24) : py(-0.32);
        ctx.strokeStyle = cyan(0.48 * la);
        ctx.lineWidth = unit * 0.85;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.fillStyle = n === 3 ? ice(0.92 * la) : cyan(0.88 * la);
        ctx.textAlign = 'center';
        ctx.fillText(labelTxt, tx, ty - R * 0.055);
      }

      // Ping 4 empty-water silence state: NO RETURN / SIGNAL LOST
      if (n >= 4 && since > 0.55) {
        const sa = clamp((since - 0.55) / 0.55, 0, 1) * Math.max(0.45, 1 - Math.max(0, since - 1.5) / 4.5);
        ctx.font = `${Math.max(11, Math.round(W / 38))}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = ice(0.82 * sa);
        ctx.textAlign = 'center';
        ctx.fillText('NO RETURN', cx, cy + R * 0.22);
        ctx.font = tinyFont;
        ctx.fillStyle = cyan(0.54 * sa);
        ctx.fillText('SIGNAL LOST', cx, cy + R * 0.31);
      }

      // Clean "PING..." pulse typography (Frame 07 placement)
      if (n > 0 && n < 4) {
        const pulse = since < 2.2 ? Math.sin(clamp(since / 2.2, 0, 1) * Math.PI) : 0.38;
        const dots = since < 0.45 ? '.' : since < 0.9 ? '..' : '...';
        ctx.font = `${Math.max(10, Math.round(W / 44))}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = ice(Math.max(0.32, 0.86 * pulse) * fade);
        ctx.textAlign = 'center';
        ctx.fillText(`PING${dots}`, cx, cy + R * 0.54);
      } else if (since < 1.1 && n >= 4) {
        const pa = 1 - since / 1.1;
        ctx.font = `${Math.max(10, Math.round(W / 44))}px "IBM Plex Mono", monospace`;
        ctx.fillStyle = cyan(0.62 * pa);
        ctx.textAlign = 'center';
        ctx.fillText('PING...', cx, cy + R * 0.54);
      }

      ctx.restore(); // end dish clip
    });

    return () => {
      off();
      window.removeEventListener('resize', resize);
    };
  }, [bathymetry]);

  return (
    <div className="sonar" ref={wrap} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
