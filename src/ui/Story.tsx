import { useEffect, useRef, useState } from 'react';
import { F, S } from '../core/store';
import { onTick } from '../core/scroll';
import { P, PHRASES, type Phrase } from '../core/story';
import { smoothstep, win } from '../core/tracks';
import { fmtInt } from './Hud';

function phraseClasses(ph: Phrase) {
  const mods: string[] = [`phrase--${ph.kind}`];
  // Frame "The predator is listening." cleanly in the upper third above the listening shark.
  if (ph.kind === 'center' && ph.a >= 0.32 && ph.b <= 0.42) mods.push('phrase--upper');
  // Frame the sonar caption cleanly centered below the active sonar dish.
  if (ph.kind === 'small' && ph.a >= 0.52 && ph.b <= 0.62) mods.push('phrase--sonar');
  return `phrase ${mods.join(' ')} ${ph.kind === 'hint' ? 'mono' : 'display'}`;
}

/** Scroll-driven cinematic phrases, the opening titles and the blackout layer. */
export function Phrases() {
  const refs = useRef<(HTMLElement | null)[]>([]);
  const depthNum = useRef<HTMLSpanElement>(null);
  const introA = useRef<HTMLSpanElement>(null);
  const introB = useRef<HTMLSpanElement>(null);
  const cue = useRef<HTMLDivElement>(null);
  const black = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      onTick(() => {
        const p = F.p;
        PHRASES.forEach((ph, i) => {
          const el = refs.current[i];
          if (!el) return;
          const a = S.started ? win(p, ph.a, ph.b, 0.009, 0.009) : 0;
          el.style.opacity = a.toFixed(3);
          el.style.transform = `translate3d(0, ${((1 - a) * 12).toFixed(2)}px, 0)`;
          el.style.visibility = a > 0.001 ? 'visible' : 'hidden';
        });
        if (depthNum.current) depthNum.current.textContent = `${fmtInt(F.depth)} M`;

        // Opening titles: time-driven reveal, scroll fades them away.
        const it = S.introTime;
        const fadeScroll = 1 - smoothstep(0.012, 0.034, p);
        const a = smoothstep(1.0, 3.0, it) * fadeScroll;
        const b = smoothstep(3.8, 5.6, it) * fadeScroll;
        if (introA.current) {
          introA.current.style.opacity = a.toFixed(3);
          introA.current.style.transform = `translate3d(0, ${((1 - a) * 10).toFixed(2)}px, 0)`;
          introA.current.style.visibility = a > 0.001 ? 'visible' : 'hidden';
        }
        if (introB.current) {
          introB.current.style.opacity = b.toFixed(3);
          introB.current.style.transform = `translate3d(0, ${((1 - b) * 10).toFixed(2)}px, 0)`;
          introB.current.style.visibility = b > 0.001 ? 'visible' : 'hidden';
        }
        if (cue.current) {
          const ca = smoothstep(6.5, 8, it) * (1 - smoothstep(0.004, 0.02, p));
          cue.current.style.opacity = ca.toFixed(3);
          cue.current.style.visibility = ca > 0.001 ? 'visible' : 'hidden';
        }
        if (black.current) black.current.style.opacity = F.blackout.toFixed(3);
      }),
    [],
  );

  return (
    <>
      <div className="blackout" ref={black} aria-hidden="true" />
      <h1 className="intro-title display">
        <span className="intro-title__a" ref={introA}>
          The ocean you know
        </span>
        <span className="intro-title__b" ref={introB}>
          Ends here.
        </span>
      </h1>
      <div className="scroll-cue mono" ref={cue} aria-hidden="true">
        <span>Scroll to descend</span>
        <span className="scroll-cue__line" />
      </div>
      <div className="phrases" aria-live="polite">
        {PHRASES.map((ph, i) =>
          ph.kind === 'depth' ? (
            <p
              key={ph.text}
              className="phrase phrase--depth display"
              ref={(el) => {
                refs.current[i] = el;
              }}
            >
              <span className="phrase__num" ref={depthNum}>
                624 M
              </span>
              <span className="phrase__txt">{ph.text}</span>
            </p>
          ) : (
            <p
              key={ph.text}
              className={phraseClasses(ph)}
              ref={(el) => {
                refs.current[i] = el;
              }}
            >
              {ph.text}
            </p>
          ),
        )}
      </div>
    </>
  );
}

