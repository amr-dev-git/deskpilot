import React, { useState } from 'react';
import { X, Check, ShieldCheck, Keyboard, Cpu, Eye } from 'lucide-react';
import type { DeskPilotSettings, ProviderStatus, StorageInfo } from '../types';
import { DeskPilotBuddy } from './DeskPilotBuddy';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
  settings: DeskPilotSettings;
  providers: ProviderStatus[];
  storage: StorageInfo;
  onUpdateSettings: (patch: Partial<DeskPilotSettings>) => Promise<void>;
}

const FLOATING_PROVIDERS = [
  { label: 'Local', pos: 'top-3 left-1/2 -translate-x-1/2' },
  { label: 'OpenRouter', pos: 'top-10 left-8 sm:left-14' },
  { label: 'Anthropic', pos: 'top-10 right-8 sm:right-14' },
  { label: 'OpenAI', pos: 'bottom-6 left-12 sm:left-24' },
  { label: 'Gemini', pos: 'bottom-6 right-12 sm:right-24' },
];

const MODEL_CHOICES = [
  { id: 'fake:demo', label: 'Demo (scripted)', note: 'A scripted model for a first look: no key, no network' },
  { id: 'gemini:gemini-3-flash-preview', label: 'Google Gemini', note: 'Reads GEMINI_API_KEY from server environment' },
  { id: 'openai:gpt-5', label: 'OpenAI', note: 'Reads OPENAI_API_KEY from server environment' },
  { id: 'anthropic:claude-sonnet-4-5', label: 'Anthropic', note: 'Reads ANTHROPIC_API_KEY from server environment' },
  { id: 'openrouter:auto', label: 'OpenRouter', note: 'Reads OPENROUTER_API_KEY from server environment' },
  { id: 'ollama:qwen2.5-vl', label: 'Local (Ollama / LM Studio)', note: 'Runs fully offline on your Windows machine' },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  onClose,
  settings,
  providers,
  storage,
  onUpdateSettings,
}) => {
  const [step, setStep] = useState(1);
  const [selectedModel, setSelectedModel] = useState(settings.activeProvider || 'fake:demo');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const chosen = MODEL_CHOICES.find((m) => m.id === selectedModel) || MODEL_CHOICES[0];
  const vendorKey = selectedModel.split(':')[0];
  const providerStatus = providers.find((p) => p.vendor === vendorKey);

  async function handleFinish() {
    setSaving(true);
    try {
      await onUpdateSettings({ activeProvider: selectedModel });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="DeskPilot setup"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Sky-to-peach atmospheric header */}
        <div className="deskpilot-sky-stage relative h-44 flex items-center justify-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup"
            className="absolute right-3 top-3 rounded-full bg-white/75 p-1.5 text-slate-700 hover:bg-white dark:bg-slate-900/80 dark:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>

          {FLOATING_PROVIDERS.map((p) => (
            <span
              key={p.label}
              className={`absolute ${p.pos} rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-800 shadow-sm dark:bg-slate-900/90 dark:text-slate-100`}
            >
              {p.label}
            </span>
          ))}

          <div className="mt-8">
            <DeskPilotBuddy state={step === 2 ? 'listening' : step === 5 ? 'done' : 'idle'} size={52} />
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* 6-step coral indicator */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`Go to step ${n}`}
                  onClick={() => setStep(n)}
                  className={`h-1 w-6 rounded-full transition-colors ${
                    n === step
                      ? 'bg-[#FF5A36]'
                      : n < step
                        ? 'bg-[#FF5A36]/45'
                        : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                />
              ))}
            </div>
            <span className="ml-2 text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              Step {step} of 6
            </span>
          </div>

          {step === 1 && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Meet DeskPilot for Windows
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Talk to your PC and DeskPilot sees the screen, works inside Windows UI Automation targets without hijacking your cursor, and guards every risky action in code.
              </p>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Windows host permissions
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                When running inside the Electron Windows host, DeskPilot requests three scoped capabilities:
              </p>
              <div className="grid grid-cols-1 gap-2 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-800">
                  <span className="font-medium text-slate-900 dark:text-slate-100">UI Automation (UIA)</span>
                  <span className="text-slate-500 dark:text-slate-400">Clicks & reads target windows</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-800">
                  <span className="font-medium text-slate-900 dark:text-slate-100">Desktop Capture</span>
                  <span className="text-slate-500 dark:text-slate-400">Streams changed screen frames</span>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-800">
                  <span className="font-medium text-slate-900 dark:text-slate-100">Microphone Input</span>
                  <span className="text-slate-500 dark:text-slate-400">Hold Ctrl+Space to speak</span>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Shortcuts & emergency stop
              </h2>
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <Keyboard className="h-4 w-4 text-[#FF5A36] shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Ctrl + Space</span> — focus DeskPilot or start listening.
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  <ShieldCheck className="h-4 w-4 text-[#FF5A36] shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">Esc twice</span> — stops all actions immediately. Moving your mouse in Drive mode also pauses execution.
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Pick a model
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Any provider works. Server API keys stay strictly in your environment variables and are handed only to the DeskPilot backend.
              </p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  aria-label="Choose model provider"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {MODEL_CHOICES.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                  <span className="truncate">{selectedModel}</span>
                  {providerStatus ? (
                    <span className={providerStatus.configured ? 'text-emerald-600' : 'text-slate-400'}>
                      {providerStatus.configured ? 'env ready' : 'env unset'}
                    </span>
                  ) : null}
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">{chosen.note}</p>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Dry-run safety check
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Start in Dry-run to inspect every line (`click`, `type`, `press`) before DeskPilot touches a window. Risky actions like `Alt+F4`, `Win+R`, `Send`, or `Delete` always pause for your confirmation.
              </p>
              <div className="flex items-center gap-2 rounded-lg bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-orange-200">
                <Eye className="h-4 w-4 text-[#FF5A36] shrink-0" />
                <span>click 340 120 left · type "Jev" · press return</span>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Local vault & MCP ready
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Action history, Windows macros, and settings persist locally in{' '}
                <code className="font-mono text-xs">{storage.file}</code> encrypted with{' '}
                <span className="font-mono text-xs font-semibold">{storage.cipher.toUpperCase()}</span>. External agents can also drive DeskPilot via <code className="font-mono text-xs">/api/mcp</code>.
              </p>
              <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                <Cpu className="h-4 w-4" />
                <span>Ready for Windows desktop control</span>
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => (step > 1 ? setStep((s) => s - 1) : onClose())}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {step > 1 ? 'Back' : 'Skip'}
            </button>

            {step < 6 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="rounded-lg bg-[#FF5A36] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#E74A27]"
              >
                Continue
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinish()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5A36] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#E74A27] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Start using DeskPilot'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
