export type Mode = 'dry-run' | 'background' | 'drive' | 'guide';
export type Platform = 'windows' | 'macos' | 'linux';
export type NavTab = 'console' | 'macros' | 'history' | 'safety-mcp' | 'providers';

export interface SafetyVerdict {
  action: 'allow' | 'confirm' | 'deny';
  reason: string;
  risk: number;
  backend: string;
  fast?: boolean;
  decision_ms: number;
}

export interface ExecutedStep {
  line: string;
  command: {
    kind: string;
    verb?: string;
    args?: Record<string, unknown>;
    raw: string;
    reason?: string;
  };
  verdict: SafetyVerdict;
}

export interface ActionHistoryEntry {
  id: number;
  text: string;
  mode: Mode;
  platform: Platform;
  source: 'http' | 'ws' | 'macro' | 'mcp';
  matched: 'instant' | 'demo' | 'macro';
  status: 'running' | 'awaiting_confirm' | 'done' | 'dismissed' | 'denied';
  steps: ExecutedStep[];
  summary: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MacroEntry {
  id: string;
  name: string;
  triggerPhrase: string;
  targetApp: string;
  mode: Mode;
  lines: string[];
  runCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface AppNoteEntry {
  id: string;
  appName: string;
  note: string;
  updatedAt: number;
}

export interface DeskPilotSettings {
  defaultMode: Mode;
  defaultPlatform: Platform;
  confirmations: boolean;
  mcpEnabled: boolean;
  activeProvider: string;
}

export interface StorageInfo {
  backend: string;
  cipher: string;
  keySource: string;
  file: string;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ProviderStatus {
  vendor: string;
  configured: boolean;
  envVars: string[];
}

export interface BenchmarkSummary {
  file: string;
  label: string;
  machine: string;
  scenarios: Record<string, { runs: number; ok: number; median_done_ms: number | null }>;
}
