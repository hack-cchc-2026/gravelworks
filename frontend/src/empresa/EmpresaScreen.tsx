import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { useApi } from '../api/context';
import { errorMessage } from '../api/errors';
import { atLeast, type Member, type OrgRole } from '../api/org';
import { ConfirmDelete } from '../gestion/Modal';
import { formatDate, plural } from '../lib/format';
import { EmptyState } from '../ui/EmptyState';
import { ErrorAlert } from '../ui/ErrorAlert';
import { PageHeader } from '../ui/PageHeader';
import { describeAudit, grantableRoles, ROLE_HELP, ROLES_DESC } from './roles';
import { empresaKeys, ROLE_LABEL, useEmpresa, type Empresa } from './useEmpresa';
import './empresa.css';

/** The active company: members and roles for everyone; audit and AI cost for admins and owners. */
export function EmpresaScreen() {
  const empresa = useEmpresa();
  const { active, role } = empresa;
  const admin = role !== null && atLeast(role, 'admin');
  return (
    <div className="gw-page gw-empresa">
      <PageHeader
        title={active ? active.name : 'Empresa'}
        summary={active && role ? `Tu rol: ${ROLE_LABEL[role]} (${ROLE_HELP[role]}).` : undefined}
      />
      <MembersSection empresa={empresa} />
      {admin && <AuditSection orgId={active?.id ?? null} />}
      {admin && <AiCostsSection orgId={active?.id ?? null} />}
    </div>
  );
}

function MembersSection({ empresa }: { empresa: Empresa }) {
  const api = useApi();
  const orgId = empresa.active?.id ?? null;
  const members = useQuery({ queryKey: empresaKeys.members(orgId), queryFn: () => api.org.listMembers() });
  const manage = empresa.role !== null && atLeast(empresa.role, 'admin');
  const owners = (members.data ?? []).filter((m) => m.role === 'owner').length;
  const titleId = useId();

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="gw-group-title">
        Miembros{members.data ? ` (${members.data.length})` : ''}
      </h2>
      {manage && <InviteForm empresa={empresa} />}
      {members.isPending ? (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando los miembros" />
      ) : members.isError ? (
        <ErrorAlert onRetry={() => members.refetch()}>{errorMessage(members.error)}</ErrorAlert>
      ) : members.data.length === 0 ? (
        <EmptyState icon={<Users aria-hidden="true" />}>Esta empresa todavía no tiene miembros.</EmptyState>
      ) : (
        <ul className="gw-list" aria-label="Miembros de la empresa">
          {members.data.map((member) => (
            <MemberRow key={member.id} member={member} empresa={empresa} manage={manage} lastOwner={member.role === 'owner' && owners <= 1} />
          ))}
        </ul>
      )}
      {!manage && empresa.role !== null && <p className="gw-hint">Solo un administrador o un dueño puede invitar, cambiar roles o quitar miembros.</p>}
    </section>
  );
}

