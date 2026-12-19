import { useId, useState, type FormEvent } from 'react';
import type { Day } from './dates';
import { MISSING_DELIVERY } from './model';
import { Modal } from './Modal';
import { ESTADOS, ESTADO_LABEL, SOBRES, type Estado, type Persona, type Sobre, type Tarea } from './types';

const OTRA = '__otra';

type AreaFieldProps = { value: string; onChange: (area: string) => void; options: readonly string[]; error?: string };

/** An area of the fixed list, or one the person writes. */
export function AreaField({ value, onChange, options, error }: AreaFieldProps) {
  const id = useId();
  const [otra, setOtra] = useState(value.trim() !== '' && !options.includes(value));
  const errorId = `${id}-error`;
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        Área
      </label>
      <select
        id={id}
        className="gw-select"
        value={otra ? OTRA : value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          if (event.target.value === OTRA) {
            setOtra(true);
            onChange('');
          } else {
            setOtra(false);
            onChange(event.target.value);
          }
        }}
      >
        <option value="">Elige un área</option>
        {options.map((area) => (
          <option key={area} value={area}>
            {area}
          </option>
        ))}
        <option value={OTRA}>Otra área</option>
      </select>
      {otra && <input className="gw-input" aria-label="Nombre del área" value={value} onChange={(event) => onChange(event.target.value)} />}
      {error && (
        <p id={errorId} className="gw-field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export type TareaValues = Pick<Tarea, 'titulo' | 'sobre' | 'area' | 'responsableId' | 'fecha' | 'estado' | 'nota' | 'entregado'>;

type TareaFormProps = {
  inicial: Tarea | null;
  equipo: readonly Persona[];
  areas: readonly string[];
  onSave: (values: TareaValues) => void;
  onClose: () => void;
};

/** Creates or edits a task. A task cannot be saved as «Entregada» without the document or link delivered. */
export function TareaForm({ inicial, equipo, areas, onSave, onClose }: TareaFormProps) {
  const id = useId();
  const [values, setValues] = useState<TareaValues>({
    titulo: inicial?.titulo ?? '',
    sobre: inicial?.sobre ?? 'Administrativo',
    area: inicial?.area ?? '',
    responsableId: inicial?.responsableId ?? null,
    fecha: inicial?.fecha ?? null,
    estado: inicial?.estado ?? 'pendiente',
    nota: inicial?.nota ?? '',
    entregado: inicial?.entregado ?? '',
  });
  const [tried, setTried] = useState(false);
  const set = <K extends keyof TareaValues>(key: K, value: TareaValues[K]) => setValues((current) => ({ ...current, [key]: value }));

  const errors = {
    titulo: values.titulo.trim() === '' ? 'Falta el título.' : '',
    area: values.area.trim() === '' ? 'Falta el área.' : '',
    entregado: values.estado === 'entregada' && values.entregado.trim() === '' ? MISSING_DELIVERY : '',
  };
  const invalid = Object.values(errors).some((error) => error !== '');

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (invalid) return;
    onSave({ ...values, titulo: values.titulo.trim(), area: values.area.trim(), nota: values.nota.trim(), entregado: values.entregado.trim() });
  }

  function chooseResponsable(personId: string) {
    const persona = equipo.find((item) => item.id === personId);
    const previous = equipo.find((item) => item.id === values.responsableId);
    setValues((current) => ({
      ...current,
      responsableId: persona?.id ?? null,
      // The area follows the person unless the person wrote a different one by hand.
      area: persona && (current.area === '' || current.area === previous?.area) ? persona.area : current.area,
    }));
  }

  const shown = (key: keyof typeof errors) => (tried ? errors[key] : '');

  return (
    <Modal
      title={inicial ? 'Editar tarea' : 'Nueva tarea'}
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
          <label className="gw-label" htmlFor={`${id}-titulo`}>
            Título
          </label>
          <input
            id={`${id}-titulo`}
            className="gw-input"
            value={values.titulo}
            aria-invalid={shown('titulo') ? true : undefined}
            aria-describedby={shown('titulo') ? `${id}-titulo-error` : undefined}
            onChange={(event) => set('titulo', event.target.value)}
          />
          {shown('titulo') && (
            <p id={`${id}-titulo-error`} className="gw-field-error">
              {shown('titulo')}
            </p>
          )}
        </div>

        <div className="gw-gest__form-row">
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-sobre`}>
              Sobre
            </label>
            <select id={`${id}-sobre`} className="gw-select" value={values.sobre} onChange={(event) => set('sobre', event.target.value as Sobre)}>
              {SOBRES.map((sobre) => (
                <option key={sobre} value={sobre}>
                  {sobre}
                </option>
              ))}
            </select>
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-fecha`}>
              Fecha límite
            </label>
            <input id={`${id}-fecha`} type="date" className="gw-input" value={values.fecha ?? ''} onChange={(event) => set('fecha', event.target.value === '' ? null : (event.target.value as Day))} />
          </div>
        </div>

        <div className="gw-gest__form-row">
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-responsable`}>
              Responsable
            </label>
            <select id={`${id}-responsable`} className="gw-select" value={values.responsableId ?? ''} onChange={(event) => chooseResponsable(event.target.value)}>
              <option value="">Sin responsable</option>
              {equipo.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.nombre}
                </option>
              ))}
            </select>
          </div>
          <AreaField value={values.area} onChange={(area) => set('area', area)} options={areas} error={shown('area')} />
        </div>

        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-estado`}>
            Estado
          </label>
          <select id={`${id}-estado`} className="gw-select" value={values.estado} onChange={(event) => set('estado', event.target.value as Estado)}>
            {ESTADOS.map((estado) => (
              <option key={estado} value={estado}>
                {ESTADO_LABEL[estado]}
              </option>
            ))}
          </select>
        </div>

        {values.estado === 'entregada' && (
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-entregado`}>
              Documento o enlace entregado
            </label>
            <input
              id={`${id}-entregado`}
              className="gw-input"
              value={values.entregado}
              aria-invalid={shown('entregado') ? true : undefined}
              aria-describedby={shown('entregado') ? `${id}-entregado-error` : undefined}
              onChange={(event) => set('entregado', event.target.value)}
            />
            {shown('entregado') ? (
              <p id={`${id}-entregado-error`} className="gw-field-error">
                {shown('entregado')}
              </p>
            ) : (
              <p className="gw-hint">Puede ser solo el nombre del archivo.</p>
            )}
          </div>
        )}

        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-nota`}>
            Nota
          </label>
          <textarea id={`${id}-nota`} className="gw-textarea" rows={3} value={values.nota} onChange={(event) => set('nota', event.target.value)} />
        </div>
      </form>
    </Modal>
  );
}

