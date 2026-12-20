import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { plural } from '../lib/format';
import { OverflowMenu } from '../ui/OverflowMenu';
import type { Persona } from './types';
import { EmptyState } from '../ui/EmptyState';

type Props = {
  equipo: readonly Persona[];
  onAdd: () => void;
  onEdit: (persona: Persona) => void;
  onDelete: (persona: Persona) => void;
  /** Another way to add people, next to «Agregar persona» (the directory of the company). */
  action?: ReactNode;
};

/** The people of the team, by area. The one who studies the tender is marked. */
export function EquipoCard({ equipo, onAdd, onEdit, onDelete, action }: Props) {
  return (
    <section className="gw-card gw-card--pad gw-gest__card" aria-labelledby="gw-gest-equipo">
      <div className="gw-gest__card-head">
        <h2 id="gw-gest-equipo">Equipo</h2>
        <span className="gw-muted gw-num">{plural(equipo.length, 'persona', 'personas')}</span>
        {action}
        <button type="button" className="gw-btn gw-btn--sm gw-gest__card-action" onClick={onAdd}>
          <Plus aria-hidden="true" />
          Agregar persona
        </button>
      </div>

      {equipo.length === 0 ? (
        <EmptyState plain icon={<Users aria-hidden="true" />}>
          Agrega a quien prepara cada documento: contabilidad, recursos humanos, oficina técnica, legal.
        </EmptyState>
      ) : (
        <ul className="gw-gest__people" aria-label="Equipo">
          {equipo.map((persona) => (
            <li key={persona.id} className="gw-gest__person">
              <div className="gw-gest__person-main">
                <span className="gw-gest__person-name">{persona.nombre}</span>
                <span className="gw-muted">
                  {persona.area}
                  {persona.contacto !== '' && ` · ${persona.contacto}`}
                </span>
              </div>
              {persona.responsableEstudio && <span className="gw-badge gw-badge--info">Responsable del estudio</span>}
              <OverflowMenu
                label={`Más acciones de ${persona.nombre}`}
                items={[
                  { label: 'Editar', icon: <Pencil aria-hidden="true" />, onSelect: () => onEdit(persona) },
                  { label: 'Borrar', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => onDelete(persona) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
