import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { AreaField } from '../gestion/Forms';
import { Modal } from '../gestion/Modal';
import { AREAS } from '../gestion/types';
import { erroresDePersona, type ErroresPersona, type PersonaValues } from './validacion';
import { formatRut } from './rut';
import { CONTRATOS, CONTRATO_LABEL, TIPOS, TIPO_LABEL, UNIDADES_TARIFA, personaVacia, type Contrato, type PersonaDirectorio, type Tipo } from './types';

type Props = {
  inicial: PersonaDirectorio | null;
  /** Areas people already wrote, besides the usual ones. */
  areas?: readonly string[];
  onSave: (values: PersonaValues) => void;
  onClose: () => void;
};

/** Creates or edits a person of the company directory. A contractor also has company, contract, rate and term. */
export function PersonaForm({ inicial, areas = AREAS, onSave, onClose }: Props) {
  const id = useId();
  const { id: _id, ...base } = inicial ?? personaVacia('');
  const [values, setValues] = useState<PersonaValues>(base);
  const [tarifa, setTarifa] = useState(base.tarifa === null ? '' : String(base.tarifa));
  const [tried, setTried] = useState(false);
  const set = <K extends keyof PersonaValues>(key: K, value: PersonaValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const errors = erroresDePersona(values);
  const contratista = values.tipo === 'contratista';
  const shown = (key: keyof ErroresPersona) => (tried ? errors[key] : undefined);
  const unidades = values.tarifaUnidad !== '' && !UNIDADES_TARIFA.some((unidad) => unidad === values.tarifaUnidad) ? [values.tarifaUnidad, ...UNIDADES_TARIFA] : UNIDADES_TARIFA;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (Object.keys(errors).length > 0) return;
    onSave({
      ...values,
      nombre: values.nombre.trim(),
      cargo: values.cargo.trim(),
      area: values.area.trim(),
      correo: values.correo.trim(),
      telefono: values.telefono.trim(),
      empresa: contratista ? values.empresa.trim() : '',
      rutEmpresa: contratista && values.rutEmpresa.trim() !== '' ? formatRut(values.rutEmpresa) : '',
      especialidad: contratista ? values.especialidad.trim() : '',
      contrato: contratista ? values.contrato : null,
      tarifa: contratista ? values.tarifa : null,
      tarifaUnidad: contratista && values.tarifa !== null ? values.tarifaUnidad : '',
      contratoDesde: contratista ? values.contratoDesde : null,
      contratoHasta: contratista ? values.contratoHasta : null,
    });
  }

  const field = (key: keyof ErroresPersona, label: string, input: (props: { id: string; invalid: true | undefined; describedBy: string | undefined }) => ReactNode) => {
    const fieldId = `${id}-${key}`;
    const error = shown(key);
    return (
      <div className="gw-field">
        <label className="gw-label" htmlFor={fieldId}>
          {label}
        </label>
        {input({ id: fieldId, invalid: error ? true : undefined, describedBy: error ? `${fieldId}-error` : undefined })}
        {error && (
          <p id={`${fieldId}-error`} className="gw-field-error">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <Modal
      title={inicial ? 'Editar persona' : 'Nueva persona'}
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
      <form id={id} className="gw-dir__form" onSubmit={submit} noValidate>
        <div className="gw-dir__row">
          {field('nombre', 'Nombre', (props) => (
            <input id={props.id} className="gw-input" value={values.nombre} aria-invalid={props.invalid} aria-describedby={props.describedBy} onChange={(event) => set('nombre', event.target.value)} autoComplete="off" />
          ))}
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-cargo`}>
              Cargo
            </label>
            <input id={`${id}-cargo`} className="gw-input" value={values.cargo} onChange={(event) => set('cargo', event.target.value)} autoComplete="off" />
          </div>
        </div>
        <div className="gw-dir__row">
          <AreaField value={values.area} onChange={(area) => set('area', area)} options={areas} error={shown('area') ?? ''} />
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-tipo`}>
              Tipo
            </label>
            <select id={`${id}-tipo`} className="gw-select" value={values.tipo} onChange={(event) => set('tipo', event.target.value as Tipo)}>
              {TIPOS.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {TIPO_LABEL[tipo]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="gw-dir__row">
          {field('correo', 'Correo', (props) => (
            <input id={props.id} type="email" className="gw-input" value={values.correo} aria-invalid={props.invalid} aria-describedby={props.describedBy} onChange={(event) => set('correo', event.target.value)} placeholder="nombre@empresa.cl" autoComplete="off" />
          ))}
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-telefono`}>
              Teléfono
            </label>
            <input id={`${id}-telefono`} type="tel" className="gw-input" value={values.telefono} onChange={(event) => set('telefono', event.target.value)} placeholder="+56 9 1234 5678" autoComplete="off" />
          </div>
        </div>

        {contratista && (
          <fieldset className="gw-dir__fieldset">
            <legend>Contratista</legend>
            <div className="gw-dir__row">
              {field('empresa', 'Empresa', (props) => (
                <input id={props.id} className="gw-input" value={values.empresa} aria-invalid={props.invalid} aria-describedby={props.describedBy} onChange={(event) => set('empresa', event.target.value)} autoComplete="off" />
              ))}
              {field('rutEmpresa', 'RUT de la empresa', (props) => (
                <input id={props.id} className="gw-input" value={values.rutEmpresa} aria-invalid={props.invalid} aria-describedby={props.describedBy} onChange={(event) => set('rutEmpresa', event.target.value)} placeholder="76.123.456-0" autoComplete="off" />
              ))}
            </div>
            <div className="gw-field">
              <label className="gw-label" htmlFor={`${id}-especialidad`}>
                Especialidad
              </label>
              <input id={`${id}-especialidad`} className="gw-input" value={values.especialidad} onChange={(event) => set('especialidad', event.target.value)} placeholder="Instalaciones eléctricas, cubicación, dibujo" autoComplete="off" />
            </div>
            <div className="gw-dir__row gw-dir__row--3">
              <div className="gw-field">
                <label className="gw-label" htmlFor={`${id}-contrato`}>
                  Contrato
                </label>
                <select id={`${id}-contrato`} className="gw-select" value={values.contrato ?? ''} onChange={(event) => set('contrato', event.target.value === '' ? null : (event.target.value as Contrato))}>
                  <option value="">Sin definir</option>
                  {CONTRATOS.map((contrato) => (
                    <option key={contrato} value={contrato}>
                      {CONTRATO_LABEL[contrato]}
                    </option>
                  ))}
                </select>
              </div>
              {field('tarifa', 'Tarifa', (props) => (
                <input
                  id={props.id}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="gw-input"
                  value={tarifa}
                  onChange={(event) => {
                    setTarifa(event.target.value);
                    const value = event.target.value === '' ? NaN : Number(event.target.value);
                    set('tarifa', Number.isFinite(value) && value >= 0 ? value : null);
                  }}
                />
              ))}
              {field('tarifaUnidad', 'Unidad de la tarifa', (props) => (
                <select id={props.id} className="gw-select" value={values.tarifaUnidad} aria-invalid={props.invalid} aria-describedby={props.describedBy} onChange={(event) => set('tarifaUnidad', event.target.value)}>
                  <option value="">Elige la unidad</option>
                  {unidades.map((unidad) => (
                    <option key={unidad} value={unidad}>
                      {unidad}
                    </option>
                  ))}
                </select>
              ))}
            </div>
            <div className="gw-dir__row">
              <div className="gw-field">
                <label className="gw-label" htmlFor={`${id}-desde`}>
                  Contrato desde
                </label>
                <input id={`${id}-desde`} type="date" className="gw-input" value={values.contratoDesde ?? ''} onChange={(event) => set('contratoDesde', event.target.value === '' ? null : event.target.value)} />
              </div>
              {field('contratoHasta', 'Contrato hasta', (props) => (
                <input id={props.id} type="date" className="gw-input" value={values.contratoHasta ?? ''} aria-invalid={props.invalid} aria-describedby={props.describedBy} onChange={(event) => set('contratoHasta', event.target.value === '' ? null : event.target.value)} />
              ))}
            </div>
          </fieldset>
        )}

        <label className="gw-gest__check">
          <input type="checkbox" checked={values.activo} onChange={(event) => set('activo', event.target.checked)} />
          Activa: se le pueden asignar tareas y avisar
        </label>
      </form>
    </Modal>
  );
}
