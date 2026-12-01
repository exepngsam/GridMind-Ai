import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bot, CheckCircle2, Send } from 'lucide-react';
import { api, CopilotResponse } from '@/api/client';
import { StatusBadge } from '@/components/StatusBadge';
import { MotionPage } from '@/motion/MotionPage';
import { DURATIONS, EASINGS } from '@/motion/motionTokens';
import { useGridStore } from '@/store/useGridStore';

interface Message {
  id: string;
  sender: 'user' | 'copilot';
  text: string;
  meta?: CopilotResponse;
}

const SUGGESTED_PROMPTS = [
  'Why did EV-14 get delayed?',
  'What is the current peak forecast?',
  'What if sudden arrivals happen?',
  'Summarize current site capacity and fairness',
];

export function CopilotPage() {
  const role = useGridStore((s) => s.role);
  const setOverview = useGridStore((s) => s.setOverview);
  const setSchedule = useGridStore((s) => s.setSchedule);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'copilot',
      text: 'GRIDMIND Copilot ready. Questions are answered strictly from live simulator, optimizer, and forecast APIs. Proposed actions require Operator confirmation.',
    },
  ]);

  async function ask(q: string) {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setInput('');
    setAppliedMsg(null);
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text: trimmed }]);
    setLoading(true);
    try {
      const res = await api.queryCopilot(trimmed, role);
      setMessages((prev) => [
        ...prev,
        { id: `c-${Date.now()}`, sender: 'copilot', text: res.answer, meta: res },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'copilot',
          text: err instanceof Error ? err.message : 'Copilot query failed',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function confirmAction(action: NonNullable<CopilotResponse['proposed_action']>) {
    if (role === 'viewer') return;
    if (action.action_type === 'run_optimization') {
      const sc = await api.runOptimization();
      const ov = await api.getOverview();
      setSchedule(sc);
      setOverview(ov);
      setAppliedMsg('Confirmed: Re-optimization ran and passed safety validator.');
    } else if (action.action_type === 'trigger_scenario') {
      const res = await api.triggerScenario(action.payload.scenario ?? 'sudden_arrivals');
      setOverview(res.overview);
      setSchedule(res.schedule);
      setAppliedMsg(`Confirmed: Scenario ${res.scenario} applied under validator limits.`);
    }
  }

  return (
    <MotionPage className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-semibold text-text-0">
            GRIDMIND Operations Copilot
          </h1>
          <p className="text-xs text-text-1">
            Tool-grounded assistant. Cannot alter limits or bypass the deterministic validator.
          </p>
        </div>
        <StatusBadge tone="accent" label="DETERMINISTIC TOOL CALLING" />
      </div>

      {appliedMsg && <StatusBadge tone="ok" label={appliedMsg} />}

      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => void ask(p)}
            className="rounded-sm border border-line bg-bg-1 px-3 py-1.5 font-mono text-xs text-text-1 hover:border-accent hover:text-accent"
          >
            {p}
          </button>
        ))}
      </div>

      <div className="panel-surface p-4 space-y-3 min-h-[340px] max-h-[500px] scroll-region">
        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: DURATIONS.base, ease: EASINGS.emphasized }}
              className={`rounded-sm border p-3 text-xs space-y-2 ${
                m.sender === 'user'
                  ? 'border-accent/40 bg-accent/10 ml-auto max-w-[85%]'
                  : 'border-line bg-bg-0 mr-auto max-w-[92%]'
              }`}
            >
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase text-text-2">
                {m.sender === 'copilot' && (
                  <Bot className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                )}
                <span>{m.sender === 'user' ? 'Operator' : 'GRIDMIND Copilot'}</span>
                {m.meta && (
                  <span className="text-accent">· {m.meta.mode.replaceAll('_', ' ')}</span>
                )}
              </div>
              <div className="text-text-0 leading-relaxed whitespace-pre-wrap">{m.text}</div>

              {m.meta && m.meta.citations.length > 0 && (
                <div className="border-t border-line pt-2 font-mono text-[10px] text-text-2 space-y-0.5">
                  <div>Data cited: {m.meta.citations.join(' · ')}</div>
                  <div>Tools: {m.meta.tools_called.join(', ')}</div>
                </div>
              )}

              {m.meta?.proposed_action && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={role === 'viewer'}
                    onClick={() => void confirmAction(m.meta!.proposed_action!)}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-ok px-3 py-1.5 font-mono text-xs font-semibold text-bg-0 hover:brightness-110 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Confirm: {m.meta.proposed_action.label}
                  </button>
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
        className="flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about EV-14, forecast peaks, transformer capacity, or scenarios..."
          className="flex-1 rounded-sm border border-line bg-bg-1 px-3 py-2.5 text-sm text-text-0 placeholder:text-text-2"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-sm bg-accent px-4 py-2.5 font-display text-xs font-semibold text-bg-0 hover:brightness-110 disabled:opacity-50 min-h-[44px]"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          Ask
        </button>
      </form>
    </MotionPage>
  );
}
