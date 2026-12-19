import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/gravelworks-mcp.mjs', import.meta.url));
const P1 = 'p-1';
const PAGE = 'pg-1';

const conditions = [
  { id: 'c-1', project_id: P1, name: 'Muros', kind: 'area', color: '#1F77B4', notes: null, quantities: [{ type: 'areaNoBackouts', uom: 'SF' }] },
  { id: 'c-2', project_id: P1, name: 'Cierre', kind: 'linear', color: '#FF0000', notes: 'a mano', quantities: [{ type: 'lineLength', uom: 'LF' }] },
];

/** A fake GravelWorks backend: canned reads, and a log of every request it gets. */
function startFakeBackend() {
  const seen = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
      seen.push({ method: req.method, url: req.url, body });
      const json = (status, data) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      const { method, url } = req;
      if (method === 'GET' && url === '/api/projects') return json(200, [{ id: P1, name: 'Quinta Monroy', created_at: '2026-12-01T00:00:00Z' }]);
      if (method === 'GET' && url === `/api/projects/${P1}/pages`) {
        return json(200, [
          { id: PAGE, project_id: P1, page_number: 1, name: 'Planta 1', status: 'ready', scale: { value: 48, custom_value: null, source: 'preset' } },
          { id: 'pg-2', project_id: P1, page_number: 2, name: 'Corte', status: 'pending', scale: null },
        ]);
      }
      if (method === 'GET' && url === `/api/projects/${P1}/conditions`) return json(200, conditions);
      if (method === 'GET' && url === `/api/projects/${P1}/quantities`) {
        return json(200, [
          { condition_id: 'c-1', name: 'Muros', kind: 'area', qkey: 'areaNoBackouts.SF', total: 120.5, measured_pages: 1, unmeasured_pages: 1, warnings: ['falta escala en Corte'] },
          { condition_id: 'c-2', name: 'Cierre', kind: 'linear', qkey: 'lineLength.LF', total: 0, measured_pages: 0, unmeasured_pages: 2, warnings: [] },
        ]);
      }
      if (method === 'GET' && url === `/api/pages/${PAGE}/takeoff`) {
        return json(200, {
          page: { id: PAGE, project_id: P1, name: 'Planta 1', scale: { value: 48 } },
          shapes: [{ id: 's1', condition_id: 'c-1' }, { id: 's2', condition_id: 'c-1' }],
          measurements: [
            { condition_id: 'c-1', qkey: 'areaNoBackouts.SF', value: 80.25, reason: null, warnings: [] },
            { condition_id: 'c-2', qkey: 'lineLength.LF', value: null, reason: 'no_shapes', warnings: [] },
          ],
        });
      }
      if (method === 'GET' && url === `/api/projects/${P1}/export.csv`) {
        res.writeHead(200, { 'content-type': 'text/csv' });
        return res.end('condition,kind,page,quantity,uom,value,status\nMuros,area,Planta 1,areaNoBackouts,SF,80.25,measured\n');
      }
      if (method === 'POST' && url === `/api/projects/${P1}/conditions`) {
        return json(201, { id: 'c-new', project_id: P1, name: body.name, kind: body.kind, color: body.color ?? '#1F77B4', notes: body.notes ?? null });
      }
      if (url === '/api/projects/boom/pages') return json(404, { code: 'not_found', message: 'el proyecto no existe', details: {} });
      if (url === '/api/projects/bad-json/pages') {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end('<html>no soy la API</html>');
      }
      return json(404, { code: 'not_found', message: 'la ruta no existe', details: {} });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, seen, url: `http://127.0.0.1:${server.address().port}/api` }));
  });
}

