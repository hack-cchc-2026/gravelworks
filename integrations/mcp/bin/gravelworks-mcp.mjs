#!/usr/bin/env node
// Entry point: `node bin/gravelworks-mcp.mjs`. Reads GW_API_URL (default http://127.0.0.1:8000/api)
// and GW_TIMEOUT_MS (default 15000).
import { createApi, DEFAULT_TIMEOUT_MS } from '../src/api.mjs';
import { runStdio } from '../src/server.mjs';

let api;
try {
  const timeoutMs = Number(process.env.GW_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  api = createApi({ baseUrl: process.env.GW_API_URL, timeoutMs });
} catch (error) {
  process.stderr.write(`[gravelworks-mcp] ${error.message}\n`);
  process.exit(1);
}

process.stderr.write(`[gravelworks-mcp] listo; backend: ${api.baseUrl}\n`);
await runStdio({ api });
