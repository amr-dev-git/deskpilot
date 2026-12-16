# DeskPilot

**Open-source voice and vision AI co-pilot for Windows desktop control.**

![DeskPilot Windows Co-Pilot](./assets/deskpilot-hero.jpg)

DeskPilot turns voice transcripts and natural-language requests into structured Windows UI actions, animates target focus with an on-screen coral teardrop Buddy, guards every command with code-enforced safety checks, persists macros, history, and per-app notes inside an AES-256-GCM encrypted local JSON store, and exposes an optional JSON-RPC 2.0 MCP server.

---

## Core Architecture

- **Desktop & Web UI**: React + TypeScript + Tailwind CSS (`src/`), packaged with an Electron desktop shell (`electron/main.ts`, `electron/preload.ts`).
- **Backend & Real-Time Session**: Node.js 22+ + Express + WebSocket (`/v1/session`) in `server.ts`.
- **Encrypted Local Store**: AES-256-GCM encrypted JSON vault (`lib/storage.ts` -> `data/deskpilot-store.enc.json`) for action history, Windows macros, app notes, and settings.
- **Safety Gate**: Code-enforced command evaluator (`lib/safety.ts`) denying dangerous PowerShell/CMD/Unix commands and requiring explicit confirmation for destructive Windows shortcuts (`Alt+F4`, `Win+R`, `Shift+Delete`) and irreversible actions.
- **Optional MCP Server**: JSON-RPC 2.0 dispatcher (`lib/mcp.ts` -> `POST /api/mcp`) exposing `deskpilot_run_task`, `deskpilot_act`, `deskpilot_macros`, `deskpilot_history`, `deskpilot_set_mode`, and `deskpilot_safety_check`.

---

## Operating Modes

![DeskPilot Operating Modes](./assets/deskpilot-modes.jpg)

1. **Dry-run** — Plans commands and draws target previews without sending input.
2. **Background** — Works inside target Windows UI Automation elements while your mouse cursor stays put.
3. **Drive** — Sends desktop mouse and keyboard input; pressing `Esc` twice stops everything immediately.
4. **Guide** — Highlights target elements visually without clicking.

---

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://127.0.0.1:3000/` for the DeskPilot Co-Pilot console and `http://127.0.0.1:3000/docs/` for local documentation.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Express + WebSocket + Vite React dev server on port `3000` |
| `npm run build` | Build production frontend bundle (`dist/`) |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm start` | Start production server (`tsx server.ts`) |

---

## License

MIT License — see [`LICENSE`](./LICENSE).
