import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { api } from '@/api/client';
import { useLiveSocket } from '@/api/useLiveSocket';
import { StateNotice } from '@/components/EmptyErrorState';
import { LayoutShell } from '@/components/LayoutShell';
import { StartupOverlay } from '@/motion/StartupOverlay';
import { LandingPage } from '@/pages/LandingPage';
import { SiteMode, useGridStore } from '@/store/useGridStore';

const OverviewPage = lazy(() =>
  import('@/pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const LiveMonitoringPage = lazy(() =>
  import('@/pages/LiveMonitoringPage').then((m) => ({ default: m.LiveMonitoringPage }))
);
const DigitalTwinPage = lazy(() =>
  import('@/pages/DigitalTwinPage').then((m) => ({ default: m.DigitalTwinPage }))
);
const ForecastPage = lazy(() =>
  import('@/pages/ForecastPage').then((m) => ({ default: m.ForecastPage }))
);
const SchedulerPage = lazy(() =>
  import('@/pages/SchedulerPage').then((m) => ({ default: m.SchedulerPage }))
);
const OptimizationPage = lazy(() =>
  import('@/pages/OptimizationPage').then((m) => ({ default: m.OptimizationPage }))
);
const SimulationLabPage = lazy(() =>
  import('@/pages/SimulationLabPage').then((m) => ({ default: m.SimulationLabPage }))
);
const RenewablesPage = lazy(() =>
  import('@/pages/RenewablesPage').then((m) => ({ default: m.RenewablesPage }))
);
const AnalyticsPage = lazy(() =>
  import('@/pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const CopilotPage = lazy(() =>
  import('@/pages/CopilotPage').then((m) => ({ default: m.CopilotPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 2000,
    },
  },
});

function ControlRoomApp() {
  useLiveSocket();
  const { pathname } = useLocation();
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);
  const reducedMotion = useGridStore((s) => s.reducedMotion);

  async function handleControlSpeed(speed: number, running: boolean) {
    if (running) {
      await api.startSim(speed);
    } else {
      await api.pauseSim();
    }
    const ov = await api.getOverview();
    setOverview(ov);
  }

  async function handleSwitchMode(mode: SiteMode) {
    const ov = await api.switchMode(mode);
    const sc = await api.getSchedule();
    setOverview(ov);
    setSchedule(sc);
  }

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      {pathname !== '/' && <StartupOverlay />}
      <Suspense fallback={<StateNotice kind="loading" title="Loading view..." />}>
        <Routes>
          <Route
            path="/"
            element={
              <LandingPage
                onSelectMode={async (mode) => {
                  await handleSwitchMode(mode);
                }}
              />
            }
          />
          <Route
            element={
              <LayoutShell
                onControlSpeed={(spd, run) => void handleControlSpeed(spd, run)}
                onSwitchMode={(m) => void handleSwitchMode(m)}
              />
            }
          >
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/live" element={<LiveMonitoringPage />} />
            <Route path="/twin" element={<DigitalTwinPage />} />
            <Route path="/forecast" element={<ForecastPage />} />
            <Route path="/scheduler" element={<SchedulerPage />} />
            <Route path="/optimization" element={<OptimizationPage />} />
            <Route path="/simulation" element={<SimulationLabPage />} />
            <Route path="/renewables" element={<RenewablesPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/copilot" element={<CopilotPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/overview" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </MotionConfig>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ControlRoomApp />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
