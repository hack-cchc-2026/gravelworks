import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeOrgId, useActiveOrgId } from './activeOrg';
import { onAuthProblem, type AuthProblem } from './authEvents';
import { ApiError, errorMessage } from './errors';
import { createHttpClient, withTenancy, type PutTransport } from './http';
import { createMockOrg } from './orgMock';

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const headerOf = (init: RequestInit | undefined, name: string) => new Headers(init?.headers).get(name);

afterEach(() => useActiveOrgId.getState().setOrgId(null));

describe('active company on every call (spec 014)', () => {
  it('sends x-gw-org from the chosen company, also from the sub-clients', async () => {
    useActiveOrgId.getState().setOrgId('org-b');
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json(200, []));
    const client = createHttpClient({ fetchFn });
    await client.listProjects();
    await client.supuestos.getAssumptions('p1').catch(() => undefined);
    await client.org.listMembers();
    for (const call of fetchFn.mock.calls) expect(headerOf(call[1], 'x-gw-org')).toBe('org-b');
    // The headers of the request itself stay.
    expect(headerOf(fetchFn.mock.calls[0][1], 'accept')).toBe('application/json');
  });

  it('sends no header before a company is chosen, and keeps the headers as they were', async () => {
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => json(200, []));
    await createHttpClient({ fetchFn }).listProjects();
    expect(fetchFn.mock.calls[0][1]?.headers).toEqual({ Accept: 'application/json' });
  });

  it('keeps the kind of headers it gets (Headers, list or object)', async () => {
    const seen: (HeadersInit | undefined)[] = [];
    const fetchFn = withTenancy(async (_input, init) => {
      seen.push(init?.headers);
      return json(200, {});
    }, () => 'org-a');
    await fetchFn('/x', { headers: new Headers({ a: '1' }) });
    await fetchFn('/x', { headers: [['a', '1']] });
    await fetchFn('/x');
    expect(seen[0]).toBeInstanceOf(Headers);
    expect((seen[0] as Headers).get('x-gw-org')).toBe('org-a');
    expect(seen[1]).toEqual([['a', '1'], ['x-gw-org', 'org-a']]);
    expect(seen[2]).toEqual({ 'x-gw-org': 'org-a' });
  });

  it('adds the company to an upload to the backend itself, never to a signed Cloud Storage URL', async () => {
    useActiveOrgId.getState().setOrgId('org-b');
    const putTransport = vi.fn<PutTransport>(async () => ({ status: 200, body: '' }));
    const client = createHttpClient({ fetchFn: vi.fn(), putTransport });
    const file = new Blob(['x']);
    await client.putFile({ source_file_id: 's', upload_url: '/api/uploads/s/content', method: 'PUT', headers: { 'Content-Type': 'application/pdf' } }, file);
    await client.putFile({ source_file_id: 's', upload_url: 'https://storage.googleapis.com/b/o?X-Goog-Signature=1', method: 'PUT', headers: { 'Content-Type': 'application/pdf' } }, file);
    expect(putTransport.mock.calls[0][0].headers).toEqual({ 'Content-Type': 'application/pdf', 'x-gw-org': 'org-b' });
    expect(putTransport.mock.calls[1][0].headers).toEqual({ 'Content-Type': 'application/pdf' });
  });

  it('remembers the choice for the next visit', () => {
    useActiveOrgId.getState().setOrgId('org-c');
    expect(localStorage.getItem('gw:empresa-activa')).toBe('org-c');
    expect(activeOrgId()).toBe('org-c');
    useActiveOrgId.getState().setOrgId(null);
    expect(localStorage.getItem('gw:empresa-activa')).toBeNull();
  });
});

