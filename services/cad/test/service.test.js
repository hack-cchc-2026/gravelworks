import assert from 'node:assert/strict';
import { once } from 'node:events';
import { afterEach, describe, it } from 'node:test';
import { ACTIVITY_ID, SCOPES, bucketKeyFor } from '../src/aps.js';
import { createCadServer } from '../src/server.js';

const CLIENT_ID = 'test-client-id-1234';
const CLIENT_SECRET = 'test-client-secret-SECRET-9876';
const TOKEN = 'test-access-token-TOKEN-5555';
const PDF = Buffer.from('%PDF-1.4\nfake pdf from the simulated APS\n%%EOF\n');
const DWG = Buffer.concat([Buffer.from('AC1032'), Buffer.alloc(64, 7)]);
const BUCKET = bucketKeyFor(CLIENT_ID);

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * A fake `fetch` that plays APS: token, bucket, signed S3 URLs, the WorkItem and the downloads.
 * `workItemStates` is the sequence of statuses the polls return (the last one repeats).
 */
function fakeAps({ tokenStatus = 200, workItemStates = ['pending', 'inprogress', 'success'], bucketStatus = 200 } = {}) {
  const calls = [];
  const s3 = new Map();
  let uploads = 0;
  let polls = 0;
  let workItemBody = null;

  const fetchFn = async (input, init = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    calls.push({ url, method, headers: init.headers ?? {}, body: init.body });

    if (url.endsWith('/authentication/v2/token')) {
      if (tokenStatus !== 200) return jsonResponse(tokenStatus, { developerMessage: 'The client_id specified does not have access' });
      return jsonResponse(200, { access_token: TOKEN, token_type: 'Bearer', expires_in: 3599 });
    }
    if (url.endsWith('/oss/v2/buckets') && method === 'POST') return jsonResponse(bucketStatus, {});

    const upload = /\/objects\/([^/]+)\/signeds3upload(\?.*)?$/.exec(url);
    if (upload && method === 'GET') {
      uploads += 1;
      const key = decodeURIComponent(upload[1]);
      return jsonResponse(200, {
        uploadKey: `upload-key-${uploads}`,
        urls: [`https://s3.fake/put/${encodeURIComponent(key)}`],
        urlExpiration: 'x',
        uploadExpiration: 'y',
      });
    }
    if (upload && method === 'POST') return jsonResponse(200, { objectKey: decodeURIComponent(upload[1]) });

    const download = /\/objects\/([^/]+)\/signeds3download/.exec(url);
    if (download) return jsonResponse(200, { status: 'complete', url: `https://s3.fake/get/${download[1]}` });

    if (url.startsWith('https://s3.fake/put/') && method === 'PUT') {
      s3.set(decodeURIComponent(url.slice('https://s3.fake/put/'.length)), Buffer.from(init.body));
      return new Response(null, { status: 200 });
    }
    if (url.startsWith('https://s3.fake/get/')) {
      const key = decodeURIComponent(url.slice('https://s3.fake/get/'.length));
      return new Response(s3.get(key) ?? null, { status: s3.has(key) ? 200 : 404 });
    }

    if (url.endsWith('/da/us-east/v3/workitems') && method === 'POST') {
      workItemBody = JSON.parse(init.body);
      return jsonResponse(200, { id: 'workitem-1', status: 'pending' });
    }
    if (url.endsWith('/da/us-east/v3/workitems/workitem-1')) {
      const status = workItemStates[Math.min(polls, workItemStates.length - 1)];
      polls += 1;
      if (status === 'success') {
        // Autodesk plots the PDF into the signed URL it was given.
        s3.set(decodeURIComponent(new URL(workItemBody.arguments.Result.url).pathname.split('/').pop()), PDF);
      }
      return jsonResponse(200, { id: 'workitem-1', status });
    }
    return new Response('unexpected call', { status: 599 });
  };

  return { fetchFn, calls, s3, polls: () => polls, workItemBody: () => workItemBody };
}

