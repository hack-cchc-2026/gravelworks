import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '../gestion/Modal';
import type { Persona } from '../gestion/types';
import { plural } from '../lib/format';
import { disponiblesParaElEquipo } from './proyecto';
import { useEquipo } from './store';
import { TIPO_LABEL, type PersonaDirectorio } from './types';

type Props = {
  /** The team of the project, to leave out who is already in it. */
  equipo: readonly Persona[];
  onAgregar: (personas: PersonaDirectorio[]) => void;
};

/** «Elegir del directorio»: the button of the team card and the dialog to pick people of the company for the project. */
export function ElegirDelDirectorio({ equipo, onAgregar }: Props) {
  const { state } = useEquipo();
  const [open, setOpen] = useState(false);
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(new Set());
  const disponibles = disponiblesParaElEquipo(equipo, state.personas);
  const close = () => {
    setOpen(false);
    setElegidas(new Set());
  };

  return (
    <>
      <button type="button" className="gw-btn gw-btn--sm" onClick={() => setOpen(true)}>
        <UserPlus aria-hidden="true" />
        Elegir del directorio
      </button>
      {open && (
        <Modal
          title="Elegir del directorio"
          onClose={close}
          foot={
            <>
              <button type="button" className="gw-btn gw-btn--text" onClick={close}>
                Cancelar
              </button>
              <button
                type="button"
                className="gw-btn gw-btn--primary"
                disabled={elegidas.size === 0}
                onClick={() => {
                  onAgregar(disponibles.filter((persona) => elegidas.has(persona.id)));
                  close();
                }}
              >
                {elegidas.size === 0 ? 'Agregar al equipo' : `Agregar ${plural(elegidas.size, 'persona', 'personas')}`}
              </button>
            </>
          }
        >
          {disponibles.length === 0 ? (
            <p className="gw-muted">{state.personas.length === 0 ? 'El directorio está vacío. Agrega personas en Equipo, en la barra superior.' : 'Todas las personas activas del directorio ya están en este equipo.'}</p>
          ) : (
            <ul className="gw-dir__pick" aria-label="Personas del directorio">
              {disponibles.map((persona) => (
                <li key={persona.id}>
                  <label className="gw-gest__check">
                    <input
                      type="checkbox"
                      checked={elegidas.has(persona.id)}
                      onChange={(event) =>
                        setElegidas((current) => {
                          const next = new Set(current);
                          if (event.target.checked) next.add(persona.id);
                          else next.delete(persona.id);
                          return next;
                        })
                      }
                    />
                    <span className="gw-dir__pick-main">
                      <span className="gw-dir__name">{persona.nombre}</span>
                      <span className="gw-muted">{[TIPO_LABEL[persona.tipo], persona.area, persona.tipo === 'contratista' ? persona.especialidad : ''].filter((text) => text !== '').join(' · ')}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
}
