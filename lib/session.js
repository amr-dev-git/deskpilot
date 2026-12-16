// In-memory Freefall brain session, task store, benchmark reader, and WebSocket protocol v1 handler.
// Ported from src/freefall/server/session.py and src/freefall/catalog.py.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchInstant, parseAll } from './commands.js';
import { evaluateCommand } from './safety.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export const MODES = ['dry-run', 'background', 'drive', 'guide'];

export const DEFAULT_KEY_ENVS = {
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  openrouter: ['OPENROUTER_API_KEY'],
  deepseek: ['DEEPSEEK_API_KEY'],
  vercel: ['AI_GATEWAY_API_KEY'],
  'openai-compatible': ['OPENAI_COMPATIBLE_API_KEY'],
  deepgram: ['DEEPGRAM_API_KEY'],
  typesafe: ['TYPESAFE_API_KEY'],
  dashscope: ['DASHSCOPE_API_KEY'],
};

export class TaskStore {
  constructor() {
    this.nextId = 1;
    this.tasks = new Map();
    this.notes = [];
    this.memory = '';
  }

  create(text, { mode = 'dry-run', source = 'api', plan = [] } = {}) {
    const id = this.nextId++;
    const task = {
      id,
      text: String(text || '').trim(),
      mode,
      source,
      status: 'running',
      active: true,
      steps: plan,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      summary: null,
    };
    this.tasks.set(id, task);
    return task;
  }

  list() {
    return [...this.tasks.values()].sort((a, b) => b.id - a.id);
  }

  get(id) {
    return this.tasks.get(Number(id)) ?? null;
  }

  finish(id, summary = 'done') {
    const task = this.get(id);
    if (!task) return null;
    task.status = 'done';
    task.active = false;
    task.summary = summary;
    task.updatedAt = Date.now();
    return task;
  }

  dismiss(id) {
    const task = this.get(id);
    if (!task) return null;
    task.status = 'dismissed';
    task.active = false;
    task.updatedAt = Date.now();
    return task;
  }
}