const servers = [];
afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    server.close();
    await once(server, 'close');
  }
});

async function start({ env = { APS_CLIENT_ID: CLIENT_ID, APS_CLIENT_SECRET: CLIENT_SECRET }, aps = fakeAps() } = {}) {
  const logs = [];
  const server = createCadServer({
    getEnv: () => env,
    fetchFn: aps.fetchFn,
    sleep: async () => {},
    log: (message) => logs.push(message),
  });
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const convert = (body = DWG, headers = { 'x-file-name': 'plano.dwg' }) =>
    fetch(`${base}/cad/dwg-to-pdf`, { method: 'POST', body, headers });
  return { aps, logs, convert, base };
}

/** Nothing the service says, logs or returns may carry the secret or the token. */
function assertNoSecrets(...texts) {
  for (const text of texts) {
    assert.ok(!text.includes(CLIENT_SECRET), 'the secret leaked');
    assert.ok(!text.includes(TOKEN), 'the token leaked');
    assert.ok(!text.includes(Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')), 'the basic credential leaked');
  }
}

describe('POST /cad/dwg-to-pdf', () => {
  it('converts a DWG: token, bucket, signed upload, WorkItem, polling and download', async () => {
    const { aps, logs, convert } = await start();
    const response = await convert();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.match(response.headers.get('content-disposition'), /plano\.pdf/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), PDF);

    const [token, bucket] = aps.calls;
    assert.equal(token.url, 'https://developer.api.autodesk.com/authentication/v2/token');
    assert.equal(token.headers.Authorization, `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')}`);
    const form = new URLSearchParams(token.body);
    assert.equal(form.get('grant_type'), 'client_credentials');
    assert.equal(form.get('scope'), SCOPES);
    for (const scope of ['code:all', 'data:write', 'data:read', 'bucket:create', 'bucket:read']) assert.ok(SCOPES.split(' ').includes(scope));

    assert.equal(bucket.url, 'https://developer.api.autodesk.com/oss/v2/buckets');
    assert.deepEqual(JSON.parse(bucket.body), { bucketKey: BUCKET, policyKey: 'transient' });
    assert.match(BUCKET, /^[-_.a-z0-9]{3,128}$/);
    assert.ok(!BUCKET.includes(CLIENT_ID));

    // The DWG reached the signed S3 URL byte for byte.
    const dwgPut = aps.calls.find((call) => call.method === 'PUT');
    assert.match(dwgPut.url, /^https:\/\/s3\.fake\/put\/.+\.dwg$/);
    assert.deepEqual(Buffer.from(dwgPut.body), DWG);

    const item = aps.workItemBody();
    assert.equal(item.activityId, ACTIVITY_ID);
    assert.equal(item.arguments.HostDwg.verb, 'get');
    assert.match(item.arguments.HostDwg.url, /\.dwg$/);
    assert.equal(item.arguments.Result.verb, 'put');
    assert.match(item.arguments.Result.url, /\.pdf$/);

    // pending -> inprogress -> success: three polls.
    assert.equal(aps.polls(), 3);
    // Both uploads were completed with their uploadKey.
    const completes = aps.calls.filter((call) => call.method === 'POST' && call.url.includes('/signeds3upload'));
    assert.equal(completes.length, 2);
    for (const call of completes) assert.match(JSON.parse(call.body).uploadKey, /^upload-key-\d$/);

    assertNoSecrets(logs.join('\n'));
  });

  it('accepts a bucket that already exists (409)', async () => {
    const { convert } = await start({ aps: fakeAps({ bucketStatus: 409 }) });
    assert.equal((await convert()).status, 200);
  });

  it('answers 503 with a clear message when the credentials are missing', async () => {
    for (const env of [{}, { APS_CLIENT_ID: CLIENT_ID }, { APS_CLIENT_ID: '', APS_CLIENT_SECRET: '' }]) {
      const { aps, convert } = await start({ env });
      const response = await convert();
      assert.equal(response.status, 503);
      const body = await response.json();
      assert.equal(body.code, 'aps_not_configured');
      assert.match(body.message, /APS_CLIENT_ID/);
      assert.match(body.message, /APS_CLIENT_SECRET/);
      assert.equal(aps.calls.length, 0, 'no call to APS without credentials');
    }
  });

  it('answers 502 when APS rejects the credentials (401) and leaks no secret', async () => {
    const { aps, logs, convert } = await start({ aps: fakeAps({ tokenStatus: 401 }) });
    const response = await convert();
    const text = await response.text();
    assert.equal(response.status, 502);
    assert.equal(JSON.parse(text).code, 'aps_unauthorized');
    assert.equal(aps.calls.length, 1, 'it stops after the token');
    assertNoSecrets(text, logs.join('\n'));
  });

  it('answers 502 when the WorkItem ends with failedInstructions and stops polling', async () => {
    const aps = fakeAps({ workItemStates: ['pending', 'failedInstructions', 'success'] });
    const { logs, convert } = await start({ aps });
    const response = await convert();
    const text = await response.text();
    assert.equal(response.status, 502);
    assert.equal(JSON.parse(text).code, 'workitem_failed');
    assert.match(JSON.parse(text).message, /failedInstructions/);
    assert.equal(aps.polls(), 2);
    assertNoSecrets(text, logs.join('\n'));
  });

  it('answers 504 when the WorkItem never finishes', async () => {
    const aps = fakeAps({ workItemStates: ['inprogress'] });
    const logs = [];
    const server = createCadServer({
      getEnv: () => ({ APS_CLIENT_ID: CLIENT_ID, APS_CLIENT_SECRET: CLIENT_SECRET }),
      fetchFn: aps.fetchFn,
      sleep: async () => {},
      pollIntervalMs: 1000,
      maxWaitMs: 5000,
      log: (message) => logs.push(message),
    });
    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const response = await fetch(`http://127.0.0.1:${server.address().port}/cad/dwg-to-pdf`, {
      method: 'POST',
      body: DWG,
      headers: { 'x-file-name': 'plano.dwg' },
    });
    assert.equal(response.status, 504);
    assert.equal((await response.json()).code, 'workitem_timeout');
    assert.equal(aps.polls(), 6);
  });

  it('answers 502 when APS is unreachable', async () => {
    const aps = { ...fakeAps(), fetchFn: async () => { throw new TypeError(`fetch failed for ${CLIENT_SECRET}`); }, calls: [] };
    const { logs, convert } = await start({ aps });
    const response = await convert();
    const text = await response.text();
    assert.equal(response.status, 502);
    assert.equal(JSON.parse(text).code, 'aps_unreachable');
    assertNoSecrets(text, logs.join('\n'));
  });

  it('rejects bad requests without calling APS', async () => {
    const { aps, convert } = await start();
    assert.equal((await convert(DWG, {})).status, 400);
    assert.equal((await convert(DWG, { 'x-file-name': 'plano.pdf' })).status, 400);
    assert.equal((await convert(Buffer.alloc(0))).status, 400);
    assert.equal((await convert(Buffer.from('not a drawing at all'))).status, 415);
    assert.equal(aps.calls.length, 0);
  });

  it('decodes a file name sent with encodeURIComponent', async () => {
    const { convert } = await start();
    const response = await convert(DWG, { 'x-file-name': encodeURIComponent('Planta niño.dwg') });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-disposition'), /Planta%20ni%C3%B1o\.pdf/);
  });

  it('answers 404 and 405 for other routes and methods', async () => {
    const { base } = await start();
    assert.equal((await fetch(`${base}/otra`, { method: 'POST' })).status, 404);
    assert.equal((await fetch(`${base}/cad/dwg-to-pdf`)).status, 405);
  });
});
