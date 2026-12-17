import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { parseAll, matchInstant } from './lib/commands.js';
import { evaluateCommand } from './lib/safety.js';
import { handleMcpRpc, MCP_TOOLS, verifyMcpAuth } from './lib/mcp.js';
import {
  DEFAULT_KEY_ENVS,
  MODES,
  attachProtocolWebSocket,
  loadBenchmarksSummary,
  loadTestedModels,
  runDeskPilotText,
} from './lib/session.js';
import { EncryptedLocalStore, type Mode, type Platform } from './lib/storage.js';
import {
  captureWindowsUiaSnapshot,
  executeWindowsSteps,
  getNativeWindowsStatus,
  triggerEmergencyStop,
} from './lib/windows-driver.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PORT = Number(process.env.PORT || 3000);
const DEFAULT_HOST = '0.0.0.0';

export async function startServer(opts: { port?: number; host?: string } = {}) {
  const port = opts.port ?? DEFAULT_PORT;
  const host = opts.host ?? DEFAULT_HOST;
  const app = express();
  const store = new EncryptedLocalStore();
  await store.init();

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      name: 'deskpilot',
      appName: 'DeskPilot',
      version: '0.2.0',
      tagline: 'Open-source voice and vision AI co-pilot for Windows desktop control.',
      runtime: 'nodejs',
      stack: 'Electron + React + TypeScript',
      storage: store.getStorageInfo(),
      windowsNative: getNativeWindowsStatus(),
      modes: MODES,
      ws_endpoint: '/v1/session',
      mcp_endpoint: '/api/mcp',
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json({
      history: store.listHistory(),
      macros: store.listMacros(),
      notes: store.listNotes(),
      settings: store.getSettings(),
      storage: store.getStorageInfo(),
      windowsNative: getNativeWindowsStatus(),
      mcpTools: MCP_TOOLS,
    });
  });

  app.patch('/api/settings', async (req, res) => {
    const body = req.body || {};
    const patch: Record<string, unknown> = {};
    if (body.defaultMode && MODES.includes(body.defaultMode)) patch.defaultMode = body.defaultMode;
    if (body.defaultPlatform && ['windows', 'macos', 'linux'].includes(body.defaultPlatform)) {
      patch.defaultPlatform = body.defaultPlatform;
    }
    if (typeof body.confirmations === 'boolean') patch.confirmations = body.confirmations;
    if (typeof body.mcpEnabled === 'boolean') patch.mcpEnabled = body.mcpEnabled;
    if (typeof body.activeProvider === 'string' && body.activeProvider.trim()) {
      patch.activeProvider = body.activeProvider.trim().slice(0, 120);
    }
    const updated = await store.updateSettings(patch);
    res.json({ settings: updated });
  });

  app.post('/api/instant', (req, res) => {
    const { text, platform = 'windows', width = 1920, height = 1080, pointer = null } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    const intent = matchInstant(text, { platform, width, height, pointer });
    return res.json({ matched: Boolean(intent), intent });
  });

  app.post('/api/parse', (req, res) => {
    const { text, width = 1920, height = 1080, elements = null } = req.body || {};
    if (typeof text !== 'string') {
      return res.status(400).json({ error: 'text must be a string' });
    }
    return res.json(parseAll(text, { width, height, elements }));
  });

  const PLATFORMS: Platform[] = ['windows', 'macos', 'linux'];

  app.post('/api/safety/check', (req, res) => {
    const settings = store.getSettings();
    const {
      lines,
      text,
      mode = settings.defaultMode,
      confirmations = settings.confirmations,
      platform = settings.defaultPlatform,
      width = 1920,
      height = 1080,
      elements = null,
    } = req.body || {};
    const input = typeof lines === 'string' ? lines : typeof text === 'string' ? text : '';
    if (!input.trim()) {
      return res.status(400).json({ error: 'lines or text is required' });
    }
    const safeMode: Mode = MODES.includes(mode as Mode) ? (mode as Mode) : settings.defaultMode;
    const safePlatform: Platform = PLATFORMS.includes(platform as Platform)
      ? (platform as Platform)
      : settings.defaultPlatform;
    const { items } = parseAll(input, { width: Number(width) || 1920, height: Number(height) || 1080, elements });
    const results = items.map((item) => ({
      line: item.raw,
      command: item,
      verdict: evaluateCommand(item, { mode: safeMode, confirmations: Boolean(confirmations), platform: safePlatform }),
    }));
    return res.json({ mode: safeMode, confirmations: Boolean(confirmations), platform: safePlatform, results });
  });

  // Action history + task execution persisted in local encrypted JSON store
  app.get('/api/history', (_req, res) => {
    res.json({ history: store.listHistory() });
  });

  app.post('/api/tasks', async (req, res) => {
    const settings = store.getSettings();
    const {
      text,
      mode = settings.defaultMode,
      confirmations = settings.confirmations,
      platform = settings.defaultPlatform,
    } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    if (!MODES.includes(mode as Mode)) {
      return res.status(400).json({ error: `mode must be one of ${MODES.join(', ')}` });
    }
    if (!PLATFORMS.includes(platform as Platform)) {
      return res.status(400).json({ error: `platform must be one of ${PLATFORMS.join(', ')}` });
    }
    const plan = runDeskPilotText(text.trim(), {
      mode: mode as Mode,
      confirmations: Boolean(confirmations),
      platform: platform as Platform,
    });
    const denied = plan.steps.find((s) => s.verdict.action === 'deny');
    const confirmStep = plan.steps.find((s) => s.verdict.action === 'confirm');
    const nativeResult =
      !denied && !confirmStep
        ? await executeWindowsSteps(plan.steps, { mode: mode as Mode, confirmations: Boolean(confirmations) })
        : null;
    const entry = await store.addHistory({
      text: text.trim(),
      mode: mode as Mode,
      platform: platform as Platform,
      source: 'http',
      matched: plan.matched,
      status: denied ? 'denied' : confirmStep ? 'awaiting_confirm' : 'done',
      steps: plan.steps,
      summary: denied
        ? `Blocked: ${denied.verdict.reason}`
        : confirmStep
          ? `Awaiting confirmation: ${confirmStep.verdict.reason}`
          : nativeResult?.nativeAvailable && nativeResult.executedCount > 0
            ? `Executed ${nativeResult.executedCount} Windows step${nativeResult.executedCount === 1 ? '' : 's'} (${mode})`
            : `Executed ${plan.steps.length} step${plan.steps.length === 1 ? '' : 's'} (${mode})`,
    });
    return res.status(201).json({ entry, plan, nativeExecution: nativeResult });
  });

  app.post('/api/history/:id/confirm', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid history entry id' });
    }
    const existing = store.getHistory(id);
    if (!existing) return res.status(404).json({ error: 'History entry not found' });
    const allow = Boolean(req.body?.allow);
    let nativeResult = null;
    if (allow) {
      nativeResult = await executeWindowsSteps(existing.steps, {
        mode: existing.mode,
        confirmations: true,
        confirmApproved: true,
      });
    }
    const updated = await store.updateHistory(id, {
      status: allow ? 'done' : 'dismissed',
      summary: allow
        ? nativeResult?.nativeAvailable && nativeResult.executedCount > 0
          ? `Confirmed and executed ${nativeResult.executedCount} Windows step(s)`
          : 'Confirmed and executed by user'
        : 'Cancelled at confirmation prompt',
    });
    return res.json({ entry: updated, nativeExecution: nativeResult });
  });

  app.delete('/api/history', async (_req, res) => {
    await store.clearHistory();
    res.json({ ok: true });
  });

  // Macros CRUD + Execution
  app.get('/api/macros', (_req, res) => {
    res.json({ macros: store.listMacros() });
  });

  app.post('/api/macros', async (req, res) => {
    const { name, triggerPhrase, targetApp = 'explorer.exe', mode = 'background', lines } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Macro name is required' });
    }
    const lineList = Array.isArray(lines)
      ? lines.map(String).filter((l) => l.trim())
      : typeof lines === 'string'
        ? lines.split('\n').map((l) => l.trim()).filter(Boolean)
        : [];
    if (!lineList.length) {
      return res.status(400).json({ error: 'At least one command line is required' });
    }
    const macro = await store.createMacro({
      name,
      triggerPhrase: typeof triggerPhrase === 'string' && triggerPhrase.trim() ? triggerPhrase : name,
      targetApp: typeof targetApp === 'string' ? targetApp : 'explorer.exe',
      mode: MODES.includes(mode as Mode) ? (mode as Mode) : 'background',
      lines: lineList,
    });
    return res.status(201).json({ macro });
  });

  app.post('/api/macros/:id/run', async (req, res) => {
    const macro = await store.incrementMacroRun(req.params.id);
    if (!macro) return res.status(404).json({ error: 'Macro not found' });
    const settings = store.getSettings();
    const { items } = parseAll(macro.lines.join('\n'), { width: 1920, height: 1080 });
    const steps = items.map((item) => ({
      line: item.raw,
      command: item,
      verdict: evaluateCommand(item, {
        mode: macro.mode,
        confirmations: settings.confirmations,
        platform: settings.defaultPlatform,
      }),
    }));
    const denied = steps.find((s) => s.verdict.action === 'deny');
    const confirmStep = steps.find((s) => s.verdict.action === 'confirm');
    const nativeResult =
      !denied && !confirmStep
        ? await executeWindowsSteps(steps, { mode: macro.mode, confirmations: settings.confirmations })
        : null;
    const entry = await store.addHistory({
      text: `Macro: ${macro.name}`,
      mode: macro.mode,
      platform: settings.defaultPlatform,
      source: 'macro',
      matched: 'macro',
      status: denied ? 'denied' : confirmStep ? 'awaiting_confirm' : 'done',
      steps,
      summary: denied
        ? `Blocked: ${denied.verdict.reason}`
        : confirmStep
          ? `Awaiting confirmation: ${confirmStep.verdict.reason}`
          : nativeResult?.nativeAvailable && nativeResult.executedCount > 0
            ? `Ran macro "${macro.name}" on Windows (${nativeResult.executedCount} steps)`
            : `Ran macro "${macro.name}" (${steps.length} steps)`,
    });
    return res.json({ macro, entry, nativeExecution: nativeResult });
  });

  app.delete('/api/macros/:id', async (req, res) => {
    const ok = await store.deleteMacro(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Macro not found' });
    return res.json({ ok: true });
  });

  // Server-side provider env status (never exposes raw API keys)
  app.get('/api/models', async (_req, res) => {
    const tested = await loadTestedModels();
    const providers = Object.entries(DEFAULT_KEY_ENVS).map(([vendor, envVars]) => ({
      vendor,
      configured: envVars.some((k) => Boolean(process.env[k])),
      envVars,
    }));
    res.json({ providers, tested });
  });

  app.get('/api/benchmarks', async (_req, res) => {
    const benchmarks = await loadBenchmarksSummary();
    res.json({ benchmarks });
  });

  // Optional MCP Server JSON-RPC 2.0 endpoint
  app.post('/api/mcp', async (req, res) => {
    if (!verifyMcpAuth(req.headers.authorization)) {
      return res.status(401).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Unauthorized bearer token' } });
    }
    const { status, payload } = await handleMcpRpc(req.body || {}, store);
    return res.status(status).json(payload);
  });

  // App Notes CRUD persisted in encrypted local vault
  app.get('/api/notes', (_req, res) => {
    res.json({ notes: store.listNotes() });
  });

  app.post('/api/notes', async (req, res) => {
    const { appName, note } = req.body || {};
    if (typeof appName !== 'string' || !appName.trim() || typeof note !== 'string' || !note.trim()) {
      return res.status(400).json({ error: 'appName and note are required' });
    }
    const created = await store.addNote(appName, note);
    return res.status(201).json({ note: created });
  });

  app.delete('/api/notes/:id', async (req, res) => {
    const ok = await store.deleteNote(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Note not found' });
    return res.json({ ok: true });
  });

  app.post('/api/kill', async (_req, res) => {
    const result = await triggerEmergencyStop();
    return res.json({ ok: true, ...result });
  });

  // Live Windows UIA Element Tree / Capture / Audio status
  app.get('/api/ax', async (_req, res) => {
    const live = await captureWindowsUiaSnapshot();
    if (live) {
      return res.json(live);
    }
    return res.json({
      backend: 'windows-uia-preview',
      focusedWindow: 'Directory',
      elements: [
        { id: 'el_search_input', role: 'Edit', title: 'Search people', x: 340, y: 120, w: 320, h: 34 },
        { id: 'el_search_btn', role: 'Button', title: 'Search', x: 684, y: 120, w: 72, h: 34 },
        { id: 'el_terminal_prompt', role: 'Document', title: 'WindowsTerminal.exe', x: 420, y: 210, w: 580, h: 240 },
        { id: 'el_edge_find', role: 'Edit', title: 'Find on page', x: 640, y: 92, w: 200, h: 30 },
      ],
    });
  });

  app.get('/api/capture/status', (_req, res) => {
    res.json({
      available: true,
      mode: 'browser-display-media-and-stage',
      changedFramesOnly: true,
      resolution: { width: 1920, height: 1080 },
    });
  });

  app.get('/api/audio/status', (_req, res) => {
    res.json({
      stt: 'web-speech-api',
      tts: 'web-speech-synthesis',
      hotkey: 'Ctrl+Space',
      killSwitch: 'Esc+Esc',
    });
  });

  // Resolve application root reliably in dev (server.ts), dist-electron/server.js, and packaged app.asar
  const appRoot = process.env.DESKPILOT_APP_ROOT
    ? path.resolve(process.env.DESKPILOT_APP_ROOT)
    : process.env.DESKPILOT_EMBEDDED === '1'
      ? path.resolve(__dirname, '..')
      : __dirname;

  // Static docs available under /docs
  const docsDir = path.join(appRoot, 'docs');
  app.use('/docs', express.static(docsDir, { extensions: ['html'] }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/v1/session' });
  attachProtocolWebSocket(wss, store);

  if (process.env.NODE_ENV !== 'production' && process.env.DESKPILOT_EMBEDDED !== '1') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(appRoot, 'dist');
    app.use(express.static(distDir));
    app.use(async (_req, res) => {
      try {
        const html = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
        res.type('html').send(html);
      } catch (err) {
        res
          .status(500)
          .send(`DeskPilot UI bundle not found at ${distDir}: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
  }

  const boundPort = await new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      console.log(`DeskPilot server listening on http://${host}:${actualPort} (WebSocket /v1/session, MCP /api/mcp)`);
      resolve(actualPort);
    });
  });

  return { app, server, store, port: boundPort };
}

if (process.env.DESKPILOT_EMBEDDED !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start DeskPilot server:', err);
    process.exit(1);
  });
}