type EntregaProps = { titulo: string; onConfirm: (entregado: string) => void; onClose: () => void };

/** Asked when a task goes to «Entregada» from the list: what was delivered. */
export function EntregaDialog({ titulo, onConfirm, onClose }: EntregaProps) {
  const id = useId();
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const error = tried && text.trim() === '' ? MISSING_DELIVERY : '';

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (text.trim() !== '') onConfirm(text.trim());
  }

  return (
    <Modal
      title="Marcar como entregada"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={id} className="gw-btn gw-btn--primary">
            Marcar entregada
          </button>
        </>
      }
    >
      <form id={id} className="gw-gest__form" onSubmit={submit} noValidate>
        <p>{titulo}</p>
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-entregado`}>
            Documento o enlace entregado
          </label>
          <input
            id={`${id}-entregado`}
            className="gw-input"
            value={text}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => setText(event.target.value)}
          />
          {error ? (
            <p id={`${id}-error`} className="gw-field-error">
              {error}
            </p>
          ) : (
            <p className="gw-hint">Puede ser solo el nombre del archivo. Acusar recibo no es entregar.</p>
          )}
        </div>
      </form>
    </Modal>
  );
}

export type PersonaValues = Pick<Persona, 'nombre' | 'area' | 'contacto' | 'responsableEstudio'>;

type PersonaFormProps = {
  inicial: Persona | null;
  areas: readonly string[];
  onSave: (values: PersonaValues) => void;
  onClose: () => void;
};

/** Creates or edits a member of the team. */
export function PersonaForm({ inicial, areas, onSave, onClose }: PersonaFormProps) {
  const id = useId();
  const [values, setValues] = useState<PersonaValues>({
    nombre: inicial?.nombre ?? '',
    area: inicial?.area ?? '',
    contacto: inicial?.contacto ?? '',
    responsableEstudio: inicial?.responsableEstudio ?? false,
  });
  const [tried, setTried] = useState(false);
  const set = <K extends keyof PersonaValues>(key: K, value: PersonaValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const errors = { nombre: values.nombre.trim() === '' ? 'Falta el nombre.' : '', area: values.area.trim() === '' ? 'Falta el área.' : '' };

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (errors.nombre || errors.area) return;
    onSave({ ...values, nombre: values.nombre.trim(), area: values.area.trim(), contacto: values.contacto.trim() });
  }

  return (
    <Modal
      title={inicial ? 'Editar persona' : 'Nueva persona'}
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
            aria-invalid={tried && errors.nombre ? true : undefined}
            aria-describedby={tried && errors.nombre ? `${id}-nombre-error` : undefined}
            onChange={(event) => set('nombre', event.target.value)}
          />
          {tried && errors.nombre && (
            <p id={`${id}-nombre-error`} className="gw-field-error">
              {errors.nombre}
            </p>
          )}
        </div>
        <AreaField value={values.area} onChange={(area) => set('area', area)} options={areas} error={tried ? errors.area : ''} />
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-contacto`}>
            Contacto (opcional)
          </label>
          <input id={`${id}-contacto`} className="gw-input" value={values.contacto} onChange={(event) => set('contacto', event.target.value)} placeholder="Correo o teléfono" />
        </div>
        <label className="gw-gest__check">
          <input type="checkbox" checked={values.responsableEstudio} onChange={(event) => set('responsableEstudio', event.target.checked)} />
          Es la persona responsable del estudio
        </label>
      </form>
    </Modal>
  );
}