/** Spawns the MCP server over stdio and talks to it one JSON line at a time. */
function startClient(env) {
  const child = spawn(process.execPath, [BIN], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  const unsolicited = [];
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d));
  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = JSON.parse(line);
    const resolve = waiting.get(message.id);
    if (resolve) {
      waiting.delete(message.id);
      resolve(message);
    } else unsolicited.push(message);
  });
  let nextId = 1;
  return {
    child,
    unsolicited,
    stderr: () => stderr,
    request(method, params) {
      const id = nextId++;
      return new Promise((resolve) => {
        waiting.set(id, resolve);
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    raw(line) {
      child.stdin.write(`${line}\n`);
    },
    notify(method, params) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    },
    async call(name, args) {
      return (await this.request('tools/call', { name, arguments: args })).result;
    },
    async close() {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.stdin.end();
      return exited;
    },
  };
}

const textOf = (result) => result.content[0].text;
const jsonOf = (result) => JSON.parse(textOf(result));

describe('gravelworks-mcp over stdio', () => {
  let backend;
  let client;

  before(async () => {
    backend = await startFakeBackend();
    client = startClient({ GW_API_URL: backend.url });
  });

  after(async () => {
    await client.close();
    await new Promise((resolve) => backend.server.close(resolve));
  });

  it('answers initialize with the requested version, the tools capability and its identity', async () => {
    const { result } = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'prueba', version: '1' },
    });
    assert.equal(result.protocolVersion, '2025-06-18');
    assert.ok(result.capabilities.tools);
    assert.equal(result.serverInfo.name, 'gravelworks');
    assert.match(result.instructions, /crear_partida modifica datos/);
    client.notify('notifications/initialized');
  });

  it('offers its latest version when the client asks for one it does not know', async () => {
    const { result } = await client.request('initialize', { protocolVersion: '1999-01-01', capabilities: {}, clientInfo: {} });
    assert.equal(result.protocolVersion, '2025-11-25');
  });

  it('answers ping, and nothing to a notification', async () => {
    assert.deepEqual((await client.request('ping')).result, {});
    assert.deepEqual(client.unsolicited, []);
  });

  it('lists the tools, in Spanish, with valid schemas; only crear_partida writes and says so', async () => {
    const { result } = await client.request('tools/list');
    const names = result.tools.map((t) => t.name);
    assert.deepEqual(names, ['listar_proyectos', 'listar_hojas', 'leer_partidas', 'leer_cubicacion_de_hoja', 'exportar_csv', 'crear_partida']);
    for (const tool of result.tools) {
      assert.equal(tool.inputSchema.type, 'object');
      assert.match(tool.description, /[áéíóúñ]|Solo lee|MODIFICA/);
      assert.equal(typeof tool.title, 'string');
    }
    const writers = result.tools.filter((t) => t.annotations.readOnlyHint === false).map((t) => t.name);
    assert.deepEqual(writers, ['crear_partida']);
    assert.match(result.tools.find((t) => t.name === 'crear_partida').description, /^MODIFICA DATOS/);
    for (const tool of result.tools.filter((t) => t.annotations.readOnlyHint)) assert.match(tool.description, /no modifica|no escribe/);
  });

  it('listar_proyectos', async () => {
    const result = await client.call('listar_proyectos', {});
    assert.notEqual(result.isError, true);
    assert.deepEqual(jsonOf(result), [{ id: P1, nombre: 'Quinta Monroy', creado: '2026-12-01T00:00:00Z' }]);
  });

  it('listar_hojas', async () => {
    const pages = jsonOf(await client.call('listar_hojas', { proyecto_id: P1 }));
    assert.deepEqual(pages.map((p) => [p.nombre, p.estado, p.con_escala]), [
      ['Planta 1', 'lista', true],
      ['Corte', 'pendiente', false],
    ]);
  });

  it('leer_partidas joins each partida with its quantities and keeps the warnings', async () => {
    const partidas = jsonOf(await client.call('leer_partidas', { proyecto_id: P1 }));
    assert.equal(partidas.length, 2);
    assert.equal(partidas[0].nombre, 'Muros');
    assert.equal(partidas[0].tipo, 'área');
    assert.deepEqual(partidas[0].cantidades, [
      { cantidad: 'área sin huecos', unidad: 'SF', clave: 'areaNoBackouts.SF', total: 120.5, hojas_medidas: 1, hojas_sin_medir: 1, avisos: ['falta escala en Corte'] },
    ]);
    assert.equal(partidas[1].cantidades[0].hojas_sin_medir, 2);
  });

  it('leer_cubicacion_de_hoja names each partida, counts shapes and explains what was not measured', async () => {
    const data = jsonOf(await client.call('leer_cubicacion_de_hoja', { hoja_id: PAGE }));
    assert.deepEqual(data.hoja, { id: PAGE, nombre: 'Planta 1', con_escala: true });
    const muros = data.partidas.find((p) => p.partida_id === 'c-1');
    assert.equal(muros.nombre, 'Muros');
    assert.equal(muros.formas, 2);
    assert.equal(muros.mediciones[0].valor, 80.25);
    const cierre = data.partidas.find((p) => p.partida_id === 'c-2');
    assert.equal(cierre.mediciones[0].valor, null);
    assert.equal(cierre.mediciones[0].motivo_sin_medir, 'no_shapes');
  });

  it('exportar_csv returns the CSV text as the backend sends it', async () => {
    const result = await client.call('exportar_csv', { proyecto_id: P1 });
    assert.match(textOf(result), /^condition,kind,page,quantity,uom,value,status\nMuros,area,Planta 1/);
  });

  it('crear_partida creates it with the «Desde Revit» note and the reference quantity', async () => {
    backend.seen.length = 0;
    const result = await client.call('crear_partida', {
      proyecto_id: P1,
      nombre: 'Muro hormigón 20 cm',
      tipo: 'area',
      origen: 'Revit',
      detalle_origen: 'Muro básico: Hormigón 200',
      cantidad_referencia: 45.3,
      unidad_referencia: 'm2',
      color: '#00AA00',
    });
    const data = jsonOf(result);
    assert.equal(data.creada, true);
    const post = backend.seen.find((r) => r.method === 'POST');
    assert.equal(post.url, `/api/projects/${P1}/conditions`);
    assert.deepEqual(post.body, {
      name: 'Muro hormigón 20 cm',
      kind: 'area',
      color: '#00AA00',
      notes: 'Desde Revit: Muro básico: Hormigón 200. Referencia del Revit: 45,3 m2 (no es una medición del plano).',
    });
  });

  it('crear_partida from AutoCAD writes «Desde AutoCAD: <capa>» and maps lineal and conteo', async () => {
    backend.seen.length = 0;
    await client.call('crear_partida', { proyecto_id: P1, nombre: 'Cierre perimetral', tipo: 'lineal', origen: 'AutoCAD', detalle_origen: 'A-MURO-CIERRE' });
    await client.call('crear_partida', { proyecto_id: P1, nombre: 'Puertas', tipo: 'conteo' });
    const posts = backend.seen.filter((r) => r.method === 'POST').map((r) => r.body);
    assert.deepEqual(posts[0], { name: 'Cierre perimetral', kind: 'linear', notes: 'Desde AutoCAD: A-MURO-CIERRE.' });
    assert.deepEqual(posts[1], { name: 'Puertas', kind: 'count' });
  });

  it('crear_partida does not duplicate a name that already exists', async () => {
    backend.seen.length = 0;
    const data = jsonOf(await client.call('crear_partida', { proyecto_id: P1, nombre: '  muros ', tipo: 'area' }));
    assert.equal(data.creada, false);
    assert.equal(data.partida.id, 'c-1');
    assert.equal(backend.seen.filter((r) => r.method === 'POST').length, 0);
  });

  it('read tools never write to the backend', async () => {
    backend.seen.length = 0;
    await client.call('listar_proyectos', {});
    await client.call('leer_partidas', { proyecto_id: P1 });
    await client.call('exportar_csv', { proyecto_id: P1 });
    assert.ok(backend.seen.length > 0);
    assert.ok(backend.seen.every((r) => r.method === 'GET'));
  });

  it('reports a backend error as a tool error with its message, not as a protocol error', async () => {
    const response = await client.request('tools/call', { name: 'listar_hojas', arguments: { proyecto_id: 'boom' } });
    assert.equal(response.error, undefined);
    assert.equal(response.result.isError, true);
    assert.match(textOf(response.result), /404.*el proyecto no existe/);
  });

  it('says so when the backend does not answer with JSON', async () => {
    const result = await client.call('listar_hojas', { proyecto_id: 'bad-json' });
    assert.equal(result.isError, true);
    assert.match(textOf(result), /no es JSON/);
  });

  it('rejects invalid arguments as tool errors, without calling the backend', async () => {
    backend.seen.length = 0;
    const cases = [
      ['leer_partidas', {}, /Falta el argumento «proyecto_id»/],
      ['leer_partidas', { proyecto_id: 7 }, /debe ser texto/],
      ['leer_partidas', { proyecto_id: '  ' }, /no puede ir vacío/],
      ['listar_proyectos', { basura: 1 }, /no existe en esta herramienta/],
      ['crear_partida', { proyecto_id: P1, nombre: 'X', tipo: 'volumen' }, /debe ser uno de: lineal, area, conteo/],
      ['crear_partida', { proyecto_id: P1, nombre: 'X', tipo: 'area', color: 'rojo' }, /formato esperado/],
      ['crear_partida', { proyecto_id: P1, nombre: 'X', tipo: 'area', origen: 'Revit' }, /detalle_origen/],
      ['crear_partida', { proyecto_id: P1, nombre: 'X', tipo: 'area', cantidad_referencia: 3 }, /origen/],
      ['crear_partida', { proyecto_id: P1, nombre: 'X', tipo: 'area', origen: 'Revit', detalle_origen: 'Muro', cantidad_referencia: -1 }, /no puede ser menor/],
      ['crear_partida', { proyecto_id: P1, nombre: 'X', tipo: 'area', origen: 'ArchiCAD', detalle_origen: 'Muro' }, /uno de: Revit, AutoCAD/],
    ];
    for (const [name, args, expected] of cases) {
      const result = await client.call(name, args);
      assert.equal(result.isError, true, `${name} ${JSON.stringify(args)}`);
      assert.match(textOf(result), expected);
    }
    assert.equal(backend.seen.length, 0);
  });

  it('answers protocol errors for an unknown tool, a missing name and an unknown method', async () => {
    assert.equal((await client.request('tools/call', { name: 'borrar_todo', arguments: {} })).error.code, -32602);
    assert.equal((await client.request('tools/call', {})).error.code, -32602);
    assert.equal((await client.request('resources/list')).error.code, -32601);
    assert.equal((await client.request('server/discover')).error.code, -32601);
  });

  it('answers parse and invalid-request errors and keeps serving', async () => {
    const waitFor = () =>
      new Promise((resolve) => {
        const timer = setInterval(() => {
          if (client.unsolicited.length) {
            clearInterval(timer);
            resolve(client.unsolicited.shift());
          }
        }, 5);
      });
    client.raw('{esto no es json');
    assert.equal((await waitFor()).error.code, -32700);
    client.raw(JSON.stringify({ jsonrpc: '1.0', id: 99, method: 'ping' }));
    assert.equal((await waitFor()).error.code, -32600);
    assert.deepEqual((await client.request('ping')).result, {});
  });

  it('keeps stdout for the protocol only', () => {
    assert.match(client.stderr(), /\[gravelworks-mcp\] listo; backend: http:\/\/127\.0\.0\.1:\d+\/api/);
  });
});

