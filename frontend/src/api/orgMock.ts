import { ApiError } from './errors';
import { atLeast, ORG_ROLES, type AiCostMonth, type AuditEvent, type Member, type OrgApi, type OrgRole, type OrgSummary } from './org';

export type MockOrgOptions = {
  /** Who uses the simulation. */
  email?: string;
  /** The companies of that person, oldest first. Default: one company where the person is owner. */
  organizations?: OrgSummary[];
  delayMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

export const MOCK_ORG_EMAIL = 'demo@gravelworks.cl';
export const MOCK_ORG: OrgSummary = { id: 'org-inicial', name: 'Empresa inicial', role: 'owner' };

/**
 * In-memory `/api/me` and `/api/org/*`, with the backend's rules (`tenancy/service.py`): only an owner gives or takes
 * admin and owner, the company never stays without an owner and an e-mail is a member once. The members are those of
 * the first company; the simulation does not separate the data of each company.
 */
export function createMockOrg(options: MockOrgOptions = {}): OrgApi {
  const delayMs = options.delayMs ?? 0;
  const uuid = options.uuid ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const email = options.email ?? MOCK_ORG_EMAIL;
  const organizations = options.organizations ?? [MOCK_ORG];
  const myRole: OrgRole = organizations[0]?.role ?? 'viewer';
  const members: Member[] = [
    { id: 'mem-yo', email, role: myRole, created_by: 'sistema', created_at: '2026-12-01T12:00:00Z' },
    { id: 'mem-editor', email: 'ana.rojas@constructora.cl', role: 'editor', created_by: email, created_at: '2026-12-05T12:00:00Z' },
    { id: 'mem-viewer', email: 'pedro.soto@constructora.cl', role: 'viewer', created_by: email, created_at: '2026-12-08T12:00:00Z' },
  ];
  const audit: AuditEvent[] = [];

  const wait = <T>(value: () => T): Promise<T> =>
    new Promise((resolve, reject) => setTimeout(() => Promise.resolve().then(value).then(resolve, reject), delayMs));

  function requireAdmin() {
    if (!atLeast(myRole, 'admin')) throw new ApiError(403, 'role_required', 'Esta acción requiere el rol admin.');
  }
  function checkGrant(...roles: (OrgRole | null)[]) {
    for (const role of roles) {
      if (role === null) continue;
      if (!ORG_ROLES.includes(role)) throw new ApiError(422, 'validation_error', `Rol desconocido: ${role}.`);
      if (atLeast(role, 'admin') && myRole !== 'owner') throw new ApiError(403, 'role_required', 'Solo un owner puede dar o quitar los roles admin y owner.');
    }
  }
  function find(memberId: string) {
    const member = members.find((m) => m.id === memberId);
    if (!member) throw new ApiError(404, 'not_found', 'el miembro no existe');
    return member;
  }
  const owners = () => members.filter((m) => m.role === 'owner').length;
  function record(action: string, member: Member, detail: Record<string, unknown>) {
    audit.unshift({ id: uuid(), actor: email, action, target_type: 'membership', target_id: member.id, detail, created_at: now().toISOString() });
  }

  return {
    getMe: () => wait(() => ({ email, organizations: organizations.map((o) => ({ ...o })) })),
    listMembers: () => wait(() => [...members].sort((a, b) => a.email.localeCompare(b.email)).map((m) => ({ ...m }))),
    addMember: (raw, role) =>
      wait(() => {
        requireAdmin();
        checkGrant(role);
        const value = raw.trim().toLowerCase();
        if (!value.includes('@') || /\s/.test(value)) throw new ApiError(422, 'validation_error', 'El correo no es válido.');
        if (members.some((m) => m.email === value)) throw new ApiError(409, 'member_exists', 'Esa persona ya es miembro de la empresa.');
        const member: Member = { id: uuid(), email: value, role, created_by: email, created_at: now().toISOString() };
        members.push(member);
        record('member.add', member, { email: value, role });
        return { ...member };
      }),
    changeRole: (memberId, role) =>
      wait(() => {
        requireAdmin();
        const member = find(memberId);
        checkGrant(member.role, role);
        if (member.role === 'owner' && role !== 'owner' && owners() <= 1) throw new ApiError(409, 'last_owner', 'La empresa no puede quedar sin owner.');
        const before = member.role;
        member.role = role;
        record('member.role', member, { email: member.email, from: before, to: role });
        return { ...member };
      }),
    removeMember: (memberId) =>
      wait(() => {
        requireAdmin();
        const member = find(memberId);
        checkGrant(member.role);
        if (member.role === 'owner' && owners() <= 1) throw new ApiError(409, 'last_owner', 'La empresa no puede quedar sin owner.');
        record('member.remove', member, { email: member.email, role: member.role });
        members.splice(members.indexOf(member), 1);
      }),
    listAudit: (limit = 200) =>
      wait(() => {
        requireAdmin();
        return audit.slice(0, limit).map((a) => ({ ...a }));
      }),
    aiCosts: (months = 12) =>
      wait((): AiCostMonth[] => {
        requireAdmin();
        const today = now();
        return Array.from({ length: Math.min(months, 3) }, (_, i) => {
          const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1));
          const asistente = 12.4 / (i + 1);
          const cubicacion = 31.9 / (i + 1);
          return {
            mes: d.toISOString().slice(0, 7),
            total_usd: Math.round((asistente + cubicacion) * 100) / 100,
            por_fuente: { asistente: Math.round(asistente * 100) / 100, cubicacion: Math.round(cubicacion * 100) / 100 },
            sin_precio: i === 0 ? 1 : 0,
          };
        });
      }),
  };
}
