import React from 'react';
import { HardDrive, Shield, Cpu } from 'lucide-react';
import type { BenchmarkSummary, ProviderStatus, StorageInfo } from '../types';

interface ProvidersViewProps {
  providers: ProviderStatus[];
  storage: StorageInfo;
  benchmarks: BenchmarkSummary[];
}

export const ProvidersView: React.FC<ProvidersViewProps> = ({
  providers,
  storage,
  benchmarks,
}) => {
  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Providers, Storage & Stack
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Server-side environment status, encrypted local storage details, and Windows Electron packaging conventions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <HardDrive className="h-4 w-4 text-blue-600" />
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
            <Cpu className="h-4 w-4 text-blue-600" />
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
            <Shield className="h-4 w-4 text-blue-600" />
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
