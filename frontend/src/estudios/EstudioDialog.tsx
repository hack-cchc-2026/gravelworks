import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { ESTADO_LABEL, ESTADOS, isEstado, type Estado } from '../cartera/store';
import type { Day } from '../gestion/dates';
import { Modal } from '../gestion/Modal';
import { documentosDe, REVISAR_OGUC, type DocumentoPermiso } from './permisos';
import type { Estudio } from './store';
import { isLicitacion, isPermiso, isTipo, TIPO_LABEL, TIPOS, type TipoOSinDefinir } from './tipos';

export type EstudioValues = Pick<Estudio, 'tipo' | 'mandante' | 'cierre' | 'dom' | 'numeroIngreso' | 'fechaIngreso' | 'documentos'> & { estado: Estado };

type Props = {
  inicial: EstudioValues;
  /** The cierre of the tender in Gestión: when it has one, it is the cierre and cannot be written here. */
  cierreGestion: Day | null;
  onSave: (values: EstudioValues) => void;
  onClose: () => void;
};

const newDocId = () => `doc:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function TextField({ label, value, onChange, hint }: { label: string; value: string; onChange: (value: string) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="gw-input"
        value={value}
        maxLength={120}
        autoComplete="off"
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && (
        <p id={`${id}-hint`} className="gw-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

function DayField({
  label,
  value,
  onChange,
  disabled = false,
  hint,
}: {
  label: string;
  value: Day | null;
  onChange: (value: Day | null) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="date"
        className="gw-input"
        value={value ?? ''}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value === '' ? null : (event.target.value as Day))}
      />
      {hint && (
        <p id={`${id}-hint`} className="gw-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Type, mandante, state and dates of a study; for a permit, also its file with the municipality and the list of documents. */
export function EstudioDialog({ inicial, cierreGestion, onSave, onClose }: Props) {
  const id = useId();
  const [values, setValues] = useState<EstudioValues>(inicial);
  const set = <K extends keyof EstudioValues>(key: K, value: EstudioValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const permiso = isPermiso(values.tipo);
  const delGestion = isLicitacion(values.tipo) && cierreGestion !== null;
  const lista = documentosDe(values.tipo, values.documentos);

  const editarLista = (change: (items: readonly DocumentoPermiso[]) => DocumentoPermiso[]) => set('documentos', change(lista));

  function submit(event: FormEvent) {
    event.preventDefault();
    const documentos = values.documentos
      ? values.documentos.map((item) => ({ ...item, nombre: item.nombre.trim() })).filter((item) => item.nombre !== '')
      : null;
    onSave({
      ...values,
      mandante: values.mandante.trim(),
      dom: values.dom.trim(),
      numeroIngreso: values.numeroIngreso.trim(),
      documentos,
    });
  }

  return (
    <Modal
      title="Tipo y estado del estudio"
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
      <form id={id} className="gw-estudio__form" onSubmit={submit}>
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-tipo`}>
            Tipo de estudio
          </label>
          <select
            id={`${id}-tipo`}
            className="gw-select"
            value={values.tipo}
            onChange={(event) => set('tipo', isTipo(event.target.value) ? event.target.value : ('sin-definir' satisfies TipoOSinDefinir))}
          >
            <option value="sin-definir">{TIPO_LABEL['sin-definir']}</option>
            {TIPOS.map((tipo) => (
              <option key={tipo} value={tipo}>
                {TIPO_LABEL[tipo]}
              </option>
            ))}
          </select>
        </div>
        <TextField label="Mandante" value={values.mandante} onChange={(value) => set('mandante', value)} />
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-estado`}>
            Estado
          </label>
          <select
            id={`${id}-estado`}
            className="gw-select"
            value={values.estado}
            onChange={(event) => set('estado', isEstado(event.target.value) ? event.target.value : values.estado)}
          >
            {ESTADOS.map((estado) => (
              <option key={estado} value={estado}>
                {ESTADO_LABEL[estado]}
              </option>
            ))}
          </select>
        </div>
        <DayField
          label={permiso ? 'Vencimiento o plazo de respuesta' : 'Cierre'}
          value={delGestion ? cierreGestion : values.cierre}
          disabled={delGestion}
          hint={delGestion ? 'Viene de las fechas clave de Gestión: cámbiala allá.' : undefined}
          onChange={(value) => set('cierre', value)}
        />

        {permiso && (
          <>
            <TextField label="DOM o municipalidad" value={values.dom} onChange={(value) => set('dom', value)} />
            <TextField label="Número de ingreso" value={values.numeroIngreso} onChange={(value) => set('numeroIngreso', value)} />
            <DayField label="Fecha de ingreso" value={values.fechaIngreso} onChange={(value) => set('fechaIngreso', value)} />

            <fieldset className="gw-field gw-estudio__editor-box">
              <legend className="gw-label">Documentos del permiso</legend>
              <p className="gw-muted">
                Parte de la lista tipo de {TIPO_LABEL[values.tipo as keyof typeof TIPO_LABEL].toLowerCase()}; cámbiala si tu expediente pide otra cosa.
              </p>
              <ul className="gw-estudio__editor">
                {lista.map((item, index) => (
                  <li key={item.id}>
                    <input
                      className="gw-input"
                      aria-label={`Documento ${index + 1}`}
                      value={item.nombre}
                      maxLength={160}
                      onChange={(event) =>
                        editarLista((items) => items.map((other) => (other.id === item.id ? { ...other, nombre: event.target.value } : other)))
                      }
                    />
                    <button
                      type="button"
                      className="gw-icon-btn gw-icon-btn--sm"
                      aria-label={`Quitar ${item.nombre || `documento ${index + 1}`}`}
                      onClick={() => editarLista((items) => items.filter((other) => other.id !== item.id))}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="gw-inline-form__actions">
                <button
                  type="button"
                  className="gw-btn gw-btn--text"
                  onClick={() => editarLista((items) => [...items, { id: newDocId(), nombre: '', revisar: false }])}
                >
                  <Plus aria-hidden="true" />
                  Agregar documento
                </button>
                <button type="button" className="gw-btn gw-btn--text" disabled={values.documentos === null} onClick={() => set('documentos', null)}>
                  <RotateCcw aria-hidden="true" />
                  Volver a la lista tipo
                </button>
              </div>
              {lista.some((item) => item.revisar) && <p className="gw-muted">Los documentos con nombre genérico dicen «{REVISAR_OGUC}».</p>}
            </fieldset>
          </>
        )}
      </form>
    </Modal>
  );
}
