// Local AES-256-GCM encrypted JSON storage for DeskPilot action history, macros, and settings.
// API keys remain strictly server-side in process.env and are never persisted in plaintext or sent to the UI.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ParsedItem } from './commands.js';
import type { SafetyVerdict } from './safety.js';

export type Mode = 'dry-run' | 'background' | 'drive' | 'guide';
export type Platform = 'windows' | 'macos' | 'linux';

export interface ExecutedStep {
  line: string;
  command: ParsedItem;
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

interface EncryptedStorePayload {
  nextHistoryId: number;
  history: ActionHistoryEntry[];
  macros: MacroEntry[];
  notes: AppNoteEntry[];
  settings: DeskPilotSettings;
}

interface EncryptedEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  data: string;
}

const DATA_DIR = process.env.DESKPILOT_DATA_DIR
  ? path.resolve(process.env.DESKPILOT_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'deskpilot-store.enc.json');
const LOCAL_KEY_PATH = path.resolve(DATA_DIR, '.vault.key');
if (!STORE_PATH.startsWith(DATA_DIR + path.sep) || !LOCAL_KEY_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid storage path boundary');
}

// Ephemeral in-memory fallback when DESKPILOT_STORAGE_KEY is not configured in env
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
let desktopVaultSecret: string | null = null;

async function ensureDesktopVaultSecret(): Promise<string> {
  if (process.env.DESKPILOT_STORAGE_KEY) return process.env.DESKPILOT_STORAGE_KEY;
  if (process.env.DESKPILOT_RUNTIME !== 'electron') return EPHEMERAL_SECRET;
  if (desktopVaultSecret) return desktopVaultSecret;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const existing = (await fs.readFile(LOCAL_KEY_PATH, 'utf8')).trim();
    if (existing.length >= 32) {
      desktopVaultSecret = existing;
      return existing;
    }
  } catch {
    // First desktop launch: generate machine-local vault key
  }
  const generated = crypto.randomBytes(32).toString('hex');
  await fs.writeFile(LOCAL_KEY_PATH, generated, { encoding: 'utf8', mode: 0o600 });
  desktopVaultSecret = generated;
  return generated;
}

function deriveKey(secretOverride?: string): Buffer {
  const secret = secretOverride || process.env.DESKPILOT_STORAGE_KEY || desktopVaultSecret || EPHEMERAL_SECRET;
  return crypto.scryptSync(secret, 'deskpilot-local-encrypted-json-v1', 32);
}

function defaultMacros(): MacroEntry[] {
  const now = Date.now();
  return [
    {
      id: 'macro_win_terminal',
      name: 'Open Windows Terminal & Check Runtime',
      triggerPhrase: 'check node version in terminal',
      targetApp: 'WindowsTerminal.exe',
      mode: 'background',
      lines: [
        'open "Windows Terminal"',
        'wait 400',
        'type "node -v"',
        'press return',
        'done "Checked Node.js version in Windows Terminal"',
      ],
      runCount: 4,
      createdAt: now - 86_400_000 * 2,
      updatedAt: now - 3_600_000 * 6,
    },
    {
      id: 'macro_browser_find',
      name: 'Browser Find & Scroll Page',
      triggerPhrase: 'find release notes on page',
      targetApp: 'msedge.exe',
      mode: 'background',
      lines: [
        'press control+f',
        'type "Release Notes"',
        'scroll 960 540 0 360',
        'done "Highlighted release notes in Microsoft Edge"',
      ],
      runCount: 7,
      createdAt: now - 86_400_000 * 5,
      updatedAt: now - 3_600_000 * 2,
    },
    {
      id: 'macro_snap_left',
      name: 'Snap Active Window Left',
      triggerPhrase: 'snap window left',
      targetApp: 'explorer.exe',
      mode: 'drive',
      lines: ['press cmd+left', 'done "Snapped active window to left half"'],
      runCount: 12,
      createdAt: now - 86_400_000 * 7,
      updatedAt: now - 1_800_000,
    },
  ];
}

