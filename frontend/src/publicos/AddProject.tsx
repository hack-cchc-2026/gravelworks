import { ExternalLink } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { CODE_PATTERN, lookupTender, normalizeCode, type LookupResult } from './mercadoPublico';
import { ProjectForm } from './ProjectForm';
import { EMPTY_VALUES, fichaUrl, todayIso, valuesOf, type FormBase, type FormValues, type PublicProject } from './model';

type Lookup = (code: string) => Promise<LookupResult>;

type Step = { name: 'code' } | { name: 'form'; values: FormValues; base: FormBase; notice?: string; ficha?: string };

const NO_BASE: FormBase = { id: '' };

type Props = {
  /** The codes already in the list: a tender is added once. */
  existingCodes: readonly string[];
  /** Replaceable in tests so they never reach the network. */
  lookup?: Lookup;
  onAdd: (project: Omit<PublicProject, 'id'>) => void;
  onClose: () => void;
};

/** «Agregar por código»: tries Mercado Público and, if it cannot, opens the form to fill in by hand. */
export function AddProject({ existingCodes, lookup = lookupTender, onAdd, onClose }: Props) {
  const uid = useId();
  const [step, setStep] = useState<Step>({ name: 'code' });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  async function search(event: FormEvent) {
    event.preventDefault();
    if (searching) return;
    const normal = normalizeCode(code);
    if (!CODE_PATTERN.test(normal)) {
      setError('El código se ve así: 2405-109-LP26.');
      return;
    }
    if (existingCodes.includes(normal)) {
      setError('Ese código ya está en la lista.');
      return;
    }
    setError(null);
    setSearching(true);
    const result = await lookup(normal);
    setSearching(false);

    if (result.ok) {
      const { data } = result;
      setStep({
        name: 'form',
        values: valuesOf({ id: '', ...data, code: data.code ?? normal }),
        base: { id: '', tenderStage: data.tenderStage, fetchedAt: todayIso(), currency: data.currency },
        notice: 'Estos datos vienen de Mercado Público. Revisa la etapa y, si ya hay obra, cámbiala a En construcción y escribe el avance.',
        ficha: fichaUrl(normal),
      });
      return;
    }
    const notice =
      result.reason === 'not_found'
        ? 'Mercado Público no tiene una licitación con ese código. Revisa el código o completa los campos a mano.'
        : 'No pudimos consultar Mercado Público ahora. Completa los campos a mano; en la ficha puedes ver los datos de la licitación.';
    setStep({ name: 'form', values: { ...EMPTY_VALUES, code: normal }, base: NO_BASE, notice, ficha: fichaUrl(normal) });
  }

  if (step.name === 'form') {
    return (
      <ProjectForm
        title="Agregar proyecto público"
        initial={step.values}
        base={step.base}
        notice={
          <span>
            {step.notice}
            {step.ficha && (
              <>
                {' '}
                <a href={step.ficha} target="_blank" rel="noopener noreferrer" className="gw-pub__link">
                  Ver la ficha en Mercado Público
                  <ExternalLink aria-hidden="true" />
                </a>
              </>
            )}
          </span>
        }
        onSave={({ id: _id, ...project }) => {
          onAdd(project);
          onClose();
        }}
        onCancel={onClose}
      />
    );
  }

  return (
    <form className="gw-card gw-inline-form" onSubmit={search} aria-label="Agregar por código">
      <div className="gw-field">
        <label className="gw-label" htmlFor={`${uid}-code`}>
          Código de licitación
        </label>
        <input
          id={`${uid}-code`}
          className={`gw-input${error ? ' gw-input--error' : ''}`}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Ej.: 2405-109-LP26"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${uid}-error` : `${uid}-hint`}
          autoComplete="off"
          autoFocus
        />
        {error ? (
          <p className="gw-field-error" id={`${uid}-error`} role="alert">
            {error}
          </p>
        ) : (
          <p className="gw-hint" id={`${uid}-hint`}>
            Traemos el nombre, el organismo y el estado de la licitación desde Mercado Público.
          </p>
        )}
      </div>
      <div className="gw-inline-form__actions">
        <button type="button" className="gw-btn gw-btn--ghost" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="gw-btn" onClick={() => setStep({ name: 'form', values: EMPTY_VALUES, base: NO_BASE })}>
          Completar a mano
        </button>
        <button type="submit" className="gw-btn gw-btn--primary" disabled={searching}>
          {searching ? 'Buscando' : 'Buscar'}
        </button>
      </div>
    </form>
  );
}
