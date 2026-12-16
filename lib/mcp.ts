// DeskPilot optional MCP (Model Context Protocol) JSON-RPC 2.0 server dispatcher.
// Mirrors tools from freefall mcp: run_task, act, macros, history, set_mode, safety_check.

import crypto from 'node:crypto';
import { parseAll } from './commands.js';
import { evaluateCommand } from './safety.js';
import { MODES, runDeskPilotText } from './session.js';
import type { EncryptedLocalStore, Mode, Platform } from './storage.js';

export const MCP_TOOLS = [
  {
    name: 'deskpilot_run_task',
    description: 'Plan and evaluate a natural-language desktop command or Windows macro through the safety gate.',
    inputSchema: {
      type: 'object',
      required: ['text'],
      properties: {
        text: { type: 'string', description: 'Voice transcript or typed request' },
        mode: { type: 'string', enum: MODES },
        platform: { type: 'string', enum: ['windows', 'macos', 'linux'] },
      },
    },
  },
  {
    name: 'deskpilot_act',
    description: 'Parse and evaluate raw DeskPilot line commands (click, type, press, scroll, open) against the safety gate.',
    inputSchema: {
      type: 'object',
      required: ['lines'],
      properties: {
        lines: { type: 'string', description: 'Newline-delimited command lines' },
        mode: { type: 'string', enum: MODES },
        platform: { type: 'string', enum: ['windows', 'macos', 'linux'] },
      },
    },
  },
  {
    name: 'deskpilot_macros',
    description: 'List saved Windows desktop automation macros from the local encrypted JSON store.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'deskpilot_history',
    description: 'Return recent DeskPilot action history entries and their safety verdicts.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Max entries to return (default 20)' },
      },
    },
  },
  {
    name: 'deskpilot_set_mode',
    description: 'Switch DeskPilot default operating mode (dry-run, background, drive, guide).',
    inputSchema: {
      type: 'object',
      required: ['mode'],
      properties: {
        mode: { type: 'string', enum: MODES },
      },
    },
  },
  {
    name: 'deskpilot_safety_check',
    description: 'Evaluate command lines against DeskPilot Windows/Unix safety rules without logging an action.',
    inputSchema: {
      type: 'object',
      required: ['lines'],
      properties: {
        lines: { type: 'string' },
        mode: { type: 'string', enum: MODES },
        platform: { type: 'string', enum: ['windows', 'macos', 'linux'] },
      },
    },
  },
];

