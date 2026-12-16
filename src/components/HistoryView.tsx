import React, { useState } from 'react';
import { Search, Trash2, Check, X, RotateCcw } from 'lucide-react';
import type { ActionHistoryEntry, Mode, Platform } from '../types';

interface HistoryViewProps {
  history: ActionHistoryEntry[];
  onConfirmHistory: (id: number, allow: boolean) => Promise<void>;
  onClearHistory: () => Promise<void>;
  onRerun: (text: string, mode: Mode, platform: Platform) => Promise<void>;
}

const STATUS_LABELS: Record<ActionHistoryEntry['status'], { label: string; cls: string }> = {
  done: { label: 'Completed', cls: 'text-emerald-700 dark:text-emerald-400' },
  awaiting_confirm: { label: 'Needs confirmation', cls: 'text-amber-700 dark:text-amber-400' },
  denied: { label: 'Blocked', cls: 'text-red-700 dark:text-red-400' },
  dismissed: { label: 'Cancelled', cls: 'text-slate-500 dark:text-slate-400' },
  running: { label: 'Running', cls: 'text-blue-700 dark:text-blue-400' },
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onConfirmHistory,
  onClearHistory,
  onRerun,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filtered = history.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.text.toLowerCase().includes(q) ||
      (item.summary || '').toLowerCase().includes(q) ||
      item.steps.some((s) => s.line.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Action History
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Auditable record of desktop commands, safety verdicts, and confirmations from your local encrypted store.
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear History
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search commands or summaries..."
            className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 dark:bg-slate-800">
          {(['all', 'done', 'awaiting_confirm', 'denied', 'dismissed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {st === 'all' ? 'All' : STATUS_LABELS[st].label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white py-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No action history entries</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Run a command in Co-Pilot Console or trigger a macro to record history.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Request & Steps</th>
                <th className="px-4 py-3">Context</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((item) => {
                const st = STATUS_LABELS[item.status];
                return (
                  <tr key={item.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 align-top font-mono text-xs text-slate-500 tabular-nums">
                      #{item.id}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{item.text}</div>
                      {item.summary && (
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.summary}</div>
                      )}
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {item.steps.map((s, idx) => (
                          <span key={idx}>{s.line}</span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {item.mode} · {item.platform} · {item.source}
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <div className={`text-xs font-medium ${st.cls}`}>{st.label}</div>
                      {item.status === 'awaiting_confirm' && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onConfirmHistory(item.id, true)}
                            className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-1 text-xs font-medium text-white hover:bg-amber-700"
                          >
                            <Check className="h-3 w-3" />
                            Allow
                          </button>
                          <button
                            type="button"
                            onClick={() => onConfirmHistory(item.id, false)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            <X className="h-3 w-3" />
                            Deny
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      <div>
                        {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </div>
                      <button
                        type="button"
                        onClick={() => void onRerun(item.text, item.mode, item.platform)}
                        className="mt-1.5 inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 font-sans text-[11px] font-medium text-slate-700 hover:border-[#FF5A36]/60 hover:text-[#FF5A36] dark:border-slate-700 dark:text-slate-300"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Re-run
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