function defaultHistory(): ActionHistoryEntry[] {
  const now = Date.now();
  return [
    {
      id: 1,
      text: 'scroll down 3 notches',
      mode: 'background',
      platform: 'windows',
      source: 'http',
      matched: 'instant',
      status: 'done',
      steps: [
        {
          line: 'scroll 960 540 0 360',
          command: { kind: 'command', verb: 'scroll', args: { x: 960, y: 540, dx: 0, dy: 360 }, raw: 'scroll 960 540 0 360', index: 0 },
          verdict: { action: 'allow', reason: 'passed safety gate', risk: 0.1, backend: 'local', decision_ms: 0.34 },
        },
      ],
      summary: 'Scrolled active Windows viewport by 360 px',
      createdAt: now - 900_000,
      updatedAt: now - 899_000,
    },
    {
      id: 2,
      text: 'press alt+f4',
      mode: 'drive',
      platform: 'windows',
      source: 'http',
      matched: 'instant',
      status: 'dismissed',
      steps: [
        {
          line: 'press option+f4',
          command: { kind: 'command', verb: 'press', args: { keys: ['option', 'f4'] }, raw: 'press alt+f4', index: 0 },
          verdict: { action: 'confirm', reason: 'quits app or closes window/tab', risk: 0.9, backend: 'local', decision_ms: 0.28 },
        },
      ],
      summary: 'Cancelled at confirmation prompt',
      createdAt: now - 420_000,
      updatedAt: now - 415_000,
    },
  ];
}

function defaultNotes(): AppNoteEntry[] {
  const now = Date.now();
  return [
    {
      id: 'note_directory',
      appName: 'Directory',
      note: 'Search people box is top-center; Search button confirms filter.',
      updatedAt: now - 3_600_000,
    },
    {
      id: 'note_terminal',
      appName: 'WindowsTerminal.exe',
      note: 'PowerShell profile active. Verify node -v before running build scripts.',
      updatedAt: now - 7_200_000,
    },
  ];
}

function initialPayload(): EncryptedStorePayload {
  return {
    nextHistoryId: 3,
    history: defaultHistory(),
    macros: defaultMacros(),
    notes: defaultNotes(),
    settings: {
      defaultMode: 'background',
      defaultPlatform: 'windows',
      confirmations: true,
      mcpEnabled: true,
      activeProvider: 'fake:demo',
    },
  };
}

export class EncryptedLocalStore {
  private payload: EncryptedStorePayload = initialPayload();
  private loaded = false;
  private writeQueue: Promise<void> = Promise.resolve();

  async init(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    const secret = await ensureDesktopVaultSecret();
    try {
      const raw = await fs.readFile(STORE_PATH, 'utf8');
      const env = JSON.parse(raw) as EncryptedEnvelope;
      if (env.v === 1 && env.alg === 'aes-256-gcm') {
        const key = deriveKey(secret);
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
        const decrypted = Buffer.concat([decipher.update(Buffer.from(env.data, 'base64')), decipher.final()]);
        const parsed = JSON.parse(decrypted.toString('utf8')) as EncryptedStorePayload;
        if (parsed && Array.isArray(parsed.history) && Array.isArray(parsed.macros) && parsed.settings) {
          if (!Array.isArray(parsed.notes)) parsed.notes = defaultNotes();
          this.payload = parsed;
          return;
        }
      }
    } catch {
      // First run or rotated ephemeral key: initialize and encrypt fresh store
    }
    await this.persist();
  }

