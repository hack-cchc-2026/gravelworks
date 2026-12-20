import { type FormEvent, type ReactNode, useId, useState } from 'react';
import {
  STAGES,
  type FormBase,
  hasProgress,
  projectFromForm,
  todayIso,
  validate,
  type FormErrors,
  type FormValues,
  type PublicProject,
  type Stage,
} from './model';
import { Modal } from '../gestion/Modal';

type Props = {
  title: string;
  initial: FormValues;
  base: FormBase;
  /** What the person should know before filling in: where the data comes from, or why it is empty. */
  notice?: ReactNode;
  submitLabel?: string;
  onSave: (project: PublicProject) => void;
  onCancel: () => void;
};

/**
 * The fields of a public project, in a dialog. The stage and the progress of the work are always written here, by hand.
 * Esc, «Cerrar» and «Cancelar» call `onCancel`; the caller closes it on save.
 */
export function ProjectForm({ title, initial, base, notice, submitLabel = 'Guardar', onSave, onCancel }: Props) {
  const uid = useId();
  const [values, setValues] = useState<FormValues>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const id = (field: keyof FormValues) => `${uid}-${field}`;
  const formId = `${uid}-form`;

  function set<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function changeStage(stage: Stage) {
    // A finished work is at 100 %: offered, and still editable.
    setValues((current) => ({
      ...current,
      stage,
      progress: stage === 'terminado' && current.progress.trim() === '' ? '100' : current.progress,
    }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave(projectFromForm(values, base, todayIso()));
  }

  const field = (name: keyof FormValues, label: string, extra: { type?: string; inputMode?: 'numeric'; placeholder?: string; hint?: string } = {}) => {
    const error = name in errors ? errors[name as keyof FormErrors] : undefined;
    return (
      <div className="gw-field">
        <label className="gw-label" htmlFor={id(name)}>
          {label}
        </label>
        <input
          id={id(name)}
          className={`gw-input${error ? ' gw-input--error' : ''}`}
          type={extra.type ?? 'text'}
          inputMode={extra.inputMode}
          placeholder={extra.placeholder}
          value={values[name]}
          onChange={(event) => set(name, event.target.value as never)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id(name)}-error` : extra.hint ? `${id(name)}-hint` : undefined}
          autoComplete="off"
        />
        {extra.hint && !error && (
          <p className="gw-hint" id={`${id(name)}-hint`}>
            {extra.hint}
          </p>
        )}
        {error && (
          <p className="gw-field-error" id={`${id(name)}-error`} role="alert">
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <Modal
      title={title}
      wide
      onClose={onCancel}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" form={formId} className="gw-btn gw-btn--primary">
            {submitLabel}
          </button>
        </>
      }
    >
      <form id={formId} className="gw-pub__form" onSubmit={submit} aria-label={title} noValidate>
        {notice && <div className="gw-alert gw-alert--info gw-pub__notice">{notice}</div>}

        <div className="gw-pub__grid">
          <div className="gw-pub__wide">{field('name', 'Nombre del proyecto')}</div>
          {field('code', 'Código de licitación', { placeholder: 'Ej.: 2405-109-LP26' })}
          {field('organismo', 'Organismo')}
          {field('region', 'Región')}

          <div className="gw-field">
            <label className="gw-label" htmlFor={id('stage')}>
              Etapa
            </label>
            <select id={id('stage')} className="gw-select" value={values.stage} onChange={(event) => changeStage(event.target.value as Stage)}>
              {STAGES.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.label}
                </option>
              ))}
            </select>
          </div>

          {hasProgress(values.stage) && field('progress', 'Avance de obra (%)', { inputMode: 'numeric', placeholder: 'Ej.: 40', hint: 'Lo escribes tú: Mercado Público no informa el avance de la obra.' })}

          {field('closesAt', 'Fecha de cierre', { type: 'date' })}
          {field('awardedAt', 'Fecha de adjudicación', { type: 'date' })}
          {field('estimatedAmount', 'Monto estimado ($)', { inputMode: 'numeric', placeholder: 'Ej.: 150000000' })}
          {field('awardedAmount', 'Monto adjudicado ($)', { inputMode: 'numeric' })}
          {field('supplier', 'Proveedor adjudicado')}
        </div>
      </form>
    </Modal>
  );
}
