import { useEffect, useRef, useState } from 'react';
import { F, S } from '../core/store';
import { onTick } from '../core/scroll';
import { MAX_DEPTH, MILESTONES, TAGS, ZONES } from '../core/story';
import { clamp, damp, smoothstep, win } from '../core/tracks';

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');

/** sqrt scale keeps the sunlit 200 m readable on an 11 km track. */
const meterT = (d: number) => Math.sqrt(Math.min(1, Math.max(0, d / MAX_DEPTH)));

export function Hud({
  visible,
  audioOn,
  onToggleAudio,
  qualityLabel,
  onCycleQuality,
}: {
  visible: boolean;
  audioOn: boolean;
  onToggleAudio: () => void;
  qualityLabel: string;
  onCycleQuality: () => void;
}) {
  const chromeRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const dotNum = useRef<HTMLElement>(null);
  const dotMs = useRef<HTMLSpanElement>(null);
  const topEnd = useRef<HTMLSpanElement>(null);
  const msRefs = useRef<(HTMLDivElement | null)[]>([]);
  const msLabelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const tel = useRef<Record<string, HTMLElement | null>>({});
  const zoneName = useRef<HTMLElement>(null);
  const zoneLatin = useRef<HTMLSpanElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const tagKind = useRef<HTMLSpanElement>(null);
  const tagTitle = useRef<HTMLElement>(null);
  const tagLines = useRef<HTMLSpanElement>(null);
  const [h, setH] = useState(400);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    if (el.clientHeight > 0) setH(el.clientHeight);
    const ro = new ResizeObserver(() => {
      if (el.clientHeight > 0) setH(el.clientHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let lastZone = -1;
    let lastTag = -2;
    let lastDotMs = '';
    let chromeAlpha = 1;
    let ctrlAlpha = 1;

    return onTick((dt) => {
      const d = F.depth;
      const p = F.p;
      const t = meterT(d);
      const dotY = t * h;

      // Gently fade non-control HUD chrome during blackout (~0.12) and to 0 during finale end.
      const endFade = F.end > 0 ? 1 : smoothstep(0.966, 0.976, p);
      const targetChrome = (1 - endFade) * (1 - F.blackout * 0.88);
      const targetCtrl = F.end > 0 ? 0.34 : 1 - F.blackout * 0.42;
      if (S.reducedMotion) {
        chromeAlpha = targetChrome;
        ctrlAlpha = targetCtrl;
      } else {
        chromeAlpha = damp(chromeAlpha, targetChrome, 6.5, dt);
        ctrlAlpha = damp(ctrlAlpha, targetCtrl, 6.5, dt);
      }
      if (chromeRef.current) {
        chromeRef.current.style.opacity = chromeAlpha.toFixed(3);
        chromeRef.current.style.visibility = chromeAlpha > 0.004 ? 'visible' : 'hidden';
      }
      if (controlsRef.current) {
        controlsRef.current.style.setProperty('--ctrl-opacity', ctrlAlpha.toFixed(3));
      }

      if (fill.current) fill.current.style.transform = `scaleY(${t})`;
      if (dot.current) dot.current.style.transform = `translate3d(0, ${dotY.toFixed(2)}px, 0)`;
      if (dotNum.current) dotNum.current.textContent = `${fmtInt(d)} M`;

      // Fade top 0000 M anchor smoothly when live depth dot is close to the surface.
      if (topEnd.current) {
        const topClear = clamp((dotY - 22) / 22, 0, 1);
        topEnd.current.style.opacity = (topClear * 0.65).toFixed(3);
      }

      // Proximity fade on every milestone label so the live dot NEVER collides with labels.
      let activeLabel = '';
      let activeAlpha = 0;
      MILESTONES.forEach((m, i) => {
        const el = msRefs.current[i];
        const lbl = msLabelRefs.current[i];
        if (!el) return;
        const msY = meterT(m.depth) * h;
        const distPx = Math.abs(dotY - msY);
        const depthTol = Math.max(45, m.depth * 0.06);
        const depthDist = Math.abs(d - m.depth);
        const depthNear = depthDist <= depthTol;

        el.classList.toggle('is-near', depthNear);
        el.classList.toggle('is-past', !depthNear && d > m.depth);

        // Hide the track milestone text completely within 26px of the live dot; ramp cleanly up to 46px.
        const labelClear = clamp((distPx - 26) / 20, 0, 1);
        if (lbl) {
          lbl.style.opacity = labelClear.toFixed(3);
        }

        // Only promote the milestone label inline beside the live dot when depth is genuinely at that milestone.
        if (depthNear) {
          const a = clamp((depthTol - depthDist) / (depthTol * 0.45), 0, 1);
          if (a > activeAlpha) {
            activeAlpha = a;
            activeLabel = m.label;
          }
        }
      });

      if (dotMs.current) {
        if (activeLabel !== lastDotMs) {
          lastDotMs = activeLabel;
          dotMs.current.textContent = activeLabel ? `· ${activeLabel}` : '';
        }
        dotMs.current.style.opacity = activeAlpha.toFixed(3);
      }

      const T = tel.current;
      if (T.depth) T.depth.textContent = `${fmtInt(d)} M`;
      if (T.pressure) T.pressure.textContent = `${fmtInt(F.pressure)} ATM`;
      if (T.temp) T.temp.textContent = `${F.temp.toFixed(1)} °C`;
      if (T.light)
        T.light.textContent =
          F.light >= 10 ? `${F.light.toFixed(0)}%` : F.light >= 0.01 ? `${F.light.toFixed(2)}%` : d < 1000 ? '<0.01%' : '0%';
      if (T.lamps) T.lamps.textContent = F.lamp > 0.5 || F.flash > 0.5 ? 'ON' : 'OFF';
      if (T.sonar) T.sonar.textContent = F.sonar > 0.2 ? 'ACTIVE' : 'IDLE';

      if (F.zone !== lastZone) {
        lastZone = F.zone;
        const z = ZONES[F.zone];
        if (zoneName.current) zoneName.current.textContent = z.name;
        if (zoneLatin.current) zoneLatin.current.textContent = `${z.latin} · from ${fmtInt(z.from)} m`;
      }

      // Specimen tag
      let best = -1;
      let bestA = 0;
      TAGS.forEach((tg, i) => {
        const a = win(p, tg.a, tg.b, 0.01, 0.01);
        if (a > bestA) {
          bestA = a;
          best = i;
        }
      });
      if (best !== lastTag && best >= 0) {
        lastTag = best;
        const tg = TAGS[best];
        if (tagKind.current) {
          tagKind.current.textContent = tg.real ? 'Real' : 'Fiction';
          tagKind.current.classList.toggle('is-fiction', !tg.real);
        }
        if (tagTitle.current) tagTitle.current.textContent = tg.title;
        if (tagLines.current) tagLines.current.textContent = tg.lines.join(' · ');
      }
      if (tagRef.current) {
        const tagAlpha = bestA * (S.started ? 1 : 0) * (1 - endFade);
        tagRef.current.style.opacity = tagAlpha.toFixed(3);
        tagRef.current.style.transform = `translate3d(0, ${((1 - bestA) * 8).toFixed(2)}px, 0)`;
      }
    });
  }, [h]);

  return (
    <div className={`hud${visible ? ' is-on' : ''}`}>
      <div className="hud__chrome" ref={chromeRef}>
        <div className="brand mono">
          <span className="brand__word">Deep</span>
          <span className="brand__sub">A descent to 10,935 m</span>
        </div>

        <div className="meter mono" aria-hidden="true">
          <div className="meter__head">↓ Descent</div>
          <div className="meter__track" ref={track}>
            <div className="meter__fill" ref={fill} />
          </div>
          <span className="meter__end meter__end--top" ref={topEnd}>
            0000 M
          </span>
          {MILESTONES.map((m, i) => (
            <div
              key={m.depth}
              className="meter__ms"
              ref={(el) => {
                msRefs.current[i] = el;
              }}
              style={{ top: `${meterT(m.depth) * 100}%` }}
            >
              <span
                className="meter__ms-label"
                ref={(el) => {
                  msLabelRefs.current[i] = el;
                }}
              >
                {fmtInt(m.depth)} M · {m.label}
              </span>
            </div>
          ))}
          <div className="meter__dot" ref={dot}>
            <span className="meter__dot-readout">
              <b ref={dotNum}>0 M</b>
              <span className="meter__dot-ms" ref={dotMs} />
            </span>
          </div>
          <div className="meter__legend">
            <i>Markers</i> real ocean data
            <br />
            <em>Creatures</em> below 1,000 m: fiction
          </div>
        </div>

        <dl className="telemetry mono" aria-label="Dive telemetry">
          <dt>Depth</dt>
          <dd ref={(el) => void (tel.current.depth = el)}>0 M</dd>
          <dt>Pressure</dt>
          <dd ref={(el) => void (tel.current.pressure = el)}>1 ATM</dd>
          <dt>Temp</dt>
          <dd ref={(el) => void (tel.current.temp = el)}>22.0 °C</dd>
          <dt>Light</dt>
          <dd ref={(el) => void (tel.current.light = el)}>100%</dd>
          <dt>Lamps</dt>
          <dd ref={(el) => void (tel.current.lamps = el)}>OFF</dd>
          <dt>Sonar</dt>
          <dd ref={(el) => void (tel.current.sonar = el)}>IDLE</dd>
        </dl>

        <div className="tag mono" ref={tagRef} aria-live="polite">
          <span className="tag__kind" ref={tagKind}>
            Real
          </span>
          <b className="tag__title" ref={tagTitle} />
          <span ref={tagLines} />
        </div>

        <div className="zone mono">
          <b ref={zoneName}>Sunlight zone</b>
          <span ref={zoneLatin}>Epipelagic · from 0 m</span>
        </div>
      </div>

      <div className="controls" ref={controlsRef}>
        <button
          type="button"
          className="btn"
          aria-pressed={audioOn}
          onClick={onToggleAudio}
          title="Toggle sound (M)"
        >
          <span className="btn__dot" aria-hidden="true" />
          {audioOn ? 'Sound on' : 'Sound off'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={onCycleQuality}
          aria-label={`Graphics quality: ${qualityLabel}. Change`}
        >
          GFX {qualityLabel}
        </button>
      </div>
    </div>
  );
}

