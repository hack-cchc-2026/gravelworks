// JSON-RPC 2.0 over stdio, following the Model Context Protocol (initialize, tools/list, tools/call).
// One JSON message per line; stdout carries only protocol messages, logs go to stderr.

import { createInterface } from 'node:readline';
import { ApiFailure } from './api.mjs';
import { describeTool, tools as defaultTools, toolsByName as defaultToolsByName, validateArgs } from './tools.mjs';

export const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'gravelworks', title: 'GravelWorks', version: '0.1.0' };
export const INSTRUCTIONS =
  'Cubicación de GravelWorks. Para leer proyectos, hojas, partidas y cantidades usa las herramientas de lectura. ' +
  'crear_partida modifica datos: úsala solo si la persona lo pidió. Cada cantidad trae su unidad: léela antes de compararla con lo que informan Revit o AutoCAD.';

const ERR = { parse: -32700, request: -32600, method: -32601, params: -32602, internal: -32603 };

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data === undefined ? {} : { data }) } });
const toolError = (message) => ({ content: [{ type: 'text', text: message }], isError: true });

/** Builds the message handler. `handle` returns the response for a request, or null for a notification. */
export function createServer({ api, tools = defaultTools, log = () => {} } = {}) {
  const byName = tools === defaultTools ? defaultToolsByName : new Map(tools.map((t) => [t.name, t]));

  async function callTool(params) {
    if (!params || typeof params.name !== 'string') return { error: [ERR.params, 'tools/call necesita «name».'] };
    const tool = byName.get(params.name);
    if (!tool) return { error: [ERR.params, `Herramienta desconocida: ${params.name}`] };
    const problem = validateArgs(tool.inputSchema, params.arguments) ?? tool.validate?.(params.arguments ?? {});
    if (problem) return { result: toolError(`Argumentos inválidos: ${problem}`) };
    try {
      return { result: await tool.handler(params.arguments ?? {}, api) };
    } catch (error) {
      if (error instanceof ApiFailure) return { result: toolError(error.message) };
      log(`error inesperado en ${params.name}: ${error?.stack ?? error}`);
      return { result: toolError(`Falló ${params.name}: ${error?.message ?? error}`) };
    }
  }

  async function handle(message) {
    if (message === null || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      return fail(message && typeof message === 'object' && 'id' in message ? message.id : null, ERR.request, 'Solicitud JSON-RPC inválida.');
    }
    const isNotification = !('id' in message);
    const { id, method, params } = message;
    let response;
    switch (method) {
      case 'initialize': {
        const asked = params?.protocolVersion;
        const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
        response = ok(id, { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
        break;
      }
      case 'ping':
        response = ok(id, {});
        break;
      case 'tools/list':
        response = ok(id, { tools: tools.map(describeTool) });
        break;
      case 'tools/call': {
        const outcome = await callTool(params);
        response = outcome.error ? fail(id, ...outcome.error) : ok(id, outcome.result);
        break;
      }
      default:
        // Includes server/discover on purpose: this server speaks the initialize-based revisions,
        // and a client falls back to initialize on this error.
        response = fail(id, ERR.method, `Método no soportado: ${method}`);
    }
    return isNotification ? null : response;
  }

  return { handle };
}

/** Reads newline-delimited JSON from `input` and writes responses to `output` until `input` ends. */
export function runStdio({ api, input = process.stdin, output = process.stdout, errput = process.stderr, tools } = {}) {
  const log = (line) => errput.write(`[gravelworks-mcp] ${line}\n`);
  const server = createServer({ api, tools, log });
  const send = (message) => output.write(`${JSON.stringify(message)}\n`);
  const pending = new Set();
  const lines = createInterface({ input, crlfDelay: Infinity });

  lines.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      send(fail(null, ERR.parse, 'JSON inválido.'));
      return;
    }
    const work = server.handle(message).then(
      (response) => {
        if (response) send(response);
      },
      (error) => {
        log(`error interno: ${error?.stack ?? error}`);
        if (message && typeof message === 'object' && 'id' in message) send(fail(message.id, ERR.internal, 'Error interno del servidor.'));
      },
    );
    pending.add(work);
    work.finally(() => pending.delete(work));
  });

  return new Promise((resolve) => {
    lines.on('close', () => Promise.allSettled([...pending]).then(resolve));
  });
}
