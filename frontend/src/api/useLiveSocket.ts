import { useEffect, useRef } from 'react';
import { api } from '@/api/client';
import { standaloneSim } from '@/api/standaloneSim';
import { SiteOverview, useGridStore } from '@/store/useGridStore';

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

export function useLiveSocket() {
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);
  const setWsStatus = useGridStore((s) => s.setWsStatus);
  const setLastError = useGridStore((s) => s.setLastError);

  const retryRef = useRef(0);
  const closedRef = useRef(false);

  useEffect(() => {
    closedRef.current = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let pingTimer: number | null = null;
    let standaloneTimer: number | null = null;
    let openedOnce = false;

    const isLocalHost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    function startStandaloneLoop() {
      if (standaloneTimer || closedRef.current) return;
      setWsStatus('connected');
      setOverview(standaloneSim.getOverview());
      setSchedule(standaloneSim.getSchedule());
      standaloneTimer = window.setInterval(() => {
        if (closedRef.current) return;
        setOverview(standaloneSim.tick());
      }, 1000);
    }

    async function syncRest() {
      try {
        const [ov, sched] = await Promise.all([api.getOverview(), api.getSchedule()]);
        setOverview(ov);
        setSchedule(sched);
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Unable to sync telemetry');
      }
    }

    function connect() {
      if (closedRef.current) return;
      if (!isLocalHost && !API_BASE) {
        startStandaloneLoop();
        return;
      }

      setWsStatus('connecting');
      const wsBase = API_BASE
        ? API_BASE.replace(/^http/, 'ws')
        : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
      const wsUrl = `${wsBase}/ws/live`;

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        startStandaloneLoop();
        return;
      }

      ws.onopen = () => {
        openedOnce = true;
        retryRef.current = 0;
        setWsStatus('connected');
        void syncRest();
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 10000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            overview?: SiteOverview;
          };
          if ((msg.type === 'snapshot' || msg.type === 'delta') && msg.overview) {
            setOverview(msg.overview);
          }
        } catch {
          // ignore malformed heartbeat
        }
      };

      ws.onclose = () => {
        if (pingTimer) window.clearInterval(pingTimer);
        if (!closedRef.current) {
          if (!openedOnce && !API_BASE) {
            startStandaloneLoop();
            return;
          }
          setWsStatus('offline');
          scheduleReconnect();
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    function scheduleReconnect() {
      if (closedRef.current) return;
      const delay = Math.min(8000, 600 * Math.pow(1.6, retryRef.current));
      retryRef.current += 1;
      retryTimer = window.setTimeout(connect, delay);
    }

    connect();

    return () => {
      closedRef.current = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (standaloneTimer) window.clearInterval(standaloneTimer);
      ws?.close();
    };
  }, [setLastError, setOverview, setSchedule, setWsStatus]);
}