describe('gravelworks-mcp without a backend', () => {
  it('says the backend is unreachable, as a tool error', async () => {
    // A port that was just freed: nothing listens there.
    const probe = createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    const client = startClient({ GW_API_URL: `http://127.0.0.1:${port}/api/`, GW_TIMEOUT_MS: '2000' });
    try {
      const result = await client.call('listar_proyectos', {});
      assert.equal(result.isError, true);
      assert.match(textOf(result), /No se pudo conectar con el backend de GravelWorks en http:\/\/127\.0\.0\.1:\d+\/api\b/);
    } finally {
      await client.close();
    }
  });

  it('times out a backend that does not answer', async () => {
    const hang = createServer(() => {});
    await new Promise((resolve) => hang.listen(0, '127.0.0.1', resolve));
    const client = startClient({ GW_API_URL: `http://127.0.0.1:${hang.address().port}/api`, GW_TIMEOUT_MS: '300' });
    try {
      const result = await client.call('listar_proyectos', {});
      assert.equal(result.isError, true);
      assert.match(textOf(result), /no respondió/);
    } finally {
      await client.close();
      hang.closeAllConnections();
      await new Promise((resolve) => hang.close(resolve));
    }
  });

  it('refuses to start with an invalid GW_API_URL', async () => {
    const client = startClient({ GW_API_URL: 'ftp://nada' });
    const code = await new Promise((resolve) => client.child.once('exit', resolve));
    assert.equal(code, 1);
    assert.match(client.stderr(), /GW_API_URL debe empezar con http/);
  });
});