function InviteForm({ empresa }: { empresa: Empresa }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const orgId = empresa.active?.id ?? null;
  const roles = grantableRoles(empresa);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrgRole>('editor');
  const emailId = useId();
  const roleId = useId();
  const invite = useMutation({
    mutationFn: () => api.org.addMember(email.trim(), role),
    onSuccess: () => {
      setEmail('');
      void queryClient.invalidateQueries({ queryKey: empresaKeys.members(orgId) });
      void queryClient.invalidateQueries({ queryKey: empresaKeys.audit(orgId) });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (email.trim()) invite.mutate();
  }

  return (
    <form className="gw-card gw-card--pad gw-empresa__invite" onSubmit={submit} aria-label="Invitar a la empresa">
      <div className="gw-field">
        <label className="gw-label" htmlFor={emailId}>
          Correo de la cuenta de Google
        </label>
        <input id={emailId} className="gw-input" type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} required />
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={roleId}>
          Rol
        </label>
        <select id={roleId} className="gw-select" value={role} onChange={(event) => setRole(event.target.value as OrgRole)}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="gw-btn gw-btn--primary" disabled={invite.isPending || !email.trim()}>
        {invite.isPending ? 'Invitando' : 'Invitar'}
      </button>
      <p className="gw-hint">No se envía un correo: avísale a la persona. Entra con esa cuenta de Google y ya ve los proyectos de la empresa.</p>
      {invite.isError && <ErrorAlert small>{errorMessage(invite.error)}</ErrorAlert>}
      {invite.isSuccess && (
        <p className="gw-muted" role="status">
          Listo: {invite.data.email} ya es miembro, con el rol {ROLE_LABEL[invite.data.role]}.
        </p>
      )}
    </form>
  );
}

function MemberRow({ member, empresa, manage, lastOwner }: { member: Member; empresa: Empresa; manage: boolean; lastOwner: boolean }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const orgId = empresa.active?.id ?? null;
  const roleId = useId();
  const [confirming, setConfirming] = useState(false);
  const me = member.email === empresa.email;
  // An admin manages editors and viewers; only an owner touches admins and owners. The last owner stays.
  const canTouch = manage && (empresa.isOwner || !atLeast(member.role, 'admin'));
  const roles = grantableRoles(empresa);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: empresaKeys.members(orgId) });
    void queryClient.invalidateQueries({ queryKey: empresaKeys.audit(orgId) });
    // A change to one's own role changes what the app lets them do.
    if (me) void queryClient.invalidateQueries({ queryKey: empresaKeys.me });
  };
  const change = useMutation({ mutationFn: (role: OrgRole) => api.org.changeRole(member.id, role), onSuccess: refresh });
  const remove = useMutation({
    mutationFn: () => api.org.removeMember(member.id),
    onSuccess: () => {
      setConfirming(false);
      refresh();
    },
  });
  const who = me ? `${member.email} (tú)` : member.email;

  return (
    <li className="gw-list__row gw-empresa__member">
      <span className="gw-empresa__member-main">
        <span className="gw-list__title">{who}</span>
        <span className="gw-list__meta gw-muted">
          {member.created_by && member.created_by !== 'sistema' ? `Invitado por ${member.created_by} · ` : ''}
          desde el {formatDate(member.created_at)}
        </span>
      </span>
      {canTouch && !lastOwner ? (
        <>
          <label className="gw-sr-only" htmlFor={roleId}>
            Rol de {member.email}
          </label>
          <select
            id={roleId}
            className="gw-select"
            value={member.role}
            disabled={change.isPending}
            onChange={(event) => change.mutate(event.target.value as OrgRole)}
          >
            {/* The current role always shows, even when this person could not give it. */}
            {ROLES_DESC.filter((r) => r === member.role || roles.includes(r)).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
          <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setConfirming(true)}>
            Quitar
          </button>
        </>
      ) : (
        <span className="gw-badge" title={lastOwner && manage ? 'Es el único dueño: nombra a otro antes de cambiarlo.' : undefined}>
          {ROLE_LABEL[member.role]}
        </span>
      )}
      {change.isError && <ErrorAlert small>{errorMessage(change.error)}</ErrorAlert>}
      {confirming && (
        <ConfirmDelete
          title="Quitar de la empresa"
          message={`¿Quitar a ${member.email}? Deja de ver los proyectos de la empresa; lo que hizo se conserva.${me ? ' Eres tú: perderás el acceso.' : ''}${remove.isError ? ` ${errorMessage(remove.error)}` : ''}`}
          action={remove.isPending ? 'Quitando' : 'Quitar'}
          onClose={() => setConfirming(false)}
          onConfirm={() => remove.mutate()}
        />
      )}
    </li>
  );
}

function AuditSection({ orgId }: { orgId: string | null }) {
  const api = useApi();
  const audit = useQuery({ queryKey: empresaKeys.audit(orgId), queryFn: () => api.org.listAudit(200) });
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="gw-group-title">
        Auditoría
      </h2>
      {audit.isPending ? (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando" />
      ) : audit.isError ? (
        <ErrorAlert onRetry={() => audit.refetch()}>{errorMessage(audit.error)}</ErrorAlert>
      ) : audit.data.length === 0 ? (
        <p className="gw-muted">Todavía no hay cambios registrados.</p>
      ) : (
        <ul className="gw-list gw-list--dense" aria-label="Cambios en la empresa">
          {audit.data.map((event) => (
            <li key={event.id} className="gw-list__row">
              <span className="gw-empresa__member-main">
                <span className="gw-list__title">{describeAudit(event)}</span>
                <span className="gw-list__meta gw-muted">
                  {event.actor} · {formatDate(event.created_at)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const usd = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SOURCE_LABEL: Record<string, string> = { asistente: 'asistente', copiloto: 'copiloto', cubicacion: 'cubicación' };

function AiCostsSection({ orgId }: { orgId: string | null }) {
  const api = useApi();
  const costs = useQuery({ queryKey: empresaKeys.aiCosts(orgId), queryFn: () => api.org.aiCosts(12) });
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="gw-group-title">
        Costo de IA por mes
      </h2>
      {costs.isPending ? (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando" />
      ) : costs.isError ? (
        <ErrorAlert onRetry={() => costs.refetch()}>{errorMessage(costs.error)}</ErrorAlert>
      ) : costs.data.length === 0 ? (
        <p className="gw-muted">Todavía no hay uso de IA en esta empresa.</p>
      ) : (
        <ul className="gw-list gw-list--dense" aria-label="Costo de IA por mes">
          {costs.data.map((month) => (
            <li key={month.mes} className="gw-list__row">
              <span className="gw-empresa__member-main">
                <span className="gw-list__title">{month.mes}</span>
                <span className="gw-list__meta gw-muted">
                  {Object.entries(month.por_fuente)
                    .map(([source, value]) => `${SOURCE_LABEL[source] ?? source} ${usd.format(value)}`)
                    .join(' · ')}
                  {month.sin_precio > 0 ? ` · ${plural(month.sin_precio, 'uso sin precio', 'usos sin precio')} (no suman)` : ''}
                </span>
              </span>
              <span className="gw-num">{usd.format(month.total_usd)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
