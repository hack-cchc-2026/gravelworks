import { useId, useState, type FormEvent } from 'react';
import { type Day } from '../gestion/dates';
import { Modal } from '../gestion/Modal';
import type { Persona } from '../gestion/types';
import { responsableVigente } from './model';
import { ESTADOS_ENTREGABLE, ESTADO_ENTREGABLE_LABEL, SOBRES_ENTREGABLE, SOBRE_LABEL, type Entregable, type EstadoEntregable, type SobreEntregable } from './types';
import '../gestion/gestion.css';

export type EntregableValues = Pick<Entregable, 'nombre' | 'requisito' | 'fuente' | 'sobre' | 'responsableId' | 'vencimiento' | 'estado'>;

type Props = {
  /** The item being edited; `null` creates a new one. */
  inicial: Entregable | null;
  equipo: readonly Persona[];
  /** The expiry a new item starts with. */
  vencimientoInicial: Day | null;
  onSave: (values: EntregableValues) => void;
  onClose: () => void;
};

/** Creates or edits a deliverable. Only the name is required: the rest can be filled in as the bases are read. */
export function EntregableForm({ inicial, equipo, vencimientoInicial, onSave, onClose }: Props) {
  const id = useId();
  const [values, setValues] = useState<EntregableValues>({
    nombre: inicial?.nombre ?? '',
    requisito: inicial?.requisito ?? '',
    fuente: inicial?.fuente ?? '',
    sobre: inicial?.sobre ?? 'administrativo',
    responsableId: inicial ? responsableVigente(inicial, equipo) : null,
    vencimiento: inicial ? inicial.vencimiento : vencimientoInicial,
    estado: inicial?.estado ?? 'pendiente',
  });
  const [tried, setTried] = useState(false);
  const set = <K extends keyof EntregableValues>(key: K, value: EntregableValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const nombreError = tried && values.nombre.trim() === '' ? 'Falta el nombre.' : '';

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (values.nombre.trim() === '') return;
    onSave({ ...values, nombre: values.nombre.trim(), requisito: values.requisito.trim(), fuente: values.fuente.trim() });
  }

  return (
    <Modal
      title={inicial ? 'Editar entregable' : 'Agregar entregable'}
      wide
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={id} className="gw-btn gw-btn--primary">
            Guardar
          </button>
        </>
      }
    >
      <form id={id} className="gw-gest__form" onSubmit={submit} noValidate>
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-nombre`}>
            Nombre
          </label>
          <input
            id={`${id}-nombre`}
            className="gw-input"
            value={values.nombre}
            aria-invalid={nombreError ? true : undefined}
            aria-describedby={nombreError ? `${id}-nombre-error` : undefined}
            onChange={(event) => set('nombre', event.target.value)}
          />
          {nombreError && (
            <p id={`${id}-nombre-error`} className="gw-field-error">
              {nombreError}
            </p>
          )}
        </div>

        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-requisito`}>
            Requisito
          </label>
          <textarea id={`${id}-requisito`} className="gw-textarea" rows={2} value={values.requisito} onChange={(event) => set('requisito', event.target.value)} />
          <p className="gw-hint">Lo que piden las bases, en pocas palabras.</p>
        </div>

        <div className="gw-gest__form-row">
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-sobre`}>
              Sobre
            </label>
            <select id={`${id}-sobre`} className="gw-select" value={values.sobre} onChange={(event) => set('sobre', event.target.value as SobreEntregable)}>
              {SOBRES_ENTREGABLE.map((sobre) => (
                <option key={sobre} value={sobre}>
                  {SOBRE_LABEL[sobre]}
                </option>
              ))}
            </select>
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-fuente`}>
              Fuente en las bases
            </label>
            <input id={`${id}-fuente`} className="gw-input" value={values.fuente} placeholder="Bases administrativas, punto 8.2" onChange={(event) => set('fuente', event.target.value)} />
          </div>
        </div>

        <div className="gw-gest__form-row">
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-responsable`}>
              Responsable
            </label>
            <select id={`${id}-responsable`} className="gw-select" value={values.responsableId ?? ''} onChange={(event) => set('responsableId', event.target.value === '' ? null : event.target.value)}>
              <option value="">Sin responsable</option>
              {equipo.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.nombre}
                </option>
              ))}
            </select>
            {equipo.length === 0 && <p className="gw-hint">El equipo se arma en Gestión. Agrega ahí a las personas y vuelve.</p>}
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-vencimiento`}>
              Vencimiento
            </label>
            <input
              id={`${id}-vencimiento`}
              type="date"
              className="gw-input"
              value={values.vencimiento ?? ''}
              onChange={(event) => set('vencimiento', event.target.value === '' ? null : (event.target.value as Day))}
            />
            {inicial === null && <p className="gw-hint">Por defecto, dos días antes del cierre que anotaste en Gestión.</p>}
          </div>
        </div>

        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-estado`}>
            Estado
          </label>
          <select id={`${id}-estado`} className="gw-select" value={values.estado} onChange={(event) => set('estado', event.target.value as EstadoEntregable)}>
            {ESTADOS_ENTREGABLE.map((estado) => (
              <option key={estado} value={estado}>
                {ESTADO_ENTREGABLE_LABEL[estado]}
              </option>
            ))}
          </select>
        </div>
      </form>
    </Modal>
  );
}
