import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { F, S, type Quality } from './core/store';
import { initScroll, onTick, restartDescent, unlockScroll } from './core/scroll';
import { SCROLL_SCREENS } from './core/story';
import { audio } from './audio/engine';
import { Hud } from './ui/Hud';
import { FlashlightUI, Phrases } from './ui/Story';
import { Sonar } from './ui/Sonar';
import { Finale, Gate } from './ui/Gate';

const Experience = lazy(() => import('./scene/Experience'));

const ORDER: Quality[] = ['low', 'medium', 'high'];
const LABEL: Record<Quality, string> = { low: 'Low', medium: 'Med', high: 'High' };

export default function App() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [quality, setQuality] = useState<Quality>(S.quality);
  const [auto, setAuto] = useState(true);
  const [sceneLoaded, setSceneLoaded] = useState(!S.webgl);
  const [started, setStarted] = useState(false);
  const [audioOn, setAudioOn] = useState(false);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const dispose = initScroll(el);
    window.scrollTo(0, 0);
    return dispose;
  }, []);

  // Pointer → NDC for the flashlight.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      S.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      S.pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
      S.pointer.lastMove = S.time;
      if (e.pointerType === 'touch') S.pointer.touched = true;
    };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', move, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', move);
    };
  }, []);

  // Audio mix + intro clock + no-WebGL water colour.
  useEffect(
    () =>
      onTick((dt) => {
        audio.update(dt);
        if (S.started) {
          S.introTime += dt;
          S.intro = S.reducedMotion ? 1 : Math.min(1, S.introTime / 9);
        }
        if (!S.webgl) {
          document.documentElement.style.setProperty('--bg-depth', `#${F.fogColor.getHexString()}`);
          document.documentElement.style.setProperty('--fallback-up', `#${F.domeUp.getHexString()}`);
        }
      }),
    [],
  );

  const begin = useCallback(async (withSound: boolean) => {
    if (S.started) return;
    S.started = true;
    S.introTime = 0;
    setStarted(true);
    unlockScroll();
    if (withSound) {
      await audio.enable();
      S.audioOn = true;
      setAudioOn(true);
    }
  }, []);

  const toggleAudio = useCallback(async () => {
    if (S.audioOn) {
      audio.disable();
      S.audioOn = false;
      setAudioOn(false);
    } else {
      await audio.enable();
      S.audioOn = true;
      setAudioOn(true);
    }
  }, []);

  // Keyboard shortcuts: M toggles sound, ArrowDown/ArrowUp/PageDown/PageUp smooth-scroll.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!S.started) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        void toggleAudio();
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp') {
        const isPage = e.key === 'PageDown' || e.key === 'PageUp';
        const dir = e.key === 'ArrowDown' || e.key === 'PageDown' ? 1 : -1;
        const delta = Math.round(window.innerHeight * (isPage ? 0.82 : 0.28)) * dir;
        e.preventDefault();
        window.scrollBy({ top: delta, behavior: S.reducedMotion ? 'auto' : 'smooth' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleAudio]);

  const cycleQuality = useCallback(() => {
    if (auto) {
      setAuto(false);
      S.qualityAuto = false;
      setQuality('low');
      return;
    }
    const i = ORDER.indexOf(quality);
    if (i === ORDER.length - 1) {
      setAuto(true);
      S.qualityAuto = true;
      setQuality(S.quality);
    } else setQuality(ORDER[i + 1]);
  }, [auto, quality]);

  const decline = useCallback(() => {
    if (!S.qualityAuto) return;
    setQuality((q) => (q === 'high' ? 'medium' : 'low'));
  }, []);

  const again = useCallback(() => {
    restartDescent();
    S.intro = 0;
    S.introTime = 0;
  }, []);

  const loadProgress = sceneLoaded ? 1 : 0.35;

  return (
    <>
      {S.webgl ? (
        <Suspense fallback={null}>
          <Experience quality={quality} onReady={() => setSceneLoaded(true)} onDecline={decline} />
        </Suspense>
      ) : (
        <div className="fallback-water" aria-hidden="true" />
      )}

      {quality === 'low' && <div className="film-overlay" aria-hidden="true" />}

      <main>
        <div ref={trackRef} className="track" style={{ height: `${SCROLL_SCREENS * 100}vh` }}>
          <p className="sr-only">
            DEEP is a scroll-driven descent from the ocean surface to the Challenger Deep at 10,935 metres. Scroll to
            descend. Depth, pressure, temperature and light readings are real. The creatures below 1,000 metres are fiction.
          </p>
        </div>
      </main>

      <Phrases />
      <Sonar />
      <FlashlightUI />
      <Hud
        visible={started}
        audioOn={audioOn}
        onToggleAudio={toggleAudio}
        qualityLabel={auto ? `Auto (${LABEL[quality]})` : LABEL[quality]}
        onCycleQuality={cycleQuality}
      />
      <Finale onAgain={again} />
      <Gate progress={loadProgress} ready={sceneLoaded} gone={started} webgl={S.webgl} onBegin={begin} />
    </>
  );
}

