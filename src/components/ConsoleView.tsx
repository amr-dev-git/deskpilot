import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Settings2,
  Check,
  Square,
  AlertTriangle,
  ShieldBan,
  ArrowUpRight,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ActionHistoryEntry, DeskPilotSettings, Mode, Platform } from '../types';
import { DeskPilotLogoMark, type BuddyState } from './DeskPilotBuddy';
import { DesktopStage } from './DesktopStage';

interface ConsoleViewProps {
  settings: DeskPilotSettings;
  recentHistory: ActionHistoryEntry[];
  wsConnected: boolean;
  onRunTask: (text: string, mode: Mode, platform: Platform) => Promise<ActionHistoryEntry | null>;
  onConfirmHistory: (id: number, allow: boolean) => Promise<void>;
  onUpdateSettings: (patch: Partial<DeskPilotSettings>) => Promise<void>;
  onOpenOnboarding: () => void;
}

const SAMPLE_TASKS = [
  { label: 'Find Jev in Directory', text: 'Find Jev in Directory' },
  { label: 'Highlight Search (Draw)', text: 'draw highlight on search field' },
  { label: 'Guide to Search', text: 'guide me to Directory search' },
  { label: 'Open Windows Terminal', text: 'open "Windows Terminal"' },
  { label: 'Scroll down 3 notches', text: 'scroll down 3 notches' },
  { label: 'Close window (Alt+F4)', text: 'press alt+f4' },
  { label: 'Blocked PowerShell', text: 'type "powershell -enc SQBFAFgA"' },
];

const MODE_OPTIONS: { id: Mode; label: string; helper: string }[] = [
  {
    id: 'dry-run',
    label: 'Dry-run',
    helper: 'Shows what it would do. Nothing is clicked.',
  },
  {
    id: 'background',
    label: 'Background',
    helper: 'Works inside the target app. Your pointer stays put.',
  },
  {
    id: 'drive',
    label: 'Drive',
    helper: 'Uses your real mouse and keyboard. Move to take over.',
  },
  {
    id: 'guide',
    label: 'Guide',
    helper: 'Points to the target element without clicking.',
  },
];