/** Extreme-depth flashlight sequence: telemetry, cursor reticle, exploration captions. */
export function FlashlightUI() {
  const tel = useRef<HTMLDivElement>(null);
  const tDepth = useRef<HTMLElement>(null);
  const tPress = useRef<HTMLElement>(null);
  const reticle = useRef<HTMLDivElement>(null);
  const capRef = useRef<HTMLParagraphElement>(null);
  const [caption, setCaption] = useState('');
  const [capOn, setCapOn] = useState(false);

  useEffect(() => {
    const seen = { touch: false, left: false, right: false, up: false, end: false };
    let showUntil = 0;
    let current = '';
    let hasDomText = false;

    const say = (text: string) => {
      current = text;
      hasDomText = true;
      setCaption(text);
      setCapOn(true);
      if (capRef.current) {
        capRef.current.style.visibility = 'visible';
        capRef.current.style.opacity = '';
      }
      showUntil = S.time + 3.2;
    };

    const clearHard = () => {
      if (capRef.current) {
        capRef.current.style.opacity = '0';
        capRef.current.style.visibility = 'hidden';
      }
      if (current || hasDomText) {
        current = '';
        hasDomText = false;
        setCapOn(false);
        setCaption('');
      }
    };

    const off = onTick(() => {
      const p = F.p;
      const a = win(p, P.flashIn, 0.745, 0.006, 0.008);
      if (tel.current) {
        tel.current.style.opacity = a.toFixed(3);
        tel.current.style.visibility = a > 0.001 ? 'visible' : 'hidden';
      }
      if (tDepth.current) tDepth.current.textContent = `${fmtInt(F.depth)} M`;
      if (tPress.current) tPress.current.textContent = `${fmtInt(F.pressure)} ATM`;

      const flashOn = F.flash > 0.5;
      document.body.classList.toggle('is-flash', flashOn);
      if (reticle.current) {
        reticle.current.style.opacity = flashOn && S.time - S.pointer.lastMove < 2.6 ? '1' : '0';
        const x = ((S.pointer.x + 1) / 2) * window.innerWidth;
        const y = ((1 - S.pointer.y) / 2) * window.innerHeight;
        reticle.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }

      // Immediately clear caption with zero ghost text outside the active flashlight skin window.
      if (p >= P.flashOut - 0.008 || p < P.touch - 0.01) {
        if (p < P.touch - 0.01) {
          seen.touch = seen.left = seen.right = seen.up = seen.end = false;
        }
        clearHard();
        return;
      }

      // Exploration captions once the beam can reach the skin.
      const active = p > P.touch && p < P.flashOut - 0.008;
      if (active) {
        const fx = F.flashX;
        const fy = F.flashY;
        if (!seen.touch) {
          seen.touch = true;
          say('Skin.');
        } else if (S.time > showUntil - 1.6) {
          if (!seen.left && fx < -0.45) {
            seen.left = true;
            say('Left. Still skin.');
          } else if (!seen.right && fx > 0.45) {
            seen.right = true;
            say('Right. Still skin.');
          } else if (!seen.up && fy > 0.3) {
            seen.up = true;
            say('Up. The same creature.');
          } else if (!seen.end && seen.left && seen.right && seen.up && S.time > showUntil) {
            seen.end = true;
            say('It does not end.');
          } else if (!seen.end && p > 0.815 && S.time > showUntil) {
            seen.end = true;
            say('It does not end.');
          }
        }
      }
      if ((current && S.time > showUntil) || !active) {
        if (current) {
          current = '';
          setCapOn(false);
        }
      }
    });

    return () => {
      off();
      document.body.classList.remove('is-flash');
    };
  }, []);

  return (
    <>
      <div className="deeptel mono" ref={tel} aria-hidden="true">
        <div>
          <span>Depth:</span> <b ref={tDepth}>5,821 M</b>
        </div>
        <div>
          <span>Light:</span> <b>0%</b>
        </div>
        <div>
          <span>Pressure:</span> <b ref={tPress}>583 ATM</b>
        </div>
      </div>
      <p ref={capRef} className={`caption display${capOn ? ' is-on' : ''}`} aria-live="polite">
        {caption}
      </p>
      <div className="reticle" ref={reticle} aria-hidden="true" />
    </>
  );
}