  private async persist(): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const secret = await ensureDesktopVaultSecret();
      const key = deriveKey(secret);
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const plaintext = Buffer.from(JSON.stringify(this.payload), 'utf8');
      const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const envelope: EncryptedEnvelope = {
        v: 1,
        alg: 'aes-256-gcm',
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        data: encrypted.toString('base64'),
      };
      await fs.writeFile(STORE_PATH, JSON.stringify(envelope, null, 2), 'utf8');
    });
    await this.writeQueue;
  }

  getStorageInfo() {
    return {
      backend: 'local-encrypted-json',
      cipher: 'aes-256-gcm',
      keySource: process.env.DESKPILOT_STORAGE_KEY
        ? 'DESKPILOT_STORAGE_KEY (env)'
        : process.env.DESKPILOT_RUNTIME === 'electron'
          ? 'desktop-local-vault-key'
          : 'ephemeral-session-key',
      file: process.env.DESKPILOT_DATA_DIR ? path.join(DATA_DIR, 'deskpilot-store.enc.json') : 'data/deskpilot-store.enc.json',
    };
  }

  listHistory(): ActionHistoryEntry[] {
    return [...this.payload.history].sort((a, b) => b.id - a.id);
  }

  getHistory(id: number): ActionHistoryEntry | null {
    return this.payload.history.find((h) => h.id === id) ?? null;
  }

  async addHistory(
    entry: Omit<ActionHistoryEntry, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<ActionHistoryEntry> {
    await this.init();
    const now = Date.now();
    const created: ActionHistoryEntry = {
      ...entry,
      id: this.payload.nextHistoryId++,
      createdAt: now,
      updatedAt: now,
    };
    this.payload.history.unshift(created);
    if (this.payload.history.length > 200) {
      this.payload.history = this.payload.history.slice(0, 200);
    }
    await this.persist();
    return created;
  }

  async updateHistory(
    id: number,
    patch: Partial<Pick<ActionHistoryEntry, 'status' | 'summary'>>,
  ): Promise<ActionHistoryEntry | null> {
    await this.init();
    const item = this.getHistory(id);
    if (!item) return null;
    if (patch.status) item.status = patch.status;
    if (patch.summary !== undefined) item.summary = patch.summary;
    item.updatedAt = Date.now();
    await this.persist();
    return item;
  }

  async clearHistory(): Promise<void> {
    await this.init();
    this.payload.history = [];
    await this.persist();
  }

  listMacros(): MacroEntry[] {
    return [...this.payload.macros].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getMacro(id: string): MacroEntry | null {
    return this.payload.macros.find((m) => m.id === id) ?? null;
  }

  async createMacro(input: {
    name: string;
    triggerPhrase: string;
    targetApp: string;
    mode: Mode;
    lines: string[];
  }): Promise<MacroEntry> {
    await this.init();
    const now = Date.now();
    const macro: MacroEntry = {
      id: `macro_${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim(),
      triggerPhrase: input.triggerPhrase.trim(),
      targetApp: input.targetApp.trim() || 'explorer.exe',
      mode: input.mode,
      lines: input.lines.map((l) => l.trim()).filter(Boolean),
      runCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.payload.macros.unshift(macro);
    await this.persist();
    return macro;
  }

  async incrementMacroRun(id: string): Promise<MacroEntry | null> {
    await this.init();
    const macro = this.getMacro(id);
    if (!macro) return null;
    macro.runCount += 1;
    macro.updatedAt = Date.now();
    await this.persist();
    return macro;
  }

  async deleteMacro(id: string): Promise<boolean> {
    await this.init();
    const before = this.payload.macros.length;
    this.payload.macros = this.payload.macros.filter((m) => m.id !== id);
    if (this.payload.macros.length === before) return false;
    await this.persist();
    return true;
  }

  getSettings(): DeskPilotSettings {
    return { ...this.payload.settings };
  }

  async updateSettings(patch: Partial<DeskPilotSettings>): Promise<DeskPilotSettings> {
    await this.init();
    this.payload.settings = { ...this.payload.settings, ...patch };
    await this.persist();
    return this.getSettings();
  }

  listNotes(): AppNoteEntry[] {
    return [...(this.payload.notes || [])].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async addNote(appName: string, note: string): Promise<AppNoteEntry> {
    await this.init();
    const created: AppNoteEntry = {
      id: `note_${crypto.randomUUID().slice(0, 8)}`,
      appName: appName.trim(),
      note: note.trim(),
      updatedAt: Date.now(),
    };
    this.payload.notes = [created, ...(this.payload.notes || [])];
    await this.persist();
    return created;
  }

  async deleteNote(id: string): Promise<boolean> {
    await this.init();
    const before = (this.payload.notes || []).length;
    this.payload.notes = (this.payload.notes || []).filter((n) => n.id !== id);
    if (this.payload.notes.length === before) return false;
    await this.persist();
    return true;
  }
}
