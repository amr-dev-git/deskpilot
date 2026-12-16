# DeskPilot Protocol

`deskpilot-protocol.v1.json` defines the WebSocket JSON envelope contract at `/v1/session`.
Each text frame is a JSON envelope `{type, id, session, ts, data}` handled by `lib/session.ts`.

## Core Events

- **Client to server**: `session.create`, `session.mode`, `input.text.append`, `confirm.reply`
- **Server to client**: `session.created`, `session.updated`, `task.updated`, `confirm.request`, `computer.commands`, `error`

## Rules

- `dry-run`, `background`, `drive`, and `guide` are supported in `session.create` and `session.mode`.
- `guide` refuses all input-posting verbs (`click`, `press`, `type`, `scroll`).
- Destructive shortcuts and risky actions emit `confirm.request` before completion and honor `Esc` twice stop signals.
