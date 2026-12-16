import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sun, Moon, BookOpen, SlidersHorizontal } from 'lucide-react';
import { ConsoleView } from './components/ConsoleView';
import { MacrosView } from './components/MacrosView';
import { HistoryView } from './components/HistoryView';
import { SafetyMcpView } from './components/SafetyMcpView';
import { ProvidersView } from './components/ProvidersView';
import { DeskPilotLogoMark } from './components/DeskPilotBuddy';
import { OnboardingModal } from './components/OnboardingModal';
import type {
  ActionHistoryEntry,
  AppNoteEntry,
  BenchmarkSummary,
  DeskPilotSettings,
  MacroEntry,
  McpTool,
  Mode,
  NavTab,
  Platform,
  ProviderStatus,
  StorageInfo,
} from './types';

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'console', label: 'Co-Pilot' },
  { id: 'macros', label: 'Macros' },
  { id: 'history', label: 'History' },
  { id: 'safety-mcp', label: 'Safety & MCP' },
  { id: 'providers', label: 'Models' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('console');
  const [dark, setDark] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<ActionHistoryEntry[]>([]);
  const [macros, setMacros] = useState<MacroEntry[]>([]);
  const [notes, setNotes] = useState<AppNoteEntry[]>([]);
  const [settings, setSettings] = useState<DeskPilotSettings>({
    defaultMode: 'background',
    defaultPlatform: 'windows',
    confirmations: true,
    mcpEnabled: true,
    activeProvider: 'fake:demo',
  });
  const [storage, setStorage] = useState<StorageInfo>({
    backend: 'local-encrypted-json',
    cipher: 'aes-256-gcm',
    keySource: 'ephemeral-session-key',
    file: 'data/deskpilot-store.enc.json',
  });
  const [mcpTools, setMcpTools] = useState<McpTool[]>([]);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkSummary[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [stateRes, modelsRes, benchRes] = await Promise.all([
        fetch('/api/state'),
        fetch('/api/models'),
        fetch('/api/benchmarks'),
      ]);
      if (stateRes.ok) {
        const s = await stateRes.json();
        setHistory(s.history || []);
        setMacros(s.macros || []);
        setNotes(s.notes || []);
        if (s.settings) setSettings(s.settings);
        if (s.storage) setStorage(s.storage);
        setMcpTools(s.mcpTools || []);
      }
      if (modelsRes.ok) {
        const m = await modelsRes.json();
        setProviders(m.providers || []);
      }
      if (benchRes.ok) {
        const b = await benchRes.json();
        setBenchmarks(b.benchmarks || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [dark]);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/v1/session`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      ws.send(
        JSON.stringify({
          type: 'session.create',
          data: {
            mode: settings.defaultMode,
            platform: settings.defaultPlatform,
            confirmations: settings.confirmations,
          },
        }),
      );
    };
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'task.updated' && msg.data?.task) {
          const updated: ActionHistoryEntry = msg.data.task;
          setHistory((prev) => {
            const exists = prev.some((h) => h.id === updated.id);
            return exists ? prev.map((h) => (h.id === updated.id ? updated : h)) : [updated, ...prev];
          });
        }
      } catch {
        // ignore non-JSON frames
      }
    };

    return () => {
      ws.close();
    };
  }, [settings.defaultMode, settings.defaultPlatform, settings.confirmations]);

  async function handleRunTask(text: string, mode: Mode, platform: Platform): Promise<ActionHistoryEntry | null> {
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, mode, platform, confirmations: settings.confirmations }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Request failed');
    }
    const data = await res.json();
    if (data.entry) {
      setHistory((prev) => [data.entry, ...prev]);
      return data.entry;
    }
    return null;
  }

  async function handleConfirmHistory(id: number, allow: boolean) {
    const res = await fetch(`/api/history/${id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allow }),
    });
    if (res.ok) {
      const data = await res.json();
      setHistory((prev) => prev.map((h) => (h.id === id ? data.entry : h)));
    }
  }

  async function handleClearHistory() {
    const res = await fetch('/api/history', { method: 'DELETE' });
    if (res.ok) setHistory([]);
  }

  async function handleCreateMacro(input: {
    name: string;
    triggerPhrase: string;
    targetApp: string;
    mode: Mode;
    lines: string[];
  }) {
    const res = await fetch('/api/macros', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Could not create macro');
    }
    const data = await res.json();
    if (data.macro) setMacros((prev) => [data.macro, ...prev]);
  }

  async function handleRunMacro(id: string) {
    const res = await fetch(`/api/macros/${id}/run`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      if (data.macro) setMacros((prev) => prev.map((m) => (m.id === id ? data.macro : m)));
      if (data.entry) setHistory((prev) => [data.entry, ...prev]);
    }
  }

  async function handleDeleteMacro(id: string) {
    const res = await fetch(`/api/macros/${id}`, { method: 'DELETE' });
    if (res.ok) setMacros((prev) => prev.filter((m) => m.id !== id));
  }

  async function handleUpdateSettings(patch: Partial<DeskPilotSettings>) {
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.settings) setSettings(data.settings);
    }
  }

  async function handleCreateNote(appName: string, note: string) {
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appName, note }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.note) setNotes((prev) => [data.note, ...prev]);
    }
  }

  async function handleDeleteNote(id: string) {
    const res = await fetch(`/api/notes/${id}`, { method: 'DELETE' });
    if (res.ok) setNotes((prev) => prev.filter((n) => n.id !== id));
  }

  async function handleRerunHistory(text: string, mode: Mode, platform: Platform) {
    setActiveTab('console');
    await handleRunTask(text, mode, platform);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-slate-900 dark:bg-[#0B0E14] dark:text-slate-100">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/90">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Brand mark */}
          <button
            type="button"
            onClick={() => setActiveTab('console')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <DeskPilotLogoMark size={24} />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              DeskPilot
            </span>
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="flex items-center gap-5 overflow-x-auto text-sm font-medium" aria-label="Primary">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-slate-950 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-[#FF5A36]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary action + theme & docs */}
          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="/docs/"
              className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Docs
            </a>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle color theme"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setOnboardingOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5A36] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E74A27] whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Setup
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-6 sm:px-6 lg:py-8">
        <div className="mx-auto max-w-7xl">
          {loading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-8 w-64 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-96 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            </div>
          ) : activeTab === 'console' ? (
            <ConsoleView
              settings={settings}
              recentHistory={history}
              wsConnected={wsConnected}
              onRunTask={handleRunTask}
              onConfirmHistory={handleConfirmHistory}
              onUpdateSettings={handleUpdateSettings}
              onOpenOnboarding={() => setOnboardingOpen(true)}
            />
          ) : activeTab === 'macros' ? (
            <MacrosView
              macros={macros}
              onCreateMacro={handleCreateMacro}
              onRunMacro={handleRunMacro}
              onDeleteMacro={handleDeleteMacro}
            />
          ) : activeTab === 'history' ? (
            <HistoryView
              history={history}
              onConfirmHistory={handleConfirmHistory}
              onClearHistory={handleClearHistory}
              onRerun={handleRerunHistory}
            />
          ) : activeTab === 'safety-mcp' ? (
            <SafetyMcpView
              settings={settings}
              mcpTools={mcpTools}
              onUpdateSettings={handleUpdateSettings}
            />
          ) : (
            <ProvidersView
              settings={settings}
              providers={providers}
              storage={storage}
              benchmarks={benchmarks}
              notes={notes}
              onUpdateSettings={handleUpdateSettings}
              onCreateNote={handleCreateNote}
              onDeleteNote={handleDeleteNote}
            />
          )}
        </div>
      </main>

      <footer className="border-t border-slate-200/80 bg-white/70 px-6 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span>
            DeskPilot · Open-source voice & vision AI co-pilot for Windows desktop control
          </span>
          <span className="font-mono tabular-nums">
            {storage.cipher.toUpperCase()} vault · {macros.length} macros · {history.length} actions
          </span>
        </div>
      </footer>

      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        settings={settings}
        providers={providers}
        storage={storage}
        onUpdateSettings={handleUpdateSettings}
      />
    </div>
  );
}
