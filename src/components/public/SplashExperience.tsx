import { useEffect } from 'react';
import LearnoraBlocks from '../brand/LearnoraBlocks';

type Props = { loading?: boolean; onComplete?: () => void };

// In the Android app the native splash has already assembled the bricks, so the
// web intro continues with the playful loop instead of dropping them again.
const isNativeApp = () => Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

export default function SplashExperience({ loading = false, onComplete }: Props) {
  const native = isNativeApp();
  useEffect(() => {
    if (loading || !onComplete) return;
    const timer = window.setTimeout(onComplete, native ? 1700 : 3600);
    return () => window.clearTimeout(timer);
  }, [loading, onComplete, native]);

  if (loading) return <main className="splash-loading" role="status" aria-label="Loading Learnora"><div className="splash-loading-inner"><div className="splash-loading-mark"><LearnoraBlocks mode="loop" /></div><p className="splash-loading-slogan">The Future Of Learning</p><span className="splash-loading-track" /></div></main>;

  const skip = () => onComplete?.();
  return (
    <main
      className="splash-screen"
      aria-label="Learnora"
      role="button"
      tabIndex={0}
      onClick={skip}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          skip();
        }
      }}
    >
      <div className="splash-mark-wrap" aria-hidden="true">
        <LearnoraBlocks mode={native ? 'loop' : 'intro'} className="splash-blocks" title="Learnora" />
      </div>
      <p className="splash-slogan">The Future Of Learning</p>
    </main>
  );
}