export function verifyMcpAuth(authHeader: string | undefined): boolean {
  const token = process.env.DESKPILOT_MCP_TOKEN;
  if (!token) return true; // Optional bearer auth when DESKPILOT_MCP_TOKEN is configured
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const provided = Buffer.from(authHeader.slice(7), 'utf8');
  const expected = Buffer.from(token, 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

export async function handleMcpRpc(
  body: Record<string, unknown>,
  store: EncryptedLocalStore,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const id = body.id ?? null;
  const method = String(body.method || '');
  const settings = store.getSettings();

  if (!settings.mcpEnabled) {
    return {
      status: 403,
      payload: { jsonrpc: '2.0', id, error: { code: -32001, message: 'MCP server is disabled in DeskPilot settings' } },
    };
  }

  if (method === 'initialize') {
    return {
      status: 200,
      payload: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          serverInfo: { name: 'deskpilot', version: '0.2.0' },
          capabilities: { tools: {} },
        },
      },
    };
  }

  if (method === 'notifications/initialized') {
    return { status: 200, payload: { jsonrpc: '2.0', id, result: {} } };
  }

  if (method === 'tools/list') {
    return { status: 200, payload: { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } } };
  }

  if (method === 'tools/call') {
    const params = (body.params as Record<string, unknown>) || {};
    const toolName = String(params.name || '');
    const args = (params.arguments as Record<string, unknown>) || {};

    try {
      if (toolName === 'deskpilot_macros') {
        const macros = store.listMacros();
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ macros }, null, 2) }] },
          },
        };
      }

      if (toolName === 'deskpilot_history') {
        const limit = Math.min(50, Math.max(1, Number(args.limit || 20)));
        const history = store.listHistory().slice(0, limit);
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ history }, null, 2) }] },
          },
        };
      }

      if (toolName === 'deskpilot_set_mode') {
        const mode = String(args.mode || '') as Mode;
        if (!MODES.includes(mode)) {
          throw new Error(`mode must be one of ${MODES.join(', ')}`);
        }
        const updated = await store.updateSettings({ defaultMode: mode });
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ settings: updated }, null, 2) }] },
          },
        };
      }

      const PLATFORMS: Platform[] = ['windows', 'macos', 'linux'];

      if (toolName === 'deskpilot_safety_check') {
        const lines = String(args.lines || '');
        const mode: Mode = MODES.includes(args.mode as Mode) ? (args.mode as Mode) : settings.defaultMode;
        const platform: Platform = PLATFORMS.includes(args.platform as Platform)
          ? (args.platform as Platform)
          : settings.defaultPlatform;
        const { items } = parseAll(lines, { width: 1920, height: 1080 });
        const results = items.map((item) => ({
          line: item.raw,
          verdict: evaluateCommand(item, { mode, confirmations: settings.confirmations, platform }),
        }));
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ results }, null, 2) }] },
          },
        };
      }

      if (toolName === 'deskpilot_act') {
        const lines = String(args.lines || '');
        const mode: Mode = MODES.includes(args.mode as Mode) ? (args.mode as Mode) : settings.defaultMode;
        const platform: Platform = PLATFORMS.includes(args.platform as Platform)
          ? (args.platform as Platform)
          : settings.defaultPlatform;
        const { items } = parseAll(lines, { width: 1920, height: 1080 });
        const steps = items.map((item) => ({
          line: item.raw,
          command: item,
          verdict: evaluateCommand(item, { mode, confirmations: settings.confirmations, platform }),
        }));
        const hasDeny = steps.some((s) => s.verdict.action === 'deny');
        const hasConfirm = steps.some((s) => s.verdict.action === 'confirm');
        const entry = await store.addHistory({
          text: lines.split('\n')[0] || 'mcp act',
          mode,
          platform,
          source: 'mcp',
          matched: 'instant',
          status: hasDeny ? 'denied' : hasConfirm ? 'awaiting_confirm' : 'done',
          steps,
          summary: hasDeny ? 'Blocked by safety gate' : hasConfirm ? 'Confirmation required' : 'Evaluated via MCP',
        });
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ entry }, null, 2) }] },
          },
        };
      }

      if (toolName === 'deskpilot_run_task') {
        const text = String(args.text || '').trim();
        if (!text) throw new Error('text is required');
        const mode: Mode = MODES.includes(args.mode as Mode) ? (args.mode as Mode) : settings.defaultMode;
        const platform: Platform = PLATFORMS.includes(args.platform as Platform)
          ? (args.platform as Platform)
          : settings.defaultPlatform;
        const plan = runDeskPilotText(text, { mode, confirmations: settings.confirmations, platform });
        const hasDeny = plan.steps.some((s) => s.verdict.action === 'deny');
        const hasConfirm = plan.steps.some((s) => s.verdict.action === 'confirm');
        const entry = await store.addHistory({
          text,
          mode,
          platform,
          source: 'mcp',
          matched: plan.matched,
          status: hasDeny ? 'denied' : hasConfirm ? 'awaiting_confirm' : 'done',
          steps: plan.steps,
          summary: hasDeny ? 'Blocked by safety gate' : hasConfirm ? 'Confirmation required' : 'Planned via MCP',
        });
        return {
          status: 200,
          payload: {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ entry }, null, 2) }] },
          },
        };
      }

      return {
        status: 404,
        payload: { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } },
      };
    } catch (err) {
      return {
        status: 400,
        payload: {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: err instanceof Error ? err.message : 'Invalid tool parameters' },
        },
      };
    }
  }

  return {
    status: 404,
    payload: { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown MCP method: ${method}` } },
  };
}