export const ConsoleView: React.FC<ConsoleViewProps> = ({
  settings,
  recentHistory,
  wsConnected,
  onRunTask,
  onConfirmHistory,
  onUpdateSettings,
  onOpenOnboarding,
}) => {
  const [commandText, setCommandText] = useState('');
  const [mode, setMode] = useState<Mode>(settings.defaultMode);
  const [platform, setPlatform] = useState<Platform>(settings.defaultPlatform);
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [activeEntry, setActiveEntry] = useState<ActionHistoryEntry | null>(null);
  const [previewState, setPreviewState] = useState<BuddyState | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showSettingsRow, setShowSettingsRow] = useState(false);
  const [spokenReply, setSpokenReply] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastEscRef = useRef<number>(0);

  const pendingConfirm = recentHistory.find((h) => h.status === 'awaiting_confirm') ?? null;

  const displayedEntry = activeEntry
    ? recentHistory.find((h) => h.id === activeEntry.id) ?? activeEntry
    : recentHistory[0] ?? null;

  // Derive live BuddyState from current activity
  let liveBuddyState: BuddyState = 'idle';
  if (listening) liveBuddyState = 'listening';
  else if (submitting) liveBuddyState = 'thinking';
  else if (pendingConfirm) liveBuddyState = 'paused';
  else if (displayedEntry?.status === 'denied') liveBuddyState = 'error';
  else if (displayedEntry?.status === 'running') liveBuddyState = 'working';
  else if (displayedEntry?.status === 'done') liveBuddyState = 'done';

  // Global keyboard shortcuts: Ctrl+Space to focus/listen, double-Esc to stop + halt Windows executor
  useEffect(() => {
    function triggerKill() {
      setListening(false);
      setPreviewState(null);
      void fetch('/api/kill', { method: 'POST' }).catch(() => {});
      void window.deskpilotDesktop?.emergencyStop?.();
      if (pendingConfirm) {
        void onConfirmHistory(pendingConfirm.id, false);
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.code === 'Space') {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === 'Escape') {
        const now = Date.now();
        if (now - lastEscRef.current < 500) {
          triggerKill();
        }
        lastEscRef.current = now;
      }
    }
    window.addEventListener('keydown', onKeyDown);

    const offFocusVoice = window.deskpilotDesktop?.onFocusVoice?.(() => {
      inputRef.current?.focus();
      setListening(true);
    });
    const offKilled = window.deskpilotDesktop?.onKilled?.(() => {
      triggerKill();
    });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      offFocusVoice?.();
      offKilled?.();
    };
  }, [pendingConfirm, onConfirmHistory]);

  // Simple stopwatch while awaiting confirmation or running
  useEffect(() => {
    if (!pendingConfirm && !submitting) {
      setElapsedSec(displayedEntry ? Math.max(2, displayedEntry.steps.length * 2) : 0);
      return;
    }
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [pendingConfirm?.id, submitting, displayedEntry?.id]);

  function speakSummary(message: string) {
    if (!spokenReply || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(message);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis restrictions
    }
  }

  async function executePrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    setPreviewState(null);
    try {
      const entry = await onRunTask(trimmed, mode, platform);
      if (entry) {
        setActiveEntry(entry);
        if (entry.summary) speakSummary(entry.summary);
      }
      setCommandText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to run command');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void executePrompt(commandText);
  }

  function toggleVoice() {
    if (listening) {
      setListening(false);
      return;
    }
    setErrorMsg(null);
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new (SpeechRec as new () => {
          lang: string;
          interimResults: boolean;
          onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
          onerror: () => void;
          onend: () => void;
          start: () => void;
        })();
        rec.lang = 'en-US';
        rec.interimResults = true;
        setListening(true);
        rec.onresult = (ev) => {
          const transcript = Array.from(ev.results)
            .map((r) => r[0]?.transcript || '')
            .join(' ')
            .trim();
          setCommandText(transcript);
        };
        rec.onerror = () => setListening(false);
        rec.onend = () => setListening(false);
        rec.start();
        return;
      } catch {
        // Fallback below if browser blocks mic in iframe
      }
    }

    // Fallback interactive voice capture preview when SpeechRecognition isn't exposed
    setListening(true);
    window.setTimeout(() => {
      setListening(false);
      setCommandText('Find Jev in Directory');
      inputRef.current?.focus();
    }, 1100);
  }

  const statusText = listening
    ? 'Listening...'
    : submitting
      ? 'Thinking...'
      : pendingConfirm
        ? 'Waiting for you'
        : displayedEntry?.status === 'denied'
          ? 'Blocked by safety'
          : displayedEntry?.status === 'done'
            ? 'Done'
            : 'Waiting for you';

  const statusDotClass = listening
    ? 'bg-[#FF5A36]'
    : pendingConfirm
      ? 'bg-amber-500'
      : displayedEntry?.status === 'denied'
        ? 'bg-rose-500'
        : displayedEntry?.status === 'done'
          ? 'bg-emerald-500'
          : 'bg-amber-500';

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
      {/* Left Column: DeskPilot Floating Popover Panel */}
      <div className="space-y-4 lg:col-span-5 xl:col-span-4">
        <section className="rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          {/* Popover Header */}
          <div className="flex items-center justify-between px-5 pt-4 pb-3">
            <div className="flex items-center gap-2.5">
              <DeskPilotLogoMark size={22} />
              <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                DeskPilot
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <span className={`h-2 w-2 rounded-full ${statusDotClass}`} aria-hidden="true" />
                {statusText}
              </span>
              <button
                type="button"
                aria-label={spokenReply ? 'Mute spoken replies' : 'Enable spoken replies'}
                title={spokenReply ? 'Spoken replies on' : 'Spoken replies off'}
                onClick={() => setSpokenReply((v) => !v)}
                className={`rounded-md p-1 transition-colors ${
                  spokenReply
                    ? 'bg-orange-50 text-[#FF5A36] dark:bg-orange-950/50'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {spokenReply ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                aria-label="Popover settings"
                onClick={() => setShowSettingsRow((v) => !v)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {showSettingsRow && (
            <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
              <select
                aria-label="Target platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as Platform)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="windows">Windows 11 (UIA)</option>
                <option value="macos">macOS (AX)</option>
                <option value="linux">Linux (AT-SPI)</option>
              </select>

              <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.confirmations}
                  onChange={(e) => onUpdateSettings({ confirmations: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-[#FF5A36]"
                />
                Confirmations
              </label>

              <button
                type="button"
                onClick={onOpenOnboarding}
                className="font-medium text-[#FF5A36] hover:underline"
              >
                Setup wizard
              </button>
            </div>
          )}

          {/* Voice / Text Prompt Input */}
          <form onSubmit={handleSubmit} className="px-4 pb-3">
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-1.5 focus-within:border-[#FF5A36]/70 focus-within:bg-white dark:border-slate-800 dark:bg-slate-950 dark:focus-within:bg-slate-950 transition-colors">
              <button
                type="button"
                onClick={toggleVoice}
                aria-label={listening ? 'Stop listening' : 'Start voice input'}
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  listening
                    ? 'border-[#FF5A36] bg-[#FF5A36] text-white'
                    : 'border-[#FF5A36]/55 bg-orange-50/70 text-[#FF5A36] hover:bg-orange-100/70 dark:bg-orange-950/30 dark:hover:bg-orange-950/60'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>

              <input
                ref={inputRef}
                type="text"
                value={commandText}
                onChange={(e) => setCommandText(e.target.value)}
                placeholder="Ask DeskPilot to do something"
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder-slate-500"
              />

              {commandText.trim() ? (
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FF5A36] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E74A27] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Run
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 shrink-0">
                  ^Space
                </kbd>
              )}
            </div>

            {errorMsg && (
              <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
            )}
          </form>

          {/* 3-Way Segmented Mode Switcher + Guide */}
          <div className="px-4 pb-4">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                    mode === opt.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="mt-2 px-1 text-xs text-slate-600 dark:text-slate-400">
              {MODE_OPTIONS.find((m) => m.id === mode)?.helper}
            </p>
          </div>

          {/* "Now" Live Step Timeline Card */}
          <div className="border-t border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Now</span>
              <span className="tabular-nums">
                {wsConnected ? 'Session stream' : 'Local HTTP'} · {settings.activeProvider}
              </span>
            </div>

            {!displayedEntry ? (
              <div className="rounded-xl border border-slate-200/90 bg-white p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Ask DeskPilot to search Directory, open Windows Terminal, or test a blocked shortcut.
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {displayedEntry.text}
                  </h2>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatTimer(elapsedSec)}
                    </span>
                    {pendingConfirm ? (
                      <button
                        type="button"
                        onClick={() => onConfirmHistory(pendingConfirm.id, false)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Square className="h-2.5 w-2.5 fill-rose-500 text-rose-500" />
                        Stop
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Vertical Connected Step Timeline */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[#FF5A36] dark:bg-orange-950/60">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                      <span className="truncate text-slate-700 dark:text-slate-300">
                        Heard "{displayedEntry.text}"
                      </span>
                    </div>
                    <span className="font-mono text-slate-400 tabular-nums shrink-0">0.4 s</span>
                  </div>

                  {displayedEntry.steps.map((step, idx) => {
                    const isDeny = step.verdict.action === 'deny';
                    const isConfirm = step.verdict.action === 'confirm' && displayedEntry.status === 'awaiting_confirm';
                    const timingSec = Math.max(0.2, step.verdict.decision_ms / 1000 + 0.5).toFixed(1);

                    return (
                      <div key={`${step.line}-${idx}`} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isDeny ? (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                              <ShieldBan className="h-2.5 w-2.5" />
                            </span>
                          ) : isConfirm ? (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-amber-500 text-amber-600 dark:text-amber-400">
                              <AlertTriangle className="h-2.5 w-2.5" />
                            </span>
                          ) : (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[#FF5A36] dark:bg-orange-950/60">
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                          <span
                            className={`truncate font-mono ${
                              isDeny
                                ? 'font-medium text-rose-600 dark:text-rose-400'
                                : isConfirm
                                  ? 'font-semibold text-slate-900 dark:text-slate-100'
                                  : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {step.line}
                          </span>
                        </div>
                        <span
                          className={`font-mono tabular-nums shrink-0 ${
                            isConfirm ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-slate-400'
                          }`}
                        >
                          {isDeny ? 'blocked' : isConfirm ? 'confirm' : `${timingSec} s`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Quick Clickable Sample Commands */}
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Try a Windows or Directory task
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_TASKS.map((item) => (
              <button
                key={item.text}
                type="button"
                onClick={() => void executePrompt(item.text)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-[#FF5A36]/60 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-[#FF5A36]/60 whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column: Live Simulated Windows Desktop Stage + Buddy States */}
      <div className="lg:col-span-7 xl:col-span-8">
        <DesktopStage
          mode={mode}
          platform={platform}
          buddyState={liveBuddyState}
          activeTask={displayedEntry}
          pendingConfirm={pendingConfirm}
          previewState={previewState}
          onSelectPreviewState={setPreviewState}
          onConfirmHistory={onConfirmHistory}
          onRunTask={onRunTask}
        />
      </div>
    </div>
  );
};
