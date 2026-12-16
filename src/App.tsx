import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Terminal,
  Bookmark,
  History,
  ShieldCheck,
  Cpu,
  Sun,
  Moon,
  BookOpen,
} from 'lucide-react';
import { ConsoleView } from './components/ConsoleView';
import { MacrosView } from './components/MacrosView';
import { HistoryView } from './components/HistoryView';
import { SafetyMcpView } from './components/SafetyMcpView';
import { ProvidersView } from './components/ProvidersView';
import type {
  ActionHistoryEntry,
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

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'console', label: 'Co-Pilot Console', icon: Terminal },
  { id: 'macros', label: 'Macros', icon: Bookmark },
  { id: 'history', label: 'Action History', icon: History },
  { id: 'safety-mcp', label: 'Safety & MCP', icon: ShieldCheck },
  { id: 'providers', label: 'Providers', icon: Cpu },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('console');
  const [dark, setDark] = useState(false);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<ActionHistoryEntry[]>([]);
  const [macros, setMacros] = useState<MacroEntry[]>([]);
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
          data: { mode: settings.defaultMode, platform: settings.defaultPlatform, confirmations: settings.confirmations },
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

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Co-Pilot Console';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <aside className="hidden md:flex md:w-64 md:flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-14 items-center px-5 border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            DeskPilot
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="font-medium text-slate-700 dark:text-slate-300">Local Encrypted Vault</div>
          <div className="mt-0.5 font-mono">{storage.cipher.toUpperCase()} · {history.length} actions</div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-14 items-center justify-between gap-8 border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
            <span className="md:hidden font-display font-bold text-slate-900 dark:text-slate-100">DeskPilot</span>
            <span className="md:hidden" aria-hidden="true">/</span>
            <span className="hidden md:inline text-slate-900 dark:text-slate-100">DeskPilot</span>
            <span className="hidden md:inline" aria-hidden="true">/</span>
            <span>{activeLabel}</span>
          </div>

          <nav className="flex md:hidden items-center gap-3 overflow-x-auto text-xs font-medium">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 ${
                  activeTab === item.id ? 'text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/docs/"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Docs
            </a>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {dark ? 'Light' : 'Dark'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            {loading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-8 w-64 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-36 rounded-lg bg-slate-200 dark:bg-slate-800" />
                <div className="h-48 rounded-lg bg-slate-200 dark:bg-slate-800" />
              </div>
            ) : activeTab === 'console' ? (
              <ConsoleView
                settings={settings}
                recentHistory={history}
                wsConnected={wsConnected}
                onRunTask={handleRunTask}
                onConfirmHistory={handleConfirmHistory}
                onUpdateSettings={handleUpdateSettings}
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
              />
            ) : activeTab === 'safety-mcp' ? (
              <SafetyMcpView
                settings={settings}
                mcpTools={mcpTools}
                onUpdateSettings={handleUpdateSettings}
              />
            ) : (
              <ProvidersView
                providers={providers}
                storage={storage}
                benchmarks={benchmarks}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
