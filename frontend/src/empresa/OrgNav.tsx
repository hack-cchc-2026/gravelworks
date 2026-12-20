import { Building2 } from 'lucide-react';
import { useId } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { paths } from '../app/paths';
import { ROLE_LABEL, useEmpresa } from './useEmpresa';
import './empresa.css';

/**
 * The company in the top bar: the link to its page (members, audit, AI cost) and, for someone in more than one, the
 * company they work in now. A viewer sees «Solo lectura» beside it. The wrapper is always there, so the bar does not
 * move when `/api/me` answers.
 */
export function OrgNav() {
  const { orgs, active, role, select } = useEmpresa();
  const navigate = useNavigate();
  const selectId = useId();
  const label = active ? `Empresa: ${active.name}` : 'Empresa';
  return (
    <div className="gw-org-nav">
      {orgs.length > 1 && active && (
        <>
          <label className="gw-sr-only" htmlFor={selectId}>
            Empresa activa
          </label>
          <select
            id={selectId}
            className="gw-select gw-org-nav__select"
            value={active.id}
            onChange={(event) => {
              select(event.target.value);
              // A project of the previous company is not found in the new one: start from the list.
              navigate(paths.projects());
            }}
          >
            {orgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </>
      )}
      {role === 'viewer' && <span className="gw-badge gw-badge--outline">{ROLE_LABEL.viewer}</span>}
      <NavLink to={paths.empresa()} className={({ isActive }) => (isActive ? 'gw-icon-btn is-active' : 'gw-icon-btn')} aria-label={label} title={label}>
        <Building2 aria-hidden="true" />
      </NavLink>
    </div>
  );
}
