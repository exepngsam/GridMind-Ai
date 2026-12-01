import { motion } from 'framer-motion';

export type SolutionCardVariant = 'residential' | 'it_park' | 'simulation';

interface SolutionCardVisualProps {
  variant: SolutionCardVariant;
  reducedMotion: boolean;
}

const RESIDENTIAL_BARS = [0.48, 0.72, 0.61, 0.84, 0.56, 0.78, 0.66, 0.44, 0.74, 0.59];

export function SolutionCardVisual({ variant, reducedMotion }: SolutionCardVisualProps) {
  if (variant === 'residential') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none relative my-auto rounded-[8px] border border-white/10 bg-[#060c18]/75 p-3 overflow-hidden"
      >
        <div className="flex items-center justify-between font-mono text-[9.5px] tracking-widest text-white/60 mb-2">
          <span>OVERNIGHT PORT BALANCER</span>
          <span className="inline-flex items-center gap-1 text-[#22d3ee]">
            <motion.span
              className="h-1.5 w-1.5 rounded-full bg-[#10b981]"
              animate={reducedMotion ? undefined : { opacity: [1, 0.3, 1] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            />
            380 KW MAX
          </span>
        </div>

        {/* Calibrated load-sharing bars under transformer ceiling */}
        <div className="relative h-24 flex items-end gap-1.5 pt-4 pb-1 px-1">
          {/* Dashed ceiling line */}
          <div className="absolute inset-x-1 top-4 border-t border-dashed border-[#ef4444]/60 flex justify-end">
            <span className="-mt-3 font-mono text-[8.5px] text-[#ef4444]/85 bg-[#060c18] px-1">
              SAFE LIMIT
            </span>
          </div>

          {RESIDENTIAL_BARS.map((baseH, idx) => (
            <div
              key={idx}
              className="flex-1 h-full flex items-end bg-white/[0.03] rounded-[2px] overflow-hidden"
            >
              <motion.div
                className="w-full origin-bottom rounded-[2px] bg-gradient-to-t from-[#22d3ee]/40 via-[#22d3ee]/80 to-[#10b981]"
                style={{ height: '100%' }}
                initial={{ scaleY: baseH }}
                animate={
                  reducedMotion
                    ? { scaleY: baseH }
                    : {
                        scaleY: [baseH * 0.78, Math.min(0.86, baseH + 0.14), baseH * 0.68, baseH],
                      }
                }
                transition={{
                  duration: 3.2 + (idx % 3) * 0.65,
                  repeat: Infinity,
                  repeatType: 'mirror',
                  ease: 'easeInOut',
                  delay: idx * 0.16,
                }}
              />
            </div>
          ))}
        </div>

        {/* Traveling energy packet along feeder bus */}
        <div className="relative mt-2 h-[2px] w-full bg-white/10 rounded-full overflow-hidden">
          <motion.div
            className="h-full w-16 rounded-full bg-gradient-to-r from-transparent via-[#22d3ee] to-[#10b981]"
            animate={reducedMotion ? undefined : { x: ['-64px', '280px'] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
          />
        </div>
      </div>
    );
  }

  if (variant === 'it_park') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none relative my-auto rounded-[8px] border border-white/10 bg-[#051211]/80 p-3 overflow-hidden"
      >
        <div className="flex items-center justify-between font-mono text-[9.5px] tracking-widest text-white/60 mb-1.5">
          <span>SOLAR + BESS DISPATCH LOOP</span>
          <span className="text-[#10b981]">100 PORTS ACTIVE</span>
        </div>

        <svg viewBox="0 0 260 112" className="w-full h-24 block">
          {/* Animated power bus lines */}
          <path
            d="M42 32 L130 56 L218 32"
            fill="none"
            stroke="#10b981"
            strokeOpacity="0.22"
            strokeWidth="2"
          />
          <motion.path
            d="M42 32 L130 56 L218 32"
            fill="none"
            stroke="#10b981"
            strokeWidth="2"
            strokeDasharray="6 8"
            animate={reducedMotion ? undefined : { strokeDashoffset: [0, -28] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
          />

          <path
            d="M130 56 L130 94"
            fill="none"
            stroke="#22d3ee"
            strokeOpacity="0.25"
            strokeWidth="2.5"
          />
          <motion.path
            d="M130 56 L130 94"
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2.5"
            strokeDasharray="5 7"
            animate={reducedMotion ? undefined : { strokeDashoffset: [0, -24] }}
            transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
          />

          {/* Solar PV Node (Left) with expanding pulse ring */}
          {!reducedMotion && (
            <motion.circle
              cx="42"
              cy="32"
              r={12}
              fill="none"
              stroke="#10b981"
              strokeWidth="1.2"
              style={{ transformOrigin: '42px 32px' }}
              animate={{ scale: [1, 1.85], opacity: [0.65, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
          <rect
            x="18"
            y="18"
            width="48"
            height="28"
            rx="5"
            fill="#0b1f1c"
            stroke="#10b981"
            strokeOpacity="0.6"
          />
          <text
            x="42"
            y="30"
            textAnchor="middle"
            fill="#10b981"
            fontSize="7.5"
            fontFamily="JetBrains Mono, monospace"
          >
            PV 350
          </text>
          <text
            x="42"
            y="40"
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize="7"
            fontFamily="JetBrains Mono, monospace"
          >
            kWp
          </text>

          {/* Center Optimizer Core */}
          <motion.circle
            cx="130"
            cy="56"
            r={14}
            fill="#07191a"
            stroke="#22d3ee"
            strokeWidth="1.6"
            style={{ transformOrigin: '130px 56px' }}
            animate={reducedMotion ? undefined : { scale: [1, 1.08, 1] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          />
          <text
            x="130"
            y="59"
            textAnchor="middle"
            fill="#22d3ee"
            fontSize="7.5"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            LP
          </text>

          {/* BESS Battery Node (Right) with animated fill bar */}
          <rect
            x="194"
            y="18"
            width="48"
            height="28"
            rx="5"
            fill="#0b1f1c"
            stroke="#22d3ee"
            strokeOpacity="0.55"
          />
          <motion.rect
            x="198"
            y="36"
            width="40"
            height="5"
            rx="1.5"
            fill="#22d3ee"
            style={{ transformOrigin: '198px 38px' }}
            animate={reducedMotion ? { scaleX: 0.72 } : { scaleX: [0.42, 0.9, 0.58] }}
            transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          <text
            x="218"
            y="30"
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize="7.5"
            fontFamily="JetBrains Mono, monospace"
          >
            BESS 500
          </text>

          {/* Fleet Bus Pill (Bottom) */}
          <rect
            x="70"
            y="84"
            width="120"
            height="22"
            rx="4"
            fill="#07151a"
            stroke="#22d3ee"
            strokeOpacity="0.45"
          />
          <text
            x="130"
            y="98"
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize="7.5"
            fontFamily="JetBrains Mono, monospace"
          >
            90 AC + 10 DC BUS
          </text>
        </svg>
      </div>
    );
  }

  // simulation variant: Live validator stress-clamp oscilloscope
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative my-auto rounded-[8px] border border-white/10 bg-[#0a0f1c]/85 p-3 overflow-hidden"
    >
      <div className="flex items-center justify-between font-mono text-[9.5px] tracking-widest text-white/60 mb-1.5">
        <span>SURGE &amp; FAULT GUARDRAIL</span>
        <span className="inline-flex items-center gap-1 text-[#f59e0b]">
          <motion.span
            className="h-1.5 w-1.5 rounded-full bg-[#f59e0b]"
            animate={reducedMotion ? undefined : { opacity: [1, 0.25, 1] }}
            transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
          />
          0 BREACHES
        </span>
      </div>

      <div className="relative h-24 w-full overflow-hidden">
        {/* Moving radar sweep bar */}
        {!reducedMotion && (
          <motion.div
            className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-[#22d3ee]/15 to-transparent"
            animate={{ x: ['-40px', '280px'] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'linear' }}
          />
        )}

        <svg viewBox="0 0 260 92" className="w-full h-full block">
          {/* Red safe ceiling */}
          <line
            x1="4"
            y1="24"
            x2="256"
            y2="24"
            stroke="#ef4444"
            strokeOpacity="0.7"
            strokeDasharray="4 4"
            strokeWidth="1.2"
          />
          <text
            x="254"
            y="18"
            textAnchor="end"
            fill="#ef4444"
            fontSize="7.5"
            fontFamily="JetBrains Mono, monospace"
          >
            DERATE CEILING
          </text>

          {/* Uncontrolled spike ghost curve */}
          <path
            d="M6,68 C45,66 75,32 108,10 C134,-4 152,18 182,42 C210,58 232,54 254,48"
            fill="none"
            stroke="#ef4444"
            strokeOpacity="0.35"
            strokeDasharray="3 3"
            strokeWidth="1.3"
          />

          {/* Validator-clamped animated path */}
          <motion.path
            d="M6,68 C45,66 75,36 104,26 L154,26 C175,30 198,48 254,46"
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={320}
            animate={reducedMotion ? { strokeDashoffset: 0 } : { strokeDashoffset: [270, 0, 0] }}
            transition={{
              duration: 2.8,
              repeat: Infinity,
              ease: 'easeInOut',
              times: [0, 0.72, 1],
            }}
          />

          {/* Clamp trigger marker */}
          {!reducedMotion && (
            <motion.circle
              cx="128"
              cy="26"
              r={5}
              fill="none"
              stroke="#22d3ee"
              strokeWidth="1.3"
              style={{ transformOrigin: '128px 26px' }}
              animate={{ scale: [1, 2.5], opacity: [0.85, 0] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
          <circle cx="128" cy="26" r="3.2" fill="#22d3ee" />
          <text
            x="128"
            y="42"
            textAnchor="middle"
            fill="#22d3ee"
            fontSize="7.5"
            fontFamily="JetBrains Mono, monospace"
          >
            CLAMP ACTIVE
          </text>
        </svg>
      </div>
    </div>
  );
}
