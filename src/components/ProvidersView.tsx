import React, { useState } from 'react';
import { HardDrive, Shield, Cpu, Check, StickyNote, Plus, Trash2 } from 'lucide-react';
import type {
  AppNoteEntry,
  BenchmarkSummary,
  DeskPilotSettings,
  ProviderStatus,
  StorageInfo,
} from '../types';

interface ProvidersViewProps {
  settings: DeskPilotSettings;
  providers: ProviderStatus[];
  storage: StorageInfo;
  benchmarks: BenchmarkSummary[];
  notes: AppNoteEntry[];
  onUpdateSettings: (patch: Partial<DeskPilotSettings>) => Promise<void>;
  onCreateNote: (appName: string, note: string) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
}

const SELECTABLE_MODELS = [
  { id: 'fake:demo', label: 'Demo (scripted local)', vendor: 'demo', note: 'Runs locally with zero external API calls' },
  { id: 'gemini:gemini-3-flash-preview', label: 'Google Gemini 3 Flash', vendor: 'gemini', note: 'Fast vision + voice planning via server env' },
  { id: 'openai:gpt-5', label: 'OpenAI GPT-5', vendor: 'openai', note: 'Computer-use capable via server env' },
  { id: 'anthropic:claude-sonnet-4-5', label: 'Anthropic Claude Sonnet 4.5', vendor: 'anthropic', note: 'Desktop UIA + vision planning via server env' },
  { id: 'openrouter:auto', label: 'OpenRouter Auto', vendor: 'openrouter', note: 'Multi-model routing via server env' },
  { id: 'ollama:qwen2.5-vl', label: 'Local Ollama (Qwen2.5-VL)', vendor: 'local', note: '100% offline local vision model' },
];

export const ProvidersView: React.FC<ProvidersViewProps> = ({
  settings,
  providers,
  storage,
  benchmarks,
  notes,
  onUpdateSettings,
  onCreateNote,
  onDeleteNote,
}) => {
  const [appName, setAppName] = useState('Directory');
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!appName.trim() || !noteText.trim()) return;
    setSavingNote(true);
    try {
      await onCreateNote(appName, noteText);
      setNoteText('');
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Models, App Notes & Local Vault
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Switch the active DeskPilot model, store per-app Windows context notes, and inspect encrypted local storage.
        </p>
      </div>

      {/* Interactive Model Selector */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Active Co-Pilot Model
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            Current: {settings.activeProvider}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SELECTABLE_MODELS.map((m) => {
            const active = settings.activeProvider === m.id;
            const envStatus = providers.find((p) => p.vendor === m.vendor);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => void onUpdateSettings({ activeProvider: m.id })}
                className={`flex flex-col justify-between rounded-lg border p-3.5 text-left transition-colors ${
                  active
                    ? 'border-[#FF5A36] bg-orange-50/50 dark:border-[#FF5A36] dark:bg-orange-950/20'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{m.label}</span>
                  {active && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF5A36] shrink-0">
                      <Check className="h-3 w-3" />
                      Active
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">{m.note}</p>
                <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span className="truncate">{m.id}</span>
                  {envStatus && (
                    <span className={envStatus.configured ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                      {envStatus.configured ? 'env ready' : 'env unset'}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Per-App Windows Notes persisted in AES-256-GCM */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex items-center gap-2">
          <StickyNote className="h-4 w-4 text-[#FF5A36]" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Windows App Notes & Hints
          </h2>
        </div>

        <form onSubmit={handleAddNote} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            value={appName}
            onChange={(e) => setAppName(e.target.value)}
            placeholder="App name (e.g. Directory)"
            className="sm:col-span-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Context hint saved for DeskPilot (e.g. Search box is top-center)"
            className="sm:col-span-7 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={savingNote || !appName.trim() || !noteText.trim()}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#FF5A36] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E74A27] disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Note
          </button>
        </form>

        <div className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
          {notes.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 dark:text-slate-400">No app notes saved yet.</p>
          ) : (
            notes.map((n) => (
              <div key={n.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{n.appName}</span>
                  <span className="mx-2 text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-600 dark:text-slate-300">{n.note}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Delete note for ${n.appName}`}
                  onClick={() => void onDeleteNote(n.id)}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <HardDrive className="h-4 w-4 text-[#FF5A36]" />
            Local Encrypted Store
          </div>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Backend</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">{storage.backend}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Cipher</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">{storage.cipher}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Key Source</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">{storage.keySource}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Vault Path</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">{storage.file}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Cpu className="h-4 w-4 text-[#FF5A36]" />
            Desktop Stack
          </div>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Package Name</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">deskpilot</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Target Shell</dt>
              <dd className="text-slate-900 dark:text-slate-100">Electron + React + TypeScript</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Desktop Entry</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">electron/main.ts</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Preload Bridge</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">electron/preload.ts</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="h-4 w-4 text-[#FF5A36]" />
            Credential Boundary
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Model API keys are read exclusively on the server from environment variables listed in{' '}
            <code className="font-mono">.env.example</code>. Keys are never stored in browser storage or returned to client UI code.
          </p>
        </div>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Server Environment Provider Status
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3">Provider</th>
                <th className="px-5 py-3">Environment Variable</th>
                <th className="px-5 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {providers.map((p) => (
                <tr key={p.vendor}>
                  <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-slate-100">{p.vendor}</td>
                  <td className="px-5 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                    {p.envVars.join(' / ')}
                  </td>
                  <td className="px-5 py-2.5 text-right text-xs font-medium">
                    <span className={p.configured ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}>
                      {p.configured ? 'Configured in env' : 'Not set'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {benchmarks.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Committed Latency Benchmarks
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">Suite</th>
                  <th className="px-5 py-3">Host</th>
                  <th className="px-5 py-3 text-right">Scenarios</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {benchmarks.slice(0, 6).map((b) => (
                  <tr key={b.file}>
                    <td className="px-5 py-2.5 font-mono text-xs text-slate-900 dark:text-slate-100">{b.label}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-600 dark:text-slate-400">{b.machine}</td>
                    <td className="px-5 py-2.5 text-right font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      {Object.keys(b.scenarios).length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
