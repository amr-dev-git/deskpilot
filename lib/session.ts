// DeskPilot session planner, WebSocket /v1/session handler, benchmark loader, and provider status.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { WebSocketServer } from 'ws';
import { matchInstant, parseAll } from './commands.js';
import { evaluateCommand } from './safety.js';
import type { EncryptedLocalStore, ExecutedStep, Mode, Platform } from './storage.js';

export const MODES: Mode[] = ['dry-run', 'background', 'drive', 'guide'];

export const DEFAULT_KEY_ENVS: Record<string, string[]> = {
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

export async function loadTestedModels() {
  try {
    const raw = await fs.readFile(path.resolve(process.cwd(), 'lib', 'tested_models.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return { about: 'Tested models catalog', updated: '2026-12-15', models: { openrouter: [], vercel: [] } };
  }
}

export async function loadBenchmarksSummary() {
  const dir = path.resolve(process.cwd(), 'benchmarks');
  try {
    const entries = await fs.readdir(dir);
    const jsonFiles = entries.filter((f) => f.endsWith('.json')).sort();
    const out = [];
    for (const file of jsonFiles) {
      try {
        const content = JSON.parse(await fs.readFile(path.join(dir, file), 'utf8'));
        const scenarios: Record<string, { runs: number; ok: number; median_done_ms: number | null }> = {};
        for (const [name, runs] of Object.entries(content.results || {})) {
          if (!Array.isArray(runs) || !runs.length) continue;
          const okCount = runs.filter((r: { ok?: boolean }) => r.ok).length;
          const doneTimes = runs
            .map((r: { done_ms?: number }) => r.done_ms)
            .filter((v): v is number => typeof v === 'number')
            .sort((a, b) => a - b);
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
        // skip unreadable benchmark file
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function runDeskPilotText(
  text: string,
  opts: { mode?: Mode; confirmations?: boolean; platform?: Platform; width?: number; height?: number } = {},
): { matched: 'instant' | 'demo'; intent: string; steps: ExecutedStep[] } {
  const { mode = 'background', confirmations = true, platform = 'windows', width = 1920, height = 1080 } = opts;
  const instant = matchInstant(text, { platform, width, height });
  if (instant) {
    const { items } = parseAll(instant.lines.join('\n'), { width, height });
    const steps: ExecutedStep[] = items.map((item) => ({
      line: item.raw,
      command: item,
      verdict: evaluateCommand(item, { mode, confirmations, platform }),
    }));
    return { matched: 'instant', intent: instant.kind, steps };
  }

  const demoLines = [
    `say ${JSON.stringify(`DeskPilot planned Windows action for: ${text}`)}`,
    `click ${Math.floor(width / 2)} ${Math.floor(height / 2)} left`,
    `done ${JSON.stringify(`Completed (${mode}) for "${text}"`)}`,
  ];
  const { items } = parseAll(demoLines.join('\n'), { width, height });
  const steps: ExecutedStep[] = items.map((item) => ({
    line: item.raw,
    command: item,
    verdict: evaluateCommand(item, { mode, confirmations, platform }),
  }));
  return { matched: 'demo', intent: 'plan', steps };
}

export function attachProtocolWebSocket(wss: WebSocketServer, store: EncryptedLocalStore) {
  wss.on('connection', (ws) => {
    const sessionId = `s_${crypto.randomUUID().replace(/-/g, '')}`;
    const defaults = store.getSettings();
    let currentMode: Mode = defaults.defaultMode;
    let confirmations = defaults.confirmations;
    let platform: Platform = defaults.defaultPlatform;
    const pendingConfirm = new Map<string, { historyId: number; steps: ExecutedStep[] }>();

    const send = (type: string, data: Record<string, unknown>, id = crypto.randomUUID()) => {
      if (ws.readyState !== 1) return;
      ws.send(JSON.stringify({ type, id, session: sessionId, ts: Date.now() / 1000, data }));
    };

    ws.on('message', async (raw, isBinary) => {
      if (isBinary) return;
      let msg: { type?: string; data?: Record<string, unknown> };
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        send('error', { code: 'bad_json', message: 'Invalid JSON envelope' });
        return;
      }
      const type = msg.type || '';
      const data = msg.data || {};

      switch (type) {
        case 'session.create': {
          const reqMode = String(data.mode || '');
          currentMode = MODES.includes(reqMode as Mode) ? (reqMode as Mode) : defaults.defaultMode;
          confirmations = data.confirmations !== false;
          platform = (['windows', 'macos', 'linux'].includes(String(data.platform)) ? data.platform : 'windows') as Platform;
          send('session.created', {
            session: sessionId,
            app: 'DeskPilot',
            protocol_version: 1,
            mode: currentMode,
            modes: MODES,
            platform,
            capabilities: ['ax.query', 'draw', 'macros', 'mcp'],
            provider: defaults.activeProvider,
            decider: 'local',
          });
          break;
        }
        case 'input.text.append': {
          const text = String(data.text || '').trim();
          if (!text) break;
          const result = runDeskPilotText(text, { mode: currentMode, confirmations, platform });
          const needsConfirm = result.steps.find((s) => s.verdict.action === 'confirm');
          const denied = result.steps.find((s) => s.verdict.action === 'deny');
          const entry = await store.addHistory({
            text,
            mode: currentMode,
            platform,
            source: 'ws',
            matched: result.matched,
            status: denied ? 'denied' : needsConfirm ? 'awaiting_confirm' : 'done',
            steps: result.steps,
            summary: denied
              ? denied.verdict.reason
              : needsConfirm
                ? `Awaiting confirmation: ${needsConfirm.verdict.reason}`
                : 'Completed via WebSocket session',
          });
          send('task.updated', { task: entry });

          if (denied) {
            send('error', { code: 'safety_denied', message: denied.verdict.reason });
          } else if (needsConfirm) {
            const confirmId = `c_${crypto.randomUUID().slice(0, 8)}`;
            pendingConfirm.set(confirmId, { historyId: entry.id, steps: result.steps });
            send('confirm.request', {
              confirm_id: confirmId,
              history_id: entry.id,
              line: needsConfirm.line,
              reason: needsConfirm.verdict.reason,
              timeout_s: 30,
            });
          } else {
            send('computer.commands', {
              cmd_id: `cmd_${entry.id}`,
              mode: currentMode,
              lines: result.steps.map((s) => s.line),
            });
          }
          break;
        }
        case 'confirm.reply': {
          const confirmId = String(data.confirm_id || '');
          const pending = pendingConfirm.get(confirmId);
          if (!pending) break;
          pendingConfirm.delete(confirmId);
          if (data.allow) {
            send('computer.commands', {
              cmd_id: `cmd_${pending.historyId}`,
              mode: currentMode,
              lines: pending.steps.map((s) => s.line),
            });
            const updated = await store.updateHistory(pending.historyId, { status: 'done', summary: 'Confirmed by user' });
            if (updated) send('task.updated', { task: updated });
          } else {
            const updated = await store.updateHistory(pending.historyId, { status: 'dismissed', summary: 'Cancelled by user' });
            if (updated) send('task.updated', { task: updated });
          }
          break;
        }
        default: {
          send('error', { code: 'not_implemented', message: `Envelope ${type} requires Windows desktop host` });
        }
      }
    });
  });
}
