# the-numbers-worker

Cloudflare Worker API for **THE NUMBERS** (the Yew/WASM math practice app).

This worker generates or serves per-day question sets used by the frontend app:
- Endpoint: `GET /api/day-questions?grade=<1..5>&day=<1..12>`
- Response: JSON payload consumed by the app for daily practice questions
- Fallback behavior: If the worker is unavailable, the app uses built-in local questions

## Local Development

Prereqs:
- Node.js + npm
- Wrangler (installed via devDependencies)

Install deps:
```bash
npm install
```

Run locally:
```bash
npm run dev
```

Wrangler will start a local worker (commonly at `http://127.0.0.1:8787`).

## Deploy

```bash
npm run deploy
```

## Notes

- Secrets and local vars should NOT be committed:
  - `.dev.vars`
  - `.env` / `.env.*` (if you use them)
- Build artifacts and local Wrangler state are ignored via `.gitignore`.

## Related Repo

Frontend app:
- `the-numbers` (Yew/WASM): https://github.com/ekim5sg/the-numbers
