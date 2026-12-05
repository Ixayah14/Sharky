import { useEffect, useRef, useState } from 'react';
import { F } from '../core/store';
import { onTick } from '../core/scroll';

export function Gate({
  progress,
  ready,
  gone,
  webgl,
  onBegin,
}: {
  progress: number;
  ready: boolean;
  gone: boolean;
  webgl: boolean;
  onBegin: (withSound: boolean) => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (ready && !gone) first.current?.focus({ preventScroll: true });
  }, [ready, gone]);
  return (
    <section className={`gate${gone ? ' is-gone' : ''}`} aria-hidden={gone} aria-label="Begin the descent">
      <div className="gate__coords mono" aria-hidden="true">
        <span>11°22′N · 142°35′E</span>
        <span>0 M → 10,935 M</span>
      </div>
      <div className="gate__inner">
        <p className="gate__word">Deep</p>
        <p className="gate__line">You think the shark is the most frightening thing in the ocean.</p>
        <div
          className="gate__load"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-label="Loading"
        >
          <i style={{ transform: `scaleX(${progress})` }} />
        </div>
        <div className="gate__actions">
          <button ref={first} type="button" className="btn btn--primary" disabled={!ready} onClick={() => onBegin(true)}>
            {ready ? (
              'Descend with sound'
            ) : (
              <>
                <span className="spinner" aria-hidden="true" /> Preparing the dive
              </>
            )}
          </button>
          <button type="button" className="btn btn--ghost" disabled={!ready} onClick={() => onBegin(false)}>
            Descend in silence
          </button>
        </div>
        <span className="gate__meta mono">
          {webgl ? 'Headphones recommended · Scroll to descend · M toggles sound' : 'WebGL unavailable · Text descent mode'}
        </span>
      </div>
      <div className="gate__stem" aria-hidden="true" />
    </section>
  );
}

const LINES = ['We fear sharks.', "The ocean doesn't.", 'The deep is still waiting.'];

/** Time-paced ending once the descent reaches the bottom. */
export function Finale({ onAgain }: { onAgain: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    let startAt = -1;
    let cur = 0;
    let clock = 0;
    return onTick((dt) => {
      clock += dt;
      if (F.end) {
        if (startAt < 0) startAt = clock;
        const e = clock - startAt;
        const s = e > 9.2 ? 5 : e > 7.4 ? 4 : e > 4.8 ? 3 : e > 2.4 ? 2 : e > 0.6 ? 1 : 0;
        if (s !== cur) {
          cur = s;
          setStep(s);
        }
      } else if (F.p < 0.955 && startAt >= 0) {
        startAt = -1;
        cur = 0;
        setStep(0);
      }
    });
  }, []);
  return (
    <section className="finale" aria-live="polite" aria-hidden={step === 0}>
      <div className="finale__inner">
        {LINES.map((l, i) => (
          <p key={l} className={`finale__line display${i === 2 ? ' finale__line--small' : ''}${step > i ? ' is-on' : ''}`}>
            {l}
          </p>
        ))}
        <button type="button" className={`btn btn--primary finale__cta${step >= 4 ? ' is-on' : ''}`} tabIndex={step >= 4 ? 0 : -1} onClick={onAgain}>
          Descend again
        </button>
        <p className={`finale__note mono${step >= 5 ? ' is-on' : ''}`}>
          Depths, zones, pressure, temperature, light, the shark and the whale are real. Everything that lived below
          them is fiction. As far as anyone knows.
        </p>
      </div>
    </section>
  );
}

