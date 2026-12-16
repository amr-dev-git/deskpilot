## What and why

<!-- Short summary of the DeskPilot change and why it is needed. -->

## How it was tested

- [ ] `npm run lint` (`tsc --noEmit`) passes
- [ ] `npm run build` (`vite build`) passes
- [ ] Safety rules hold (`lib/safety.ts`): dangerous shell/PowerShell commands denied, destructive shortcuts confirm, `Esc` twice stops active runs
- [ ] No API keys or `.enc.json` data files committed
