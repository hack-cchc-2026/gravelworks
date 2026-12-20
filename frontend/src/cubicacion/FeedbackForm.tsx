import { useId, useState, type FormEvent } from 'react';
import { errorMessage } from '../api';
import type { CreateFeedbackInput, CubicacionItem } from '../api/cubicacion';
import { ACTION_LABEL, parseQuantity, UNITS, unitLabel } from './format';
import { Modal } from '../gestion/Modal';
import { useCreateFeedback } from './queries';

/** What the estimator can say about a partida in this view (HU-21). */
const ACTIONS = ['edit_quantity', 'edit_scope', 'accept', 'reject', 'add_note'] as const;
type Action = (typeof ACTIONS)[number];

const SAVED_TEXT = 'Corrección guardada. Pide una revisión nueva para incorporarla.';

type Problems = Partial<Record<'quantity' | 'unit' | 'scope' | 'rationale', string>>;

export function FeedbackForm({
  projectId,
  revisionId,
  item,
  actions = ACTIONS,
  savedText = SAVED_TEXT,
}: {
  projectId: string;
  revisionId: string;
  item: CubicacionItem;
  /** The actions offered; the first is chosen. */
  actions?: readonly Action[];
  /** What a saved correction says next. */
  savedText?: string;
}) {
  const create = useCreateFeedback(projectId, revisionId);
  const ids = { form: useId(), action: useId(), quantity: useId(), unit: useId(), scope: useId(), rationale: useId() };
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<Action>(actions[0]);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState(item.unit ?? '');
  const [scope, setScope] = useState(item.scope ?? '');
  const [rationale, setRationale] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const rationaleRequired = action !== 'accept';
  const target = { type: 'item' as const, id: item.id };

  function build(): CreateFeedbackInput | Problems {
    const found: Problems = {};
    const why = rationale.trim();
    if (rationaleRequired && !why) found.rationale = action === 'add_note' ? 'Escribe la nota.' : 'Escribe el motivo.';
    if (action === 'edit_quantity') {
      const value = parseQuantity(quantity);
      if (value === null) found.quantity = 'Escribe una cantidad, por ejemplo 166 o 166,5.';
      if (!unit) found.unit = 'Elige la unidad.';
      if (Object.keys(found).length > 0 || value === null) return found;
      return { target, action, corrected_quantity: value, corrected_unit: unit, rationale: why };
    }
    if (action === 'edit_scope' && !scope.trim()) found.scope = 'Escribe el alcance.';
    if (Object.keys(found).length > 0) return found;
    if (action === 'edit_scope') return { target, action, corrected_scope: scope.trim(), rationale: why };
    return { target, action, rationale: why };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const input = build();
    if (!('action' in input)) {
      setProblems(input);
      setNotice(null);
      return;
    }
    setProblems({});
    try {
      await create.mutateAsync(input);
      setNotice({ tone: 'ok', text: savedText });
      setQuantity('');
      setRationale('');
      setOpen(false);
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) });
    }
  }

  function openForm() {
    setNotice(null);
    setProblems({});
    setOpen(true);
  }

  function close() {
    setProblems({});
    if (notice?.tone === 'error') setNotice(null);
    setOpen(false);
  }

  const invalid = (field: keyof Problems) =>
    problems[field] ? { 'aria-invalid': true as const, 'aria-describedby': `${ids[field]}-error` } : {};
  const error = (field: keyof Problems) =>
    problems[field] ? (
      <p id={`${ids[field]}-error`} className="gw-field-error">
        {problems[field]}
      </p>
    ) : null;

  return (
    <div className="gw-cub__block gw-cub__feedback">
      <button type="button" className="gw-btn gw-btn--sm gw-cub__dialog-open" aria-haspopup="dialog" onClick={openForm}>
        Corregir
      </button>
      {!open && notice?.tone === 'ok' && (
        <p className="gw-muted" role="status">
          {notice.text}
        </p>
      )}
      {open && (
        <Modal
          title="Corregir la partida"
          onClose={close}
          foot={
            <>
              <button type="button" className="gw-btn gw-btn--text" onClick={close}>
                Cancelar
              </button>
              <button type="submit" form={ids.form} className="gw-btn gw-btn--primary" disabled={create.isPending} aria-busy={create.isPending}>
                Guardar
              </button>
            </>
          }
        >
          <form id={ids.form} className="gw-cub__dialog-form" onSubmit={submit} aria-label="Corregir la partida" noValidate>
            <div className="gw-field">
              <label className="gw-label" htmlFor={ids.action}>
                Acción
              </label>
              <select id={ids.action} className="gw-select" value={action} onChange={(event) => setAction(event.target.value as Action)}>
                {actions.map((option) => (
                  <option key={option} value={option}>
                    {ACTION_LABEL[option]}
                  </option>
                ))}
              </select>
            </div>
            {action === 'edit_quantity' && (
              <div className="gw-cub__pair">
                <div className="gw-field">
                  <label className="gw-label" htmlFor={ids.quantity}>
                    Cantidad corregida
                  </label>
                  <input id={ids.quantity} className="gw-input gw-input--num" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} {...invalid('quantity')} />
                  {error('quantity')}
                </div>
                <div className="gw-field">
                  <label className="gw-label" htmlFor={ids.unit}>
                    Unidad
                  </label>
                  <select id={ids.unit} className="gw-select" value={unit} onChange={(event) => setUnit(event.target.value)} {...invalid('unit')}>
                    <option value="">Elige</option>
                    {UNITS.map((option) => (
                      <option key={option} value={option}>
                        {unitLabel(option)}
                      </option>
                    ))}
                  </select>
                  {error('unit')}
                </div>
              </div>
            )}
            {action === 'edit_scope' && (
              <div className="gw-field">
                <label className="gw-label" htmlFor={ids.scope}>
                  Alcance corregido
                </label>
                <textarea id={ids.scope} className="gw-textarea" value={scope} onChange={(event) => setScope(event.target.value)} {...invalid('scope')} />
                {error('scope')}
              </div>
            )}
            <div className="gw-field">
              <label className="gw-label" htmlFor={ids.rationale}>
                {action === 'add_note' ? 'Nota' : rationaleRequired ? 'Motivo' : 'Motivo (opcional)'}
              </label>
              <textarea id={ids.rationale} className="gw-textarea" value={rationale} onChange={(event) => setRationale(event.target.value)} {...invalid('rationale')} />
              {error('rationale')}
            </div>
            {notice?.tone === 'error' && (
              <p className="gw-field-error" role="alert">
                {notice.text}
              </p>
            )}
          </form>
        </Modal>
      )}
    </div>
  );
}
