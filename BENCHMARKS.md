# DeskPilot Benchmarks

DeskPilot measures end-to-end decision latency from voice/text input through the command parser (`lib/commands.ts`), safety gate (`lib/safety.ts`), and encrypted local persistence (`lib/storage.ts`).

- **Instant grammar & safety gate**: Typically `< 2 ms` locally on Node.js 22 (`GET /api/benchmarks` reads committed scenario JSON suites in `benchmarks/`).
- **Encrypted persistence**: AES-256-GCM envelope writes complete asynchronously with serialized write queuing (`lib/storage.ts`).
- **Benchmark suites**: Historical baseline JSON datasets live in [`benchmarks/`](./benchmarks/) and are surfaced inside the **Models** view.
