import { Transition, Variants } from 'framer-motion';

export const DURATIONS = {
  fast: 0.12,
  base: 0.22,
  slow: 0.48,
  cinematic: 1.2,
} as const;

export const EASINGS = {
  standard: [0.2, 0, 0, 1] as const,
  emphasized: [0.22, 1, 0.36, 1] as const,
};

export const TRANSITION_BASE: Transition = {
  duration: DURATIONS.base,
  ease: EASINGS.standard,
};

export const TRANSITION_EMPHASIZED: Transition = {
  duration: DURATIONS.slow,
  ease: EASINGS.emphasized,
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: DURATIONS.base,
      ease: EASINGS.emphasized,
      when: 'beforeChildren',
      staggerChildren: 0.04,
    },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: DURATIONS.fast, ease: EASINGS.standard },
  },
};

export const itemVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATIONS.base, ease: EASINGS.emphasized },
  },
};
