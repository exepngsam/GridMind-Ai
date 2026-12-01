import { useEffect, useRef } from 'react';
import { animate } from 'framer-motion';
import { useGridStore } from '@/store/useGridStore';

interface AnimatedNumberProps {
  value: number;
  format: (n: number) => string;
  durationSec?: number;
}

export function AnimatedNumber({ value, format, durationSec = 0.34 }: AnimatedNumberProps) {
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const spanRef = useRef<HTMLSpanElement>(null);
  const prevRef = useRef<number>(value);
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;
    if (reducedMotion || Math.abs(value - prevRef.current) < 0.001) {
      prevRef.current = value;
      el.textContent = formatRef.current(value);
      return;
    }
    const controls = animate(prevRef.current, value, {
      duration: durationSec,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        if (spanRef.current) {
          spanRef.current.textContent = formatRef.current(latest);
        }
      },
      onComplete: () => {
        prevRef.current = value;
        if (spanRef.current) {
          spanRef.current.textContent = formatRef.current(value);
        }
      },
    });
    return () => {
      controls.stop();
      prevRef.current = value;
    };
  }, [durationSec, reducedMotion, value]);

  return <span ref={spanRef}>{format(value)}</span>;
}
