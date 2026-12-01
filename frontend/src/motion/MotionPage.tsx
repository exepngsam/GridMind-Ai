import { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { pageVariants } from './motionTokens';

export function MotionPage({
  children,
  className = 'space-y-5',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
    >
      {children}
    </motion.div>
  );
}
