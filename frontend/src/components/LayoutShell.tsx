import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  Bot,
  Box,
  CalendarClock,
  Cpu,
  FlaskConical,
  LayoutDashboard,
  Menu,
  Pause,
  Play,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  TrendingUp,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { DURATIONS, EASINGS } from '@/motion/motionTokens';
import { useGridStore, UserRole } from '@/store/useGridStore';
import { StatusBadge } from './StatusBadge';

const NAV_GROUPS = [
  {
    group: 'Control Room',
    items: [
      { to: '/overview', label: 'Overview', icon: LayoutDashboard },
      { to: '/live', label: 'Live Monitor', icon: Activity },
      { to: '/twin', label: 'Digital Twin', icon: Box },
    ],
  },
  {
    group: 'Intelligence',
    items: [
      { to: '/forecast', label: 'Forecast', icon: TrendingUp },
      { to: '/scheduler', label: 'Scheduler', icon: CalendarClock },
      { to: '/optimization', label: 'Optimization', icon: Cpu },
    ],
  },
  {
    group: 'Operations',
    items: [
      { to: '/simulation', label: 'Sim Lab', icon: FlaskConical },
      { to: '/renewables', label: 'Renewables', icon: Sun },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/copilot', label: 'Copilot', icon: Bot },
      { to: '/settings', label: 'Settings', icon: SettingsIcon },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
const MOBILE_PRIMARY = ALL_NAV_ITEMS.slice(0, 4);

interface LayoutShellProps {
  onControlSpeed?: (speed: number, running: boolean) => void;
  onSwitchMode?: (mode: 'residential' | 'it_park') => void;
}

export function LayoutShell({ onControlSpeed, onSwitchMode }: LayoutShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const overview = useGridStore((s) => s.overview);
  const wsStatus = useGridStore((s) => s.wsStatus);
  const role = useGridStore((s) => s.role);
  const setRole = useGridStore((s) => s.setRole);
  const reducedMotion = useGridStore((s) => s.reducedMotion);
  const toggleReducedMotion = useGridStore((s) => s.toggleReducedMotion);

  const statusTone =
    overview?.system_status === 'critical' || overview?.system_status === 'outage'
      ? 'crit'
      : overview?.system_status === 'warning'
        ? 'warn'
        : 'ok';

  return (
    <div className="min-h-dvh bg-bg-0 text-text-0 flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-accent focus:px-3 focus:py-1.5 focus:text-bg-0 focus:font-medium"
      >
        Skip to content
      </a>

      {/* Desktop Instrument Rail */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col border-r border-line bg-bg-1"
      >
        <div className="flex items-center justify-between px-4 py-4 border-b border-line">
          <NavLink to="/" className="group block">
            <div className="font-display text-sm font-semibold tracking-wider text-text-0 group-hover:text-accent transition-colors">
              GRIDMIND AI
            </div>
            <div className="font-mono text-[10px] text-text-2 uppercase tracking-[0.2em]">
              ENERGY ORCHESTRATOR
            </div>
          </NavLink>
        </div>

        <nav className="flex-1 px-2.5 py-3 space-y-4 scroll-region">
          {NAV_GROUPS.map(({ group, items }) => (
            <div key={group} className="space-y-1">
              <div className="px-3 font-mono text-[10px] uppercase tracking-[0.18em] text-text-2">
                {group}
              </div>
              <div className="space-y-0.5">
                {items.map(({ to, label, icon: Icon }) => {
                  const isActive = location.pathname === to;
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      className={`relative flex items-center gap-2.5 rounded-sm px-3 py-2 text-[13px] transition-colors ${
                        isActive ? 'text-text-0 font-medium' : 'text-text-1 hover:text-text-0'
                      }`}
                    >
                      {isActive && (
                        <>
                          <motion.span
                            layoutId="nav-active-pill"
                            transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
                            className="absolute inset-0 rounded-sm bg-bg-2 border border-line-strong pointer-events-none"
                          />
                          <motion.span
                            layoutId="rail-notch"
                            transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
                            className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-accent pointer-events-none"
                          />
                        </>
                      )}
                      <Icon
                        className={`relative z-10 h-4 w-4 shrink-0 ${
                          isActive ? 'text-accent' : 'text-text-2'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="relative z-10">{label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-line space-y-2 text-xs">
          <div className="instrument-well px-2.5 py-1.5 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-text-2">
              Demo Role
            </span>
            <select
              aria-label="Demo role switcher"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="bg-transparent font-mono text-xs text-accent focus:outline-none"
            >
              <option value="viewer" className="bg-bg-1 text-text-0">
                Viewer
              </option>
              <option value="operator" className="bg-bg-1 text-text-0">
                Operator
              </option>
              <option value="admin" className="bg-bg-1 text-text-0">
                Admin
              </option>
            </select>
          </div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={toggleReducedMotion}
            className="w-full instrument-well flex items-center justify-between px-2.5 py-1.5 text-xs text-text-1 hover:text-text-0"
          >
            <span className="font-mono text-[10px] uppercase tracking-wider text-text-2">
              Reduced Motion
            </span>
            <span className="font-mono text-accent">{reducedMotion ? 'ON' : 'OFF'}</span>
          </motion.button>
        </div>
      </aside>

      {/* Tablet / Mobile slide-out nav drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: DURATIONS.fast }}
              className="fixed inset-0 bg-bg-0/80"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              aria-label="Mobile navigation"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
              className="relative z-10 w-64 max-w-[80vw] bg-bg-1 border-r border-line flex flex-col"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-line">
                <span className="font-display font-semibold tracking-wider">GRIDMIND AI</span>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setDrawerOpen(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-sm text-text-1 hover:text-text-0"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="flex-1 p-2 space-y-1 overflow-y-auto">
                {ALL_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-sm px-3 min-h-[44px] text-sm ${
                        isActive
                          ? 'bg-bg-2 text-accent border border-line-strong font-medium'
                          : 'text-text-1 hover:bg-bg-2 hover:text-text-0'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </nav>
              <div className="p-3 border-t border-line space-y-2">
                <label className="flex items-center justify-between text-xs text-text-2 font-mono">
                  <span>ROLE</span>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="rounded-sm border border-line bg-bg-0 px-2 py-1 text-text-0"
                  >
                    <option value="viewer">Viewer</option>
                    <option value="operator">Operator</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={toggleReducedMotion}
                  className="w-full min-h-[44px] flex items-center justify-between rounded-sm border border-line bg-bg-0 px-3 text-xs text-text-1"
                >
                  <span>Reduced Motion</span>
                  <span className="font-mono text-accent">{reducedMotion ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Telemetry Bar */}
        <header className="sticky top-0 z-30 border-b border-line bg-bg-1/95 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-sm border border-line text-text-1 hover:text-text-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="rounded-xs border border-warn/40 bg-warn/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-warn">
              SIMULATED
            </span>
            {overview && (
              <>
                <StatusBadge tone={statusTone} label={overview.system_status.toUpperCase()} />
                <div className="hidden sm:flex items-center gap-1 instrument-well p-0.5">
                  {(['residential', 'it_park'] as const).map((m) => {
                    const active = overview.mode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        disabled={role === 'viewer'}
                        onClick={() => onSwitchMode?.(m)}
                        className={`relative px-2.5 py-0.5 rounded-xs font-mono text-[11px] transition-colors ${
                          active ? 'text-accent' : 'text-text-2 hover:text-text-0'
                        } disabled:opacity-50`}
                      >
                        {active && (
                          <motion.span
                            layoutId="top-mode-pill"
                            transition={{ duration: DURATIONS.fast, ease: EASINGS.standard }}
                            className="absolute inset-0 rounded-xs bg-accent/15 pointer-events-none"
                          />
                        )}
                        <span className="relative z-10">
                          {m === 'residential' ? 'Residential' : 'IT Park'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {overview && (
              <div className="flex items-center gap-1.5 instrument-well px-2.5 py-1">
                <span className="mono-data text-xs text-text-0 font-medium">
                  {overview.sim_clock_label}
                </span>
                {overview.speed === 1 && overview.sim_running && (
                  <span className="font-mono text-[10px] text-ok uppercase tracking-wider">
                    REAL
                  </span>
                )}
                <span className="text-line-strong">|</span>
                {[1, 60, 360].map((spd) => {
                  const active = overview.sim_running && overview.speed === spd;
                  return (
                    <button
                      key={spd}
                      type="button"
                      disabled={role === 'viewer'}
                      onClick={() => onControlSpeed?.(spd, true)}
                      className={`relative px-1.5 py-0.5 rounded-xs font-mono text-[11px] ${
                        active ? 'text-bg-0 font-semibold' : 'text-text-1 hover:text-text-0'
                      } disabled:opacity-50`}
                    >
                      {active && (
                        <motion.span
                          layoutId="top-speed-pill"
                          transition={{ duration: DURATIONS.fast, ease: EASINGS.standard }}
                          className="absolute inset-0 rounded-xs bg-accent pointer-events-none"
                        />
                      )}
                      <span className="relative z-10">{spd}×</span>
                    </button>
                  );
                })}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  aria-label={overview.sim_running ? 'Pause simulation' : 'Resume simulation'}
                  disabled={role === 'viewer'}
                  onClick={() => onControlSpeed?.(overview.speed || 1, !overview.sim_running)}
                  className="p-1 text-text-1 hover:text-accent disabled:opacity-50"
                >
                  {overview.sim_running ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                </motion.button>
              </div>
            )}

            <div className="flex items-center gap-1.5 font-mono text-[11px]">
              {wsStatus === 'connected' ? (
                <span className="inline-flex items-center gap-1.5 text-ok">
                  <motion.span
                    animate={reducedMotion ? undefined : { opacity: [1, 0.35, 1] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="h-2 w-2 rounded-full bg-ok"
                  />
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">LIVE</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-crit">
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {wsStatus === 'offline' ? 'OFFLINE' : 'SYNCING'}
                  </span>
                </span>
              )}
            </div>

            <span className="hidden md:inline-flex items-center gap-1 font-mono text-[11px] text-text-2">
              <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
              VALIDATOR ON
            </span>
          </div>
        </header>

        {/* Live accessibility regions */}
        <div className="sr-only" aria-live="polite">
          {overview
            ? `Simulation at ${overview.sim_clock_label}, grid import ${overview.grid_import_kw} kilowatts of ${overview.safe_import_kw} safe limit.`
            : ''}
        </div>
        <div className="sr-only" aria-live="assertive">
          {overview?.system_status === 'critical' || overview?.system_status === 'outage'
            ? `Alert: System status ${overview.system_status}`
            : ''}
        </div>

        <main
          id="main-content"
          className="flex-1 min-w-0 px-3 sm:px-6 py-5 pb-20 lg:pb-8 max-w-[1600px] w-full mx-auto"
        >
          <AnimatePresence mode="wait">
            <div key={location.pathname}>
              <Outlet />
            </div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-bg-1 flex items-center justify-around px-1"
      >
        {MOBILE_PRIMARY.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center min-h-[52px] min-w-[56px] px-2 text-[11px] ${
                isActive ? 'text-accent font-medium' : 'text-text-2'
              }`
            }
          >
            <Icon className="h-4 w-4 mb-0.5" aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="flex flex-col items-center justify-center min-h-[52px] min-w-[56px] px-2 text-[11px] text-text-2"
        >
          <Menu className="h-4 w-4 mb-0.5" aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
