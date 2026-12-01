import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useGridStore } from '@/store/useGridStore';

export function StartupOverlay() {
  const startupDone = useGridStore((s) => s.startupDone);
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const setStartupDone = useGridStore((s) => s.setStartupDone);
  const rootRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (startupDone) return;
    if (reducedMotion) {
      const t = window.setTimeout(setStartupDone, 180);
      return () => window.clearTimeout(t);
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ onComplete: setStartupDone });
      tl.fromTo('.startup-wordmark', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.35 })
        .fromTo(lineRef.current, { scaleX: 0 }, { scaleX: 1, duration: 0.55, ease: 'power2.out' })
        .fromTo(
          '.startup-node',
          { opacity: 0, y: 4 },
          { opacity: 1, y: 0, stagger: 0.12, duration: 0.28 }
        )
        .to(rootRef.current, { opacity: 0, duration: 0.35, delay: 0.25 });
    }, rootRef);

    // Hard safety cap <= 2.2s so startup never blocks the app
    const fallbackTimer = window.setTimeout(setStartupDone, 2100);
    return () => {
      window.clearTimeout(fallbackTimer);
      ctx.revert();
    };
  }, [reducedMotion, setStartupDone, startupDone]);

  if (startupDone) return null;

  return (
    <div
      ref={rootRef}
      role="status"
      aria-label="Initializing GRIDMIND AI"
      className="fixed inset-0 z-50 bg-bg-0 flex flex-col items-center justify-center px-6"
    >
      <div className="max-w-md w-full space-y-4 text-center">
        <div className="startup-wordmark font-display text-2xl font-semibold tracking-wider text-text-0">
          GRIDMIND AI
        </div>
        <div ref={lineRef} className="h-0.5 w-full origin-left bg-accent" />
        <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-text-1">
          <span className="startup-node">GRID TELEMETRY</span>
          <span className="startup-node">LP OPTIMIZER</span>
          <span className="startup-node text-ok">VALIDATOR READY</span>
        </div>
        <button
          type="button"
          onClick={setStartupDone}
          className="mt-4 font-mono text-[11px] text-text-2 hover:text-accent underline"
        >
          Skip intro
        </button>
      </div>
    </div>
  );
}
