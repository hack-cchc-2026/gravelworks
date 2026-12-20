import { useId, useState, type FormEvent } from 'react';
import type { CubicacionItem, FormulaInput } from '../api/cubicacion';
import { parseQuantity, unitLabel, variableRationale } from './format';
import { useCreateFeedback } from './queries';
import { errorMessage } from '../api';

/** G08: correct one variable of the formula with a reason. It is saved as feedback of the revision. */
export function VariableFeedback({ projectId, revisionId, item, input, onDone }: { projectId: string; revisionId: string; item: CubicacionItem; input: FormulaInput; onDone: () => void }) {
  const create = useCreateFeedback(projectId, revisionId);
  const ids = { value: useId(), reason: useId() };
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseQuantity(value);
    if (parsed === null) return setProblem('Escribe el valor corregido, por ejemplo 35 o 35,5.');
    if (!reason.trim()) return setProblem('Escribe el motivo.');
    setProblem(null);
    try {
      await create.mutateAsync({ target: { type: 'item', id: item.id }, action: 'add_note', rationale: variableRationale(input, parsed, input.unit, reason) });
      onDone();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form className="gw-cub__block gw-cub__feedback" onSubmit={submit} aria-label={`Corregir la variable ${input.name}`} noValidate>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.value}>
          Valor corregido ({unitLabel(input.unit)})
        </label>
        <input id={ids.value} className="gw-input gw-input--num" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} />
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.reason}>
          Motivo
        </label>
        <textarea id={ids.reason} className="gw-textarea" value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
      <div className="gw-cub__actions">
        <button type="submit" className="gw-btn gw-btn--primary gw-btn--sm" disabled={create.isPending} aria-busy={create.isPending}>
          Guardar corrección
        </button>
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
