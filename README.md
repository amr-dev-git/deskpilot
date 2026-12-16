# DeskPilot

**Open-source voice and vision AI co-pilot for Windows desktop control.**

## Stack & Conventions

- **Package / Repo Name**: `deskpilot`
- **Architecture**: Electron + React + TypeScript (`electron/main.ts`, `electron/preload.ts`, `src/`)
- **Local-First Storage**: AES-256-GCM encrypted local JSON vault (`lib/storage.ts` -> `data/deskpilot-store.enc.json`) for action history, Windows macros, and settings
- **Server-Side Provider Keys**: Configured via environment variables in `.env.example` (never exposed to browser storage or client UI)
- **Safety Gate**: Windows-aware command verification (`Alt+F4`, `Win+R`, `Win+L`, `Shift+Del`, PowerShell/shell blocklist) enforced in code (`lib/safety.ts`)
- **Optional MCP Server**: JSON-RPC 2.0 endpoint at `POST /api/mcp` (`lib/mcp.ts`) with optional bearer token (`DESKPILOT_MCP_TOKEN`)

## Development

```bash
npm install
npm run dev
```

The server listens on `http://0.0.0.0:3000` with Vite middleware, REST endpoints (`/api/*`), WebSocket protocol (`/v1/session`), and MCP (`/api/mcp`).

## License

MIT — see [LICENSE](LICENSE).
