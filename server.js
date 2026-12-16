import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { parseAll, matchInstant } from './lib/commands.js';
import { evaluateCommand } from './lib/safety.js';
import {
  DEFAULT_KEY_ENVS,
  MODES,
  TaskStore,
  attachProtocolWebSocket,
  loadBenchmarksSummary,
  loadTestedModels,
  runBrainText,
} from './lib/session.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

const app = express();
const store = new TaskStore();

app.use(express.json({ limit: '2mb' }));

// Core Brain REST API routes (migrated from Python FastMCP / CLI / Session)
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    name: 'freefall',
    version: '0.2.0',
    runtime: 'nodejs',
    protocol_version: 1,
    modes: MODES,
    ws_endpoint: '/v1/session',
  });
});

app.post('/api/instant', (req, res) => {
  const { text, platform = 'macos', width = 1440, height = 900, pointer = null } = req.body || {};
  if (typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'text is required' });
  }
  const intent = matchInstant(text, { platform, width, height, pointer });
  return res.json({ matched: Boolean(intent), intent });
});

app.post('/api/parse', (req, res) => {
  const { text, width = 1440, height = 900, elements = null } = req.body || {};
  if (typeof text !== 'string') {
    return res.status(400).json({ error: 'text must be a string' });
  }
  const result = parseAll(text, { width, height, elements });
  return res.json(result);
});

app.post('/api/safety/check', (req, res) => {
  const { lines, text, mode = 'background', confirmations = true, platform = 'macos', width = 1440, height = 900, elements = null } = req.body || {};
  const input = typeof lines === 'string' ? lines : typeof text === 'string' ? text : '';
  if (!input.trim()) {
    return res.status(400).json({ error: 'lines or text is required' });
  }
  const { items } = parseAll(input, { width, height, elements });
  const results = items.map((item) => ({
    line: item.raw || item.verb,
    command: item,
    verdict: evaluateCommand(item, { mode, confirmations, platform }),
  }));
  return res.json({ mode, confirmations, platform, results });
});

app.get('/api/tasks', (_req, res) => {
  res.json({ tasks: store.list() });
});

app.post('/api/tasks', (req, res) => {
  const { text, mode = 'dry-run', confirmations = true, platform = 'macos' } = req.body || {};
  if (typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'text is required' });
  }
  if (!MODES.includes(mode)) {
    return res.status(400).json({ error: `mode must be one of ${MODES.join(', ')}` });
  }
  const plan = runBrainText(text, { mode, confirmations, platform });
  const task = store.create(text, { mode, source: 'http', plan: plan.steps });
  return res.status(201).json({ task, plan });
});

app.post('/api/tasks/:id/finish', (req, res) => {
  const task = store.finish(req.params.id, req.body?.summary || 'done');
  if (!task) return res.status(404).json({ error: 'Task not found' });
  return res.json({ task });
});

app.post('/api/tasks/:id/dismiss', (req, res) => {
  const task = store.dismiss(req.params.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });
  return res.json({ task });
});

app.get('/api/models', async (_req, res) => {
  const tested = await loadTestedModels();
  const providers = Object.entries(DEFAULT_KEY_ENVS).map(([vendor, envVars]) => ({
    vendor,
    configured: envVars.some((k) => Boolean(process.env[k])),
    env_vars: envVars,
  }));
  res.json({ providers, tested });
});

app.get('/api/benchmarks', async (_req, res) => {
  const benchmarks = await loadBenchmarksSummary();
  res.json({ benchmarks });
});

app.get('/api/doctor', (_req, res) => {
  const keys = Object.entries(DEFAULT_KEY_ENVS).map(([vendor, envVars]) => ({
    vendor,
    present: envVars.some((name) => Boolean(process.env[name])),
  }));
  res.json({
    runtime: 'nodejs',
    node_version: process.version,
    keys,
    desktop_permissions: {
      screen_recording: 'unavailable (container runtime)',
      accessibility: 'unavailable (container runtime)',
      microphone: 'unavailable (container runtime)',
    },
  });
});

// Native desktop / OS-dependent endpoints stubbed with 501 per migration policy
app.use(['/api/capture', '/api/audio', '/api/ax', '/api/mcp'], (_req, res) => {
  res.status(501).json({ error: 'Not yet migrated: requires native desktop host' });
});

// Serve the existing Freefall static website from docs/ without modifying its styling
app.use(express.static(path.join(__dirname, 'docs'), { extensions: ['html'] }));

// Fallback to docs/index.html for unknown HTML navigation routes, 404 for unknown API routes
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Not found' });
  }
  return res.sendFile(path.join(__dirname, 'docs', '404.html'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/v1/session' });
attachProtocolWebSocket(wss, store);

server.listen(PORT, HOST, () => {
  console.log(`Freefall server listening on http://${HOST}:${PORT} (WebSocket at /v1/session)`);
});
