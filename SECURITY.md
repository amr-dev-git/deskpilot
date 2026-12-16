# Security Policy

DeskPilot plans and executes desktop automation commands. All safety enforcement is implemented in code (`lib/safety.ts`), never left solely to prompts.

## Core Safeguards

- **Server-side API keys**: Model provider keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, etc.) are read exclusively on the server via `process.env`. Browser UI forms never request or store raw API keys.
- **Encrypted local vault**: Action history, macros, per-app notes, and settings are encrypted with **AES-256-GCM** (`lib/storage.ts`) before writing to `data/deskpilot-store.enc.json`. Configure `DESKPILOT_STORAGE_KEY` in `.env` for persistent encryption across restarts.
- **Code-enforced command blocking**: Encoded PowerShell (`-enc`), destructive CMD/PowerShell verbs (`Remove-Item`, `Clear-Disk`, `Format-Volume`, `reg delete`, `taskkill`, `shutdown`), and Unix destructive chains (`rm -rf`, `curl | sh`) are denied automatically.
- **Explicit confirmations & kill switch**: Closing windows (`Alt+F4`), Windows Run (`Win+R`), permanent deletes (`Shift+Delete`), and send/pay/delete actions pause for explicit user confirmation. Pressing `Esc` twice stops active sessions.
- **Optional MCP bearer auth**: Set `DESKPILOT_MCP_TOKEN` to require constant-time Bearer token authentication on `POST /api/mcp`.

## Reporting Vulnerabilities

Please open a private GitHub security advisory on this repository rather than filing a public issue.