export async function loadTestedModels() {
  try {
    const raw = await fs.readFile(path.join(__dirname, 'tested_models.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return { about: 'Tested models catalog', updated: '2026-12-15', models: { openrouter: [], vercel: [] } };
  }
}

export async function loadBenchmarksSummary() {
  const dir = path.join(ROOT_DIR, 'benchmarks');
  try {
    const entries = await fs.readdir(dir);
    const jsonFiles = entries.filter((f) => f.endsWith('.json')).sort();
    const out = [];
    for (const file of jsonFiles) {
      try {
        const content = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8'));
        const scenarios = {};
        for (const [name, runs] of Object.entries(content.results || {})) {
          if (!Array.isArray(runs) || !runs.length) continue;
          const okCount = runs.filter((r) => r.ok).length;
          const doneTimes = runs.map((r) => r.done_ms).filter((v) => typeof v === 'number').sort((a, b) => a - b);
          const medianDoneMs = doneTimes.length ? doneTimes[Math.floor(doneTimes.length / 2)] : null;
          scenarios[name] = { runs: runs.length, ok: okCount, median_done_ms: medianDoneMs };
        }
        out.push({
          file,
          label: content.args?.label || file.replace(/\.json$/, ''),
          machine: content.machine || 'unknown',
          scenarios,
        });
      } catch {
        // skip unreadable file
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function runBrainText(text, { mode = 'dry-run', confirmations = true, platform = 'macos', width = 1440, height = 900 } = {}) {
  const instant = matchInstant(text, { platform, width, height });
  if (instant) {
    const { items } = parseAll(instant.lines.join('\n'), { width, height });
    const evaluated = items.map((item) => ({
      line: item.raw || item.verb,
      command: item,
      verdict: evaluateCommand(item, { mode, confirmations, platform }),
    }));
    return { matched: 'instant', intent: instant.kind, steps: evaluated };
  }

  // Scripted offline Demo fallback when no live LLM call is configured
  const demoLines = [
    `say ${JSON.stringify(`Planned steps for: ${text}`)}`,
    `click ${Math.floor(width / 2)} ${Math.floor(height / 2)} left`,
    `done ${JSON.stringify(`Dry-run complete for "${text}"`)}`,
  ];
  const { items } = parseAll(demoLines.join('\n'), { width, height });
  const evaluated = items.map((item) => ({
    line: item.raw || item.verb,
    command: item,
    verdict: evaluateCommand(item, { mode, confirmations, platform }),
  }));
  return { matched: 'demo', intent: 'plan', steps: evaluated };
}

export function attachProtocolWebSocket(wss, store) {
  wss.on('connection', (ws, req) => {
    const sessionId = `s_${crypto.randomUUID().replace(/-/g, '')}`;
    let currentMode = 'dry-run';
    let confirmations = true;
    let platform = 'macos';
    const pendingConfirm = new Map();

    const send = (type, data, id = crypto.randomUUID()) => {
      if (ws.readyState !== 1) return;
      ws.send(JSON.stringify({ type, id, session: sessionId, ts: Date.now() / 1000, data }));
    };

    ws.on('message', (raw, isBinary) => {
      if (isBinary) {
        // Binary media header (>BdI) from native clients — acknowledge passively in web runtime
        return;
      }
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        send('error', { code: 'bad_json', message: 'Invalid JSON envelope' });
        return;
      }
      const { type, data = {} } = msg;
      switch (type) {
        case 'session.create': {
          currentMode = MODES.includes(data.mode) ? data.mode : 'dry-run';
          confirmations = data.confirmations !== false;
          platform = data.platform || 'macos';
          send('session.created', {
            session: sessionId,
            protocol_version: 1,
            mode: currentMode,
            modes: MODES,
            capabilities: ['ax.query', 'draw'],
            provider: 'fake:demo',
            decider: 'local',
          });
          break;
        }
        case 'input.text.append': {
          const text = String(data.text || '').trim();
          if (!text) break;
          const result = runBrainText(text, { mode: currentMode, confirmations, platform });
          const task = store.create(text, { mode: currentMode, source: 'ws', plan: result.steps });
          send('task.updated', { task });

          const needsConfirm = result.steps.find((s) => s.verdict.action === 'confirm');
          if (needsConfirm) {
            const confirmId = `c_${crypto.randomUUID().slice(0, 8)}`;
            pendingConfirm.set(confirmId, { task, steps: result.steps });
            send('confirm.request', {
              confirm_id: confirmId,
              line: needsConfirm.line,
              reason: needsConfirm.verdict.reason,
              timeout_s: 30,
            });
          } else {
            const denied = result.steps.find((s) => s.verdict.action === 'deny');
            if (denied) {
              send('error', { code: 'safety_denied', message: denied.verdict.reason });
            } else {
              send('computer.commands', {
                cmd_id: `cmd_${task.id}`,
                mode: currentMode,
                lines: result.steps.map((s) => s.line),
              });
              store.finish(task.id, 'completed');
              send('task.updated', { task: store.get(task.id) });
            }
          }
          break;
        }
        case 'confirm.reply': {
          const entry = pendingConfirm.get(data.confirm_id);
          if (!entry) break;
          pendingConfirm.delete(data.confirm_id);
          if (data.allow) {
            send('computer.commands', {
              cmd_id: `cmd_${entry.task.id}`,
              mode: currentMode,
              lines: entry.steps.map((s) => s.line),
            });
            store.finish(entry.task.id, 'confirmed');
          } else {
            store.dismiss(entry.task.id);
          }
          send('task.updated', { task: store.get(entry.task.id) });
          break;
        }
        case 'task.finish': {
          const t = store.finish(data.id, data.summary || 'done');
          if (t) send('task.updated', { task: t });
          break;
        }
        case 'task.dismiss': {
          const t = store.dismiss(data.id);
          if (t) send('task.updated', { task: t });
          break;
        }
        case 'memory.set': {
          store.memory = String(data.text || '');
          break;
        }
        default: {
          send('error', { code: 'not_implemented', message: `Envelope ${type} requires native desktop host` });
        }
      }
    });
  });
}
