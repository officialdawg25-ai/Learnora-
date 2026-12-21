import { useEffect, useRef, useState } from 'react';
import LearnoraBlocks from '../brand/LearnoraBlocks';
import './book-intro.css';

/**
 * Opening intro: a book opens on its spine and turns three pages.
 *   full  (first visit, about 3.6 s): cover opens, then "Every question begins a journey.",
 *         "Every discovery creates possibility.", "Every learner deserves the opportunity to grow."
 *   short (returning visitors, about 1.7 s): the cover opens onto the last page.
 *   still (reduced motion or a low-end device): the three lines fade in place, no 3D, 1.4 s.
 * It never waits on the network: sign-in is restored in parallel, and a tap or key skips it.
 * The Learnora mark on the cover is the static logo: the brick animation already plays in the
 * Android splash, and a still mark reads better on a page than a second animation.
 */
export type IntroVariant = 'full' | 'short' | 'still';

export const INTRO_DURATION: Record<IntroVariant, number> = { full: 3600, short: 1700, still: 1400 };
const SEEN_KEY = 'learnora-intro-seen';          // this tab/app session: never replay
const RETURNING_KEY = 'learnora-intro-returning'; // this device: use the short version

export function introAlreadySeen(): boolean {
  try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}

export function pickIntroVariant(): IntroVariant {
  if (typeof window === 'undefined') return 'still';
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowEnd = (nav.hardwareConcurrency ?? 8) <= 2 || (nav.deviceMemory ?? 8) <= 1;
  if (reduce || lowEnd) return 'still';
  try { if (localStorage.getItem(RETURNING_KEY) === '1') return 'short'; } catch { /* storage blocked */ }
  return 'full';
}

function remember() {
  try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ }
  try { localStorage.setItem(RETURNING_KEY, '1'); } catch { /* ignore */ }
}

const LINES = ['Every question begins a journey.', 'Every discovery creates possibility.', 'Every learner deserves the opportunity to grow.'];

export default function BookIntro({ onComplete, variant: forced }: { onComplete: () => void; variant?: IntroVariant }) {
  const [variant] = useState<IntroVariant>(() => forced ?? pickIntroVariant());
  const done = useRef(false);
  const finish = () => { if (done.current) return; done.current = true; remember(); onComplete(); };
  useEffect(() => {
    const t = window.setTimeout(finish, INTRO_DURATION[variant]);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish(); };
    window.addEventListener('keydown', key);
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', key); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);

  return (
    <main className={'book-intro book-' + variant} aria-label="Learnora" onClick={finish}>
      <p className="sr-only">{LINES.join(' ')}</p>
      {variant === 'still' ? (
        <div className="book-still-lines" aria-hidden="true">
          <div className="book-still-mark"><LearnoraBlocks mode="static" /></div>
          {LINES.map((l, i) => <p key={l} style={{ animationDelay: `${120 + i * 260}ms` }}>{l}</p>)}
        </div>
      ) : (
        <div className="book-stage" aria-hidden="true">
          <div className="book">
            <div className="book-page book-base"><div className="page-inner">
              <p className="page-line">{LINES[2]}</p><span className="page-sign">LEARNORA</span><span className="page-no">3</span>
            </div></div>
            {variant === 'full' && <>
              <div className="book-leaf leaf-2">
                <div className="leaf-face front"><div className="page-inner"><p className="page-line">{LINES[1]}</p><span className="page-no">2</span></div></div>
                <div className="leaf-face back"><div className="page-inner"><span className="page-rule" /></div></div>
              </div>
              <div className="book-leaf leaf-1">
                <div className="leaf-face front"><div className="page-inner"><p className="page-line">{LINES[0]}</p><span className="page-no">1</span></div></div>
                <div className="leaf-face back"><div className="page-inner"><span className="page-rule" /></div></div>
              </div>
            </>}
            <div className="book-leaf leaf-cover">
              <div className="leaf-face front cover"><div className="cover-inner">
                <div className="cover-mark"><LearnoraBlocks mode="static" /></div>
                <strong>Learnora</strong><span>THE FUTURE OF LEARNING</span>
              </div></div>
              <div className="leaf-face back endpaper"><div className="page-inner"><div className="endpaper-mark"><LearnoraBlocks mode="static" /></div></div></div>
            </div>
            <span className="book-spine" />
          </div>
        </div>
      )}
      <button type="button" className="book-skip" onClick={(e) => { e.stopPropagation(); finish(); }}>Skip</button>
    </main>
  );
}
