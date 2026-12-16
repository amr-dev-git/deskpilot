import React, { useState } from 'react';
import {
  Play,
  ShieldCheck,
  ShieldAlert,
  ShieldBan,
  Check,
  X,
  Terminal,
  Zap,
} from 'lucide-react';
import type { ActionHistoryEntry, DeskPilotSettings, Mode, Platform } from '../types';

interface ConsoleViewProps {
  settings: DeskPilotSettings;
  recentHistory: ActionHistoryEntry[];
  wsConnected: boolean;
  onRunTask: (text: string, mode: Mode, platform: Platform) => Promise<ActionHistoryEntry | null>;
  onConfirmHistory: (id: number, allow: boolean) => Promise<void>;
  onUpdateSettings: (patch: Partial<DeskPilotSettings>) => Promise<void>;
}

const QUICK_PROMPTS = [
  { label: 'Scroll viewport', text: 'scroll down 3 notches' },
  { label: 'Open Terminal', text: 'open "Windows Terminal"' },
  { label: 'Browser find', text: 'press control+f' },
  { label: 'Close window (confirm)', text: 'press alt+f4' },
  { label: 'Run box (confirm)', text: 'press win+r' },
  { label: 'Blocked PowerShell', text: 'type "powershell -enc SQBFAFgA"' },
];

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'dry-run', label: 'Dry-run', hint: 'Plans actions without posting input' },
  { id: 'background', label: 'Background', hint: 'Acts inside target window via UIA' },
  { id: 'drive', label: 'Drive', hint: 'Uses desktop mouse and keyboard' },
  { id: 'guide', label: 'Guide', hint: 'Points and highlights only, never acts' },
];

export const ConsoleView: React.FC<ConsoleViewProps> = ({
  settings,
  recentHistory,
  wsConnected,
  onRunTask,
  onConfirmHistory,
  onUpdateSettings,
}) => {
  const [commandText, setCommandText] = useState('');
  const [mode, setMode] = useState<Mode>(settings.defaultMode);
  const [platform, setPlatform] = useState<Platform>(settings.defaultPlatform);
  const [submitting, setSubmitting] = useState(false);
  const [activeEntry, setActiveEntry] = useState<ActionHistoryEntry | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pendingConfirm = recentHistory.find((h) => h.status === 'awaiting_confirm') ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = commandText.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const entry = await onRunTask(trimmed, mode, platform);
      if (entry) setActiveEntry(entry);
      setCommandText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to plan command');
    } finally {
      setSubmitting(false);
    }
  }

  const displayedEntry = activeEntry
    ? recentHistory.find((h) => h.id === activeEntry.id) ?? activeEntry
    : recentHistory[0] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Windows Desktop Co-Pilot
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Type a voice transcript or command phrase. Instant grammar matches in under 1 ms; every step passes through the safety gate.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-emerald-600' : 'bg-amber-500'}`}
              aria-hidden="true"
            />
            {wsConnected ? 'Session stream connected' : 'HTTP fallback active'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Provider: {settings.activeProvider}</span>
        </div>
      </div>

      {pendingConfirm && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-300 bg-amber-50 px-5 py-4 dark:border-amber-800/70 dark:bg-amber-950/40"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Confirmation required before execution
              </p>
              <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-mono dark:bg-amber-900/60">
                  {pendingConfirm.text}
                </code>{' '}
                — {pendingConfirm.summary}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onConfirmHistory(pendingConfirm.id, false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirmHistory(pendingConfirm.id, true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-700 whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              Allow & Run
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <form
            onSubmit={handleSubmit}
            className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-800">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      mode === m.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <select
                  aria-label="Target platform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as Platform)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="windows">Windows 11 (UIA)</option>
                  <option value="macos">macOS (AX)</option>
                  <option value="linux">Linux (AT-SPI)</option>
                </select>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.confirmations}
                    onChange={(e) => onUpdateSettings({ confirmations: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Confirmations
                </label>
              </div>
            </div>

            <label htmlFor="copilot-input" className="sr-only">
              Voice transcript or command
            </label>
            <div className="flex gap-2">
              <input
                id="copilot-input"
                type="text"
                value={commandText}
                onChange={(e) => setCommandText(e.target.value)}
                placeholder='Ask DeskPilot (e.g. "open Windows Terminal", "scroll down 3 notches", "press control+f")'
                className="flex-1 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
              />
              <button
                type="submit"
                disabled={submitting || !commandText.trim()}
                className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4" />
                {submitting ? 'Running...' : 'Run'}
              </button>
            </div>

            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              {MODES.find((m) => m.id === mode)?.hint}
            </p>

            {errorMsg && (
              <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">{errorMsg}</p>
            )}
          </form>

          <div>
            <p className="mb-2.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              Sample desktop commands
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q.text}
                  type="button"
                  onClick={() => setCommandText(q.text)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Latest Command Plan
                </h2>
              </div>
              {displayedEntry && (
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {displayedEntry.matched} · {displayedEntry.mode} · #{displayedEntry.id}
                </span>
              )}
            </div>

            {!displayedEntry ? (
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No commands executed yet. Enter a phrase or pick a sample command to inspect the execution plan.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Input</div>
                  <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {displayedEntry.text}
                  </div>
                  {displayedEntry.summary && (
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {displayedEntry.summary}
                    </div>
                  )}
                </div>

                <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                  {displayedEntry.steps.map((step, idx) => {
                    const verdictColor =
                      step.verdict.action === 'allow'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : step.verdict.action === 'confirm'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400';
                    const VerdictIcon =
                      step.verdict.action === 'allow'
                        ? ShieldCheck
                        : step.verdict.action === 'confirm'
                          ? ShieldAlert
                          : ShieldBan;
                    return (
                      <div key={`${step.line}-${idx}`} className="py-3">
                        <div className="flex items-center justify-between gap-2">
                          <code className="text-xs font-mono text-slate-900 dark:text-slate-100 break-all">
                            {step.line}
                          </code>
                          <span className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${verdictColor}`}>
                            <VerdictIcon className="h-3.5 w-3.5" />
                            {step.verdict.action}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>{step.verdict.reason}</span>
                          <span className="inline-flex items-center gap-1">
                            <Zap className="h-3 w-3" />
                            {step.verdict.decision_ms.toFixed(2)} ms
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
