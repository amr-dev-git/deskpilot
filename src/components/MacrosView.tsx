import React, { useState } from 'react';
import { Play, Plus, Trash2, Search } from 'lucide-react';
import type { MacroEntry, Mode } from '../types';

interface MacrosViewProps {
  macros: MacroEntry[];
  onCreateMacro: (input: {
    name: string;
    triggerPhrase: string;
    targetApp: string;
    mode: Mode;
    lines: string[];
  }) => Promise<void>;
  onRunMacro: (id: string) => Promise<void>;
  onDeleteMacro: (id: string) => Promise<void>;
}

export const MacrosView: React.FC<MacrosViewProps> = ({
  macros,
  onCreateMacro,
  onRunMacro,
  onDeleteMacro,
}) => {
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [triggerPhrase, setTriggerPhrase] = useState('');
  const [targetApp, setTargetApp] = useState('explorer.exe');
  const [mode, setMode] = useState<Mode>('background');
  const [linesText, setLinesText] = useState('open "Notepad"\nwait 300\ntype "Hello from DeskPilot"');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [lastRunNotice, setLastRunNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = macros.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.name.toLowerCase().includes(q) ||
      m.triggerPhrase.toLowerCase().includes(q) ||
      m.targetApp.toLowerCase().includes(q)
    );
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const lines = linesText.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!name.trim() || !lines.length) {
      setFormError('Macro name and at least one command line are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onCreateMacro({ name, triggerPhrase: triggerPhrase || name, targetApp, mode, lines });
      setName('');
      setTriggerPhrase('');
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save macro');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Desktop Macros
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Reusable Windows automation scripts stored in your encrypted local JSON vault.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-md bg-[#FF5A36] px-4 py-2 text-sm font-medium text-white hover:bg-[#E74A27] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {showForm ? 'Close Form' : 'New Macro'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Create Windows Macro
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Macro Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Open Dev Workspace"
                className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Voice Trigger Phrase
              </label>
              <input
                type="text"
                value={triggerPhrase}
                onChange={(e) => setTriggerPhrase(e.target.value)}
                placeholder="open dev workspace"
                className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Target Executable
              </label>
              <input
                type="text"
                value={targetApp}
                onChange={(e) => setTargetApp(e.target.value)}
                placeholder="WindowsTerminal.exe"
                className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Execution Mode
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
                className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="background">Background</option>
                <option value="dry-run">Dry-run</option>
                <option value="drive">Drive</option>
                <option value="guide">Guide</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Command Lines (one per line)
            </label>
            <textarea
              rows={4}
              value={linesText}
              onChange={(e) => setLinesText(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-[#FF5A36] px-4 py-2 text-xs font-medium text-white hover:bg-[#E74A27] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Macro'}
            </button>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between gap-4">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter macros by name or .exe..."
            className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {filtered.length} {filtered.length === 1 ? 'macro' : 'macros'}
        </span>
      </div>

      {lastRunNotice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {lastRunNotice}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No matching macros</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create a new macro to store reusable Windows command sequences.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {filtered.map((macro) => (
            <div key={macro.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="space-y-1.5 min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {macro.name}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>Trigger: "{macro.triggerPhrase}"</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{macro.targetApp}</span>
                  <span aria-hidden="true">·</span>
                  <span>{macro.mode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{macro.runCount} runs</span>
                </div>
                <pre className="mt-2 overflow-x-auto rounded bg-slate-50 p-2.5 font-mono text-xs text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                  {macro.lines.join('\n')}
                </pre>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === macro.id}
                  onClick={async () => {
                    setBusyId(macro.id);
                    try {
                      await onRunMacro(macro.id);
                      setLastRunNotice(`Executed "${macro.name}" and logged steps to Action History.`);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  Run
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${macro.name}`}
                  onClick={() => onDeleteMacro(macro.id)}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
