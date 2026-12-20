import { Plus, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { Condition } from '../../api/types';
import { DIMENSION_FIELDS, KIND_LABEL, type DimensionColumn } from '../../conditions/catalog';
import { DimensionInput } from '../../conditions/DimensionInput';
import { Modal } from '../../gestion/Modal';
import type { LengthUnit } from '../../conditions/dimensions';
import type { Consulta } from '../list';
import { consultaLabel, formatDimension, today } from './format';
import type { Cambio, NewAclaracion, Origen } from './store';

/** The dimensions an aclaración can change in a partida of each kind, with the name that kind gives them. */
function fieldsOf(condition: Condition) {
  return DIMENSION_FIELDS[condition.kind].filter((field) => field.column !== 'drop_run_in');
}

type Row = {
  key: number;
  conditionId: string;
  /** A dimension column, or `revisar` for the note "Revisar medición". */
  field: DimensionColumn | 'revisar';
  /** Inches; `null` empty, `NaN` while the text is not a number. */
  to: number | null;
};

type Errors = { reference?: string; date?: string; text?: string; rows: Record<number, string> };

type Props = {
  conditions: readonly Condition[];
  /** Whether the partidas are still loading. */
  loading: boolean;
  consultas: readonly Consulta[];
  /** References already registered, to not register the same answer twice. */
  references: readonly string[];
  unit: LengthUnit;
  onSave: (input: NewAclaracion) => void;
  onCancel: () => void;
};

/**
 * The dialog to register an aclaración: the answer, where it comes from and which partidas it changes. Save and
 * cancel sit at the foot of the dialog, outside the form; Save submits it through `form`.
 */
export function AclaracionForm({ conditions, loading, consultas, references, unit, onSave, onCancel }: Props) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const nextKey = useRef(1);
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(() => today());
  const [origin, setOrigin] = useState<Origen>('propia');
  const [queryId, setQueryId] = useState('');
  const [stillOpen, setStillOpen] = useState(false);
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [errors, setErrors] = useState<Errors | null>(null);

  // After a failed save, focus goes to the first field that needs attention.
  useEffect(() => {
    if (errors) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const byId = new Map(conditions.map((condition) => [condition.id, condition]));
  const isOwn = origin === 'propia';

  function updateRow(key: number, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function chooseCondition(key: number, conditionId: string) {
    const condition = byId.get(conditionId);
    updateRow(key, { conditionId, field: condition ? (fieldsOf(condition)[0]?.column ?? 'revisar') : 'revisar', to: null });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Errors = { rows: {} };
    const cleanReference = reference.trim();
    if (cleanReference === '') found.reference = 'Escribe el número o la referencia de la respuesta.';
    else if (references.some((other) => other.trim().toLowerCase() === cleanReference.toLowerCase())) {
      found.reference = 'Ya registraste una aclaración con esa referencia.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) found.date = 'Elige la fecha de la respuesta.';
    if (text.trim() === '') found.text = 'Pega el texto de la respuesta.';

    const links = rows.flatMap((row) => {
      const condition = byId.get(row.conditionId);
      if (!condition) {
        found.rows[row.key] = 'Elige una partida.';
        return [];
      }
      let cambio: Cambio;
      if (row.field === 'revisar') cambio = { kind: 'revisar' };
      else if (row.to === null || !Number.isFinite(row.to) || row.to <= 0) {
        found.rows[row.key] = 'Escribe el valor nuevo, mayor que cero.';
        return [];
      } else cambio = { kind: 'dimension', column: row.field, to: row.to };
      return [{ conditionId: condition.id, conditionName: condition.name, cambio, applied: null }];
    });

    if (found.reference || found.date || found.text || Object.keys(found.rows).length > 0) {
      setErrors(found);
      return;
    }

    const answered = isOwn ? consultas.find((item) => item.id === queryId) : undefined;
    onSave({
      reference: cleanReference,
      date,
      text: text.trim(),
      origin,
      queryId: answered ? answered.id : null,
      queryLabel: answered ? consultaLabel(answered) : null,
      stillOpen: answered ? stillOpen : false,
      links,
    });
  }

  return (
    <Modal
      title="Registrar aclaración"
      wide
      onClose={onCancel}
      foot={
        <>
          <button type="button" className="gw-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" form={`${id}-form`} className="gw-btn gw-btn--primary">
            Guardar aclaración
          </button>
        </>
      }
    >
      <form id={`${id}-form`} ref={formRef} className="gw-acl__form" aria-label="Registrar aclaración" onSubmit={submit} noValidate>
        <div className="gw-acl__grid">
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-ref`}>
              Número o referencia
            </label>
            <input
              id={`${id}-ref`}
              className={errors?.reference ? 'gw-input gw-input--error' : 'gw-input'}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="Por ejemplo: 14"
              autoComplete="off"
              aria-invalid={errors?.reference ? true : undefined}
              aria-describedby={errors?.reference ? `${id}-ref-error` : undefined}
            />
            {errors?.reference && (
              <p className="gw-field-error" id={`${id}-ref-error`}>
                {errors.reference}
              </p>
            )}
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-date`}>
              Fecha de la respuesta
            </label>
            <input
              id={`${id}-date`}
              type="date"
              className={errors?.date ? 'gw-input gw-input--error' : 'gw-input'}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              aria-invalid={errors?.date ? true : undefined}
              aria-describedby={errors?.date ? `${id}-date-error` : undefined}
            />
            {errors?.date && (
              <p className="gw-field-error" id={`${id}-date-error`}>
                {errors.date}
              </p>
            )}
          </div>
        </div>

        <fieldset className="gw-acl__origin">
          <legend className="gw-label">De dónde viene la pregunta</legend>
          <label className="gw-acl__radio">
            <input type="radio" name={`${id}-origin`} checked={isOwn} onChange={() => setOrigin('propia')} />
            Consulta propia
          </label>
          <label className="gw-acl__radio">
            <input type="radio" name={`${id}-origin`} checked={!isOwn} onChange={() => setOrigin('otro')} />
            Otro proponente
          </label>
        </fieldset>

        {isOwn && (
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${id}-query`}>
              Consulta que responde
            </label>
            <select id={`${id}-query`} className="gw-select" value={queryId} onChange={(event) => setQueryId(event.target.value)}>
              <option value="">Ninguna de la lista</option>
              {consultas.map((item) => (
                <option key={item.id} value={item.id}>
                  {consultaLabel(item)}
                </option>
              ))}
            </select>
            {queryId !== '' && (
              <label className="gw-acl__check">
                <input type="checkbox" checked={stillOpen} onChange={(event) => setStillOpen(event.target.checked)} />
                Todavía falta una definición
              </label>
            )}
          </div>
        )}

        <div className="gw-field">
          <label className="gw-label" htmlFor={`${id}-text`}>
            Texto de la respuesta
          </label>
          <textarea
            id={`${id}-text`}
            className={errors?.text ? 'gw-textarea gw-input--error' : 'gw-textarea'}
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Pega aquí la respuesta oficial del mandante."
            aria-invalid={errors?.text ? true : undefined}
            aria-describedby={errors?.text ? `${id}-text-error` : undefined}
          />
          {errors?.text && (
            <p className="gw-field-error" id={`${id}-text-error`}>
              {errors.text}
            </p>
          )}
        </div>

        <div className="gw-acl__links">
          <span className="gw-label">Partidas que cambian</span>
          {rows.map((row, index) => {
            const condition = byId.get(row.conditionId);
            const error = errors?.rows[row.key];
            const fields = condition ? fieldsOf(condition) : [];
            return (
              <div key={row.key} className="gw-acl__row" role="group" aria-label={`Partida afectada ${index + 1}`}>
                <div className="gw-field">
                  <label className="gw-label" htmlFor={`${id}-c${row.key}`}>
                    Partida
                  </label>
                  <select
                    id={`${id}-c${row.key}`}
                    className="gw-select"
                    value={row.conditionId}
                    onChange={(event) => chooseCondition(row.key, event.target.value)}
                    aria-invalid={error && !condition ? true : undefined}
                  >
                    <option value="">{loading ? 'Cargando las partidas' : 'Elige una partida'}</option>
                    {conditions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({KIND_LABEL[item.kind]})
                      </option>
                    ))}
                  </select>
                </div>
                {condition && (
                  <>
                    <div className="gw-field">
                      <label className="gw-label" htmlFor={`${id}-f${row.key}`}>
                        Qué cambia
                      </label>
                      <select
                        id={`${id}-f${row.key}`}
                        className="gw-select"
                        value={row.field}
                        onChange={(event) => updateRow(row.key, { field: event.target.value as Row['field'], to: null })}
                      >
                        {fields.map((field) => (
                          <option key={field.column} value={field.column}>
                            {field.label} (hoy {formatDimension(condition[field.column], unit)})
                          </option>
                        ))}
                        <option value="revisar">Revisar medición</option>
                      </select>
                    </div>
                    {row.field !== 'revisar' ? (
                      <DimensionInput
                        key={`${unit}:${row.conditionId}:${row.field}`}
                        label="Valor nuevo"
                        unit={unit}
                        value={null}
                        error={error}
                        onChange={(inches) => updateRow(row.key, { to: inches })}
                      />
                    ) : (
                      <p className="gw-muted gw-acl__note">La partida queda con la nota «Revisar medición»: el dibujo cambió y hay que medir de nuevo.</p>
                    )}
                  </>
                )}
                {error && !condition && <p className="gw-field-error">{error}</p>}
                <button
                  type="button"
                  className="gw-btn gw-btn--text gw-acl__remove"
                  onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                  aria-label={`Quitar la partida afectada ${index + 1}`}
                >
                  <X aria-hidden="true" />
                  Quitar
                </button>
              </div>
            );
          })}
          <div>
            <button
              type="button"
              className="gw-btn"
              onClick={() => setRows((current) => [...current, { key: nextKey.current++, conditionId: '', field: 'revisar', to: null }])}
              disabled={conditions.length === 0}
            >
              <Plus aria-hidden="true" />
              Agregar partida
            </button>
            {conditions.length === 0 && !loading && <span className="gw-muted gw-acl__hint"> Primero crea partidas en una hoja.</span>}
          </div>
        </div>
      </form>
    </Modal>
  );
}
