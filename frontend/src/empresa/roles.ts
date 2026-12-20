import type { AuditEvent, OrgRole } from '../api/org';
import { ROLE_LABEL, type Empresa } from './useEmpresa';

/** From most to least power, the order of the choices. */
export const ROLES_DESC: readonly OrgRole[] = ['owner', 'admin', 'editor', 'viewer'];

export const ROLE_HELP: Record<OrgRole, string> = {
  owner: 'todo, también nombrar administradores y dueños',
  admin: 'todo, también invitar y quitar editores y lectores',
  editor: 'crea y cambia proyectos, planos y presupuestos',
  viewer: 'mira sin cambiar nada',
};

/** The roles this person may give: an owner any, an admin only editor and viewer (`tenancy/service.py`). */
export function grantableRoles(empresa: Pick<Empresa, 'isOwner' | 'canAdmin'>): OrgRole[] {
  if (!empresa.canAdmin) return [];
  return empresa.isOwner ? [...ROLES_DESC] : ['editor', 'viewer'];
}

const ACTION_LABEL: Record<string, string> = {
  'member.add': 'Invitó a',
  'member.role': 'Cambió el rol de',
  'member.remove': 'Quitó a',
  'project.delete': 'Borró el proyecto',
};

/** One line of the audit, in plain words; an action it does not know shows as it came, never its raw detail. */
export function describeAudit(event: AuditEvent): string {
  const { detail } = event;
  const email = typeof detail.email === 'string' ? detail.email : event.target_id;
  const role = (value: unknown) => (typeof value === 'string' && value in ROLE_LABEL ? ROLE_LABEL[value as OrgRole] : String(value));
  switch (event.action) {
    case 'member.add':
      return `${ACTION_LABEL[event.action]} ${email} como ${role(detail.role)}`;
    case 'member.role':
      return `${ACTION_LABEL[event.action]} ${email}: de ${role(detail.from)} a ${role(detail.to)}`;
    case 'member.remove':
      return `${ACTION_LABEL[event.action]} ${email}`;
    default:
      return `${ACTION_LABEL[event.action] ?? event.action} (${event.target_type})`;
  }
}
