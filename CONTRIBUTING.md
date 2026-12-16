# Contributing to DeskPilot

Thanks for contributing to DeskPilot.

## Local Development

```bash
npm install
npm run lint
npm run build
npm run dev
```

## Project Layout

- `src/` — React + TypeScript + Tailwind CSS v4 frontend UI
- `electron/` — Electron main process (`main.ts`) and preload IPC bridge (`preload.ts`)
- `lib/` — Command grammar (`commands.ts`), safety gate (`safety.ts`), encrypted storage (`storage.ts`), MCP server (`mcp.ts`), and WebSocket session planner (`session.ts`)
- `server.ts` — Express + WebSocket + Vite development/production server
- `docs/` — DeskPilot documentation served at `/docs/`
- `assets/` — DeskPilot visual brand assets (`deskpilot-logo.svg`, `deskpilot-hero.jpg`, `deskpilot-modes.jpg`, `deskpilot-og.jpg`)

## Rules

1. Keep `npm run lint` (`tsc --noEmit`) and `npm run build` passing cleanly.
2. Never commit `.env`, `data/*.enc.json`, or raw credentials.
3. Keep safety checks in `lib/safety.ts` enforced in code and covered by input validation.
4. All contributions are licensed under the MIT License (`LICENSE`).