describe('401 and 403', () => {
  async function problemsOf(response: Response): Promise<{ problems: AuthProblem[]; error: unknown }> {
    const problems: AuthProblem[] = [];
    const off = onAuthProblem((p) => problems.push(p));
    const error = await createHttpClient({ fetchFn: async () => response }).listProjects().catch((e: unknown) => e);
    off();
    return { problems, error };
  }

  it('announces an expired session and still fails the call with its code', async () => {
    const { problems, error } = await problemsOf(json(401, { code: 'unauthenticated', message: 'La sesión no es válida.' }));
    expect(problems).toEqual(['unauthenticated']);
    expect(error).toMatchObject({ status: 401, code: 'unauthenticated' });
    expect(errorMessage(error)).toBe('Tu sesión venció. Vuelve a cargar la página para entrar de nuevo.');
  });

  it('announces not_a_member, but leaves role_required to the action', async () => {
    const notMember = await problemsOf(json(403, { code: 'not_a_member', message: 'x' }));
    expect(notMember.problems).toEqual(['not_a_member']);
    expect(notMember.error).toMatchObject({ code: 'not_a_member' });

    const role = await problemsOf(json(403, { code: 'role_required', message: 'Tu rol en la empresa es de solo lectura.' }));
    expect(role.problems).toEqual([]);
    expect(errorMessage(role.error)).toBe('Tu rol en esta empresa no permite hacer esto. Pídeselo a un administrador.');
  });

  it('never shows the server text, also for a 401 or 403 without a known code', () => {
    expect(errorMessage(new ApiError(401, 'http_error', 'HTTP 401'))).toMatch(/sesión venció/);
    expect(errorMessage(new ApiError(403, 'http_error', 'raw'))).toBe('No tienes permiso para hacer esto en esta empresa.');
    expect(errorMessage(new ApiError(409, 'last_owner', 'raw'))).toMatch(/sin dueño/);
  });
});

describe('org routes over HTTP', () => {
  it('calls the paths and methods of the contract', async () => {
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => (init?.method === 'DELETE' ? new Response(null, { status: 204 }) : json(200, {})));
    const org = createHttpClient({ fetchFn }).org;
    await org.getMe();
    await org.addMember('a@b.cl', 'editor');
    await org.changeRole('m 1', 'viewer');
    await org.removeMember('m1');
    await org.listAudit(50);
    await org.aiCosts(12);
    expect(fetchFn.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}${init?.body ? ` ${String(init.body)}` : ''}`)).toEqual([
      'GET /api/me',
      'POST /api/org/members {"email":"a@b.cl","role":"editor"}',
      'PATCH /api/org/members/m%201 {"role":"viewer"}',
      'DELETE /api/org/members/m1',
      'GET /api/org/audit?limit=50',
      'GET /api/org/ai-costs?months=12',
    ]);
  });
});

describe('simulated org', () => {
  it('follows the rules of the backend', async () => {
    const org = createMockOrg();
    const added = await org.addMember('  Nueva@Constructora.cl ', 'editor');
    expect(added.email).toBe('nueva@constructora.cl');
    await expect(org.addMember('nueva@constructora.cl', 'viewer')).rejects.toMatchObject({ code: 'member_exists' });
    await expect(org.changeRole('mem-yo', 'admin')).rejects.toMatchObject({ code: 'last_owner' });
    await expect(org.removeMember('mem-yo')).rejects.toMatchObject({ code: 'last_owner' });
    await org.removeMember(added.id);
    expect((await org.listAudit()).map((a) => a.action)).toEqual(['member.remove', 'member.add']);
  });

  it('lets an admin manage editors and viewers only, and a viewer nothing', async () => {
    const admin = createMockOrg({ organizations: [{ id: 'o', name: 'O', role: 'admin' }] });
    await expect(admin.addMember('x@y.cl', 'admin')).rejects.toMatchObject({ status: 403, code: 'role_required' });
    await expect(admin.changeRole('mem-editor', 'viewer')).resolves.toMatchObject({ role: 'viewer' });
    const viewer = createMockOrg({ organizations: [{ id: 'o', name: 'O', role: 'viewer' }] });
    await expect(viewer.listMembers()).resolves.toHaveLength(3);
    await expect(viewer.addMember('x@y.cl', 'viewer')).rejects.toMatchObject({ code: 'role_required' });
    await expect(viewer.listAudit()).rejects.toMatchObject({ code: 'role_required' });
  });
});
