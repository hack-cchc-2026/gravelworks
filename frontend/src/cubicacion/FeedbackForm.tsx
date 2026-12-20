import { useId, useState, type FormEvent } from 'react';
import { errorMessage } from '../api';
import type { CreateFeedbackInput, CubicacionItem, FeedbackAction } from '../api/cubicacion';
import { parseQuantity, UNITS, unitLabel } from './format';
import { Modal } from '../gestion/Modal';
import { useCreateFeedback } from './queries';

/** What the reviewer wants to say about a partida, in plain words. Each one maps to one API action. */
type Intent = 'change_quantity' | 'missing_data' | 'note' | 'other';
type OtherAction = Extract<FeedbackAction, 'edit_scope' | 'accept' | 'reject'>;

const INTENTS: Record<Intent, { title: string; help: string; action: FeedbackAction }> = {
  change_quantity: {
    title: 'Cambiar la cantidad',
    help: 'Tienes una cifra mejor fundada. Pon la cantidad, la unidad y por qué cambia.',
    action: 'edit_quantity',
  },
  missing_data: {
    title: 'Falta un dato para calcular',
    help: 'Indica qué dato le falta al agente. Lo buscará en los planos y documentos; si no lo encuentra, la partida queda pendiente y te lo dirá.',
    action: 'request_evidence',
  },
  note: {
    title: 'Dejar una nota',
    help: 'Contexto para el agente. No cambia la partida por sí sola.',
    action: 'add_note',
  },
  other: {
    title: 'Otra corrección',
    help: 'Cambiar el alcance, aceptar la partida tal como está o rechazarla.',
    action: 'edit_scope',
  },
};

const OTHER_ACTIONS: Record<OtherAction, string> = {
  edit_scope: 'Cambiar el alcance',
  accept: 'Aceptar tal como está',
  reject: 'Rechazar la partida',
};

const SAVED_TEXT = 'Corrección guardada. Queda en el historial de la partida hasta que la envíes en una revisión nueva.';

type Problems = Partial<Record<'quantity' | 'unit' | 'missing' | 'scope' | 'rationale', string>>;

