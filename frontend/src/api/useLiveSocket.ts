import { useEffect, useRef } from 'react';
import { api } from '@/api/client';
import { SiteOverview, useGridStore } from '@/store/useGridStore';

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
      setWsStatus('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws/live`;

      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setWsStatus('offline');
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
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
      ws?.close();
    };
  }, [setLastError, setOverview, setSchedule, setWsStatus]);
}