export function FeedbackForm({
  projectId,
  revisionId,
  item,
  actions = ['edit_quantity', 'edit_scope', 'accept', 'reject', 'add_note', 'request_evidence'],
  savedText = SAVED_TEXT,
}: {
  projectId: string;
  revisionId: string;
  item: CubicacionItem;
  /** The API actions offered here. The first one that maps to an intent is chosen. */
  actions?: readonly FeedbackAction[];
  /** What a saved correction says next. */
  savedText?: string;
}) {
  const create = useCreateFeedback(projectId, revisionId);
  const ids = useId();
  const [open, setOpen] = useState(false);
  const offered = (Object.keys(INTENTS) as Intent[]).filter((key) => key === 'other' || actions.includes(INTENTS[key].action));
  const [intent, setIntent] = useState<Intent>(offered[0] ?? 'other');
  const [otherAction, setOtherAction] = useState<OtherAction>('edit_scope');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState(item.unit ?? '');
  const [missing, setMissing] = useState('');
  const [where, setWhere] = useState('');
  const [scope, setScope] = useState(item.scope ?? '');
  const [rationale, setRationale] = useState('');
  const [problems, setProblems] = useState<Problems>({});
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const action: FeedbackAction = intent === 'other' ? otherAction : INTENTS[intent].action;
  const target = { type: 'item' as const, id: item.id };
  const shown = (key: Intent) => key === 'other' || actions.includes(INTENTS[key].action);

  function build(): CreateFeedbackInput | Problems {
    const found: Problems = {};
    const why = rationale.trim();
    if (action === 'edit_quantity') {
      const value = parseQuantity(quantity);
      if (value === null) found.quantity = 'Escribe una cantidad, por ejemplo 166 o 166,5.';
      if (!unit) found.unit = 'Elige la unidad.';
      if (!why) found.rationale = 'Escribe por qué cambia la cantidad.';
      if (Object.keys(found).length > 0 || value === null) return found;
      return { target, action, corrected_quantity: value, corrected_unit: unit, rationale: why };
    }
    if (action === 'request_evidence') {
      const dato = missing.trim();
      if (!dato) found.missing = 'Escribe qué dato falta para calcular.';
      if (Object.keys(found).length > 0) return found;
      const donde = where.trim();
      return { target, action, rationale: `Falta: ${dato}.${donde ? ` Podría estar en: ${donde}.` : ''}` };
    }
    if (action === 'add_note' && !why) found.rationale = 'Escribe la nota.';
    if (action === 'edit_scope' && !scope.trim()) found.scope = 'Escribe el alcance.';
    if (action === 'reject' && !why) found.rationale = 'Escribe por qué se rechaza.';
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
      setMissing('');
      setWhere('');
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
    problems[field] ? { 'aria-invalid': true as const, 'aria-describedby': `${ids}-${field}-error` } : {};
  const error = (field: keyof Problems) =>
    problems[field] ? (
      <p id={`${ids}-${field}-error`} className="gw-field-error">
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
              <button type="submit" form={ids} className="gw-btn gw-btn--primary" disabled={create.isPending} aria-busy={create.isPending}>
                Guardar
              </button>
            </>
          }
        >
          <form id={ids} className="gw-cub__dialog-form" onSubmit={submit} aria-label="Corregir la partida" noValidate>
      <fieldset className="gw-cub__intents">
        <legend className="gw-label">¿Qué quieres decir?</legend>
        {(Object.keys(INTENTS) as Intent[]).filter(shown).map((key) => (
          <label key={key} className={`gw-cub__intent${intent === key ? ' gw-cub__intent--on' : ''}`}>
            <input type="radio" name={`${ids}-intent`} checked={intent === key} onChange={() => setIntent(key)} />
            <span>
              <strong>{INTENTS[key].title}</strong>
              {intent === key && <span className="gw-muted gw-wrap">{INTENTS[key].help}</span>}
            </span>
          </label>
        ))}
      </fieldset>

      {intent === 'change_quantity' && (
        <div className="gw-cub__pair">
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${ids}-quantity`}>
              Cantidad nueva
            </label>
            <input id={`${ids}-quantity`} className="gw-input gw-input--num" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} {...invalid('quantity')} />
            {error('quantity')}
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${ids}-unit`}>
              Unidad
            </label>
            <select id={`${ids}-unit`} className="gw-select" value={unit} onChange={(event) => setUnit(event.target.value)} {...invalid('unit')}>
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

      {intent === 'missing_data' && (
        <>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${ids}-missing`}>
              ¿Qué dato falta?
            </label>
            <input id={`${ids}-missing`} className="gw-input" value={missing} onChange={(event) => setMissing(event.target.value)} placeholder="Por ejemplo: número de departamentos por piso" {...invalid('missing')} />
            {error('missing')}
          </div>
          <div className="gw-field">
            <label className="gw-label" htmlFor={`${ids}-where`}>
              ¿Dónde podría estar? <span className="gw-muted">(opcional)</span>
            </label>
            <input id={`${ids}-where`} className="gw-input" value={where} onChange={(event) => setWhere(event.target.value)} placeholder="Por ejemplo: planta tipo, memoria de arquitectura" />
          </div>
        </>
      )}

      {intent === 'other' && (
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${ids}-other`}>
            Tipo de corrección
          </label>
          <select id={`${ids}-other`} className="gw-select" value={otherAction} onChange={(event) => setOtherAction(event.target.value as OtherAction)}>
            {(Object.keys(OTHER_ACTIONS) as OtherAction[]).map((option) => (
              <option key={option} value={option}>
                {OTHER_ACTIONS[option]}
              </option>
            ))}
          </select>
        </div>
      )}
      {intent === 'other' && otherAction === 'edit_scope' && (
        <div className="gw-field">
          <label className="gw-label" htmlFor={`${ids}-scope`}>
            Alcance corregido
          </label>
          <textarea id={`${ids}-scope`} className="gw-textarea" value={scope} onChange={(event) => setScope(event.target.value)} {...invalid('scope')} />
          {error('scope')}
        </div>
      )}

      <div className="gw-field">
        <label className="gw-label" htmlFor={`${ids}-rationale`}>
          {action === 'add_note' ? 'Nota' : action === 'reject' ? 'Por qué se rechaza' : action === 'accept' ? 'Comentario (opcional)' : 'Por qué'}
        </label>
        <textarea id={`${ids}-rationale`} className="gw-textarea" value={rationale} onChange={(event) => setRationale(event.target.value)} {...invalid('rationale')} />
        {error('rationale')}
      </div>

    </form>
          {notice?.tone === 'error' && (
            <p className="gw-field-error" role="alert">
              {notice.text}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
