import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { errorMessage } from '../api';
import { parsePrice, priceToText } from '../itemizado/money';
import { formatItemQuantity, specText } from './format';
import { itemsFromOptions, useQuantityOptions } from './fromProject';
import { newId, type ItemPatch, type QuoteItem, type QuoteRequest } from './model';
import { ConfirmAction } from './ConfirmAction';

type ItemsPanelProps = {
  projectId: string;
  request: QuoteRequest;
  onAdd: (items: QuoteItem[]) => void;
  onChange: (itemId: string, patch: ItemPatch) => void;
  onRemove: (itemId: string) => void;
};

/** The items of a request: add by hand or from the quantities of the project, edit and remove them. */
export function ItemsPanel({ projectId, request, onAdd, onChange, onRemove }: ItemsPanelProps) {
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <div className="gw-cot__stack">
      <div className="gw-cot__toolbar">
        <button type="button" className="gw-btn" onClick={() => (setAdding((open) => !open), setPicking(false))} aria-expanded={adding}>
          <Plus aria-hidden="true" />
          Agregar ítem
        </button>
        <button type="button" className="gw-btn" onClick={() => (setPicking((open) => !open), setAdding(false))} aria-expanded={picking}>
          <Plus aria-hidden="true" />
          Agregar desde cantidades
        </button>
      </div>

      {adding && (
        <ItemForm
          title="Nuevo ítem"
          submitLabel="Agregar ítem"
          onSubmit={(values) => {
            onAdd([{ id: newId('item'), ...values, link: null }]);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {picking && <QuantityPicker projectId={projectId} request={request} onAdd={(items) => (onAdd(items), setPicking(false))} onCancel={() => setPicking(false)} />}

      {request.items.length === 0 && !adding && !picking ? (
        <div className="gw-card gw-empty gw-empty--compact">
          <div>
            <h2>La solicitud no tiene ítems</h2>
            <p className="gw-muted">Agrégalos a mano o desde las cantidades que mediste en el proyecto.</p>
          </div>
        </div>
      ) : (
        request.items.length > 0 && (
          <div className="gw-card gw-cot__table-card">
            <div className="gw-cot__scroll" role="region" aria-label="Tabla de ítems" tabIndex={0}>
              <table className="gw-cot__table">
                <thead>
                  <tr>
                    <th scope="col">Descripción</th>
                    <th scope="col">Especificación</th>
                    <th scope="col">Unidad</th>
                    <th scope="col" className="gw-cot__num">
                      Cantidad
                    </th>
                    <th scope="col">Partida</th>
                    <th scope="col">
                      <span className="gw-sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {request.items.map((item) =>
                    editingId === item.id ? (
                      <tr key={item.id}>
                        <td colSpan={6}>
                          <ItemForm
                            title={`Editar ${item.description}`}
                            submitLabel="Guardar cambios"
                            initial={item}
                            bare
                            onSubmit={(values) => {
                              onChange(item.id, values);
                              setEditingId(null);
                            }}
                            onCancel={() => setEditingId(null)}
                          />
                        </td>
                      </tr>
                    ) : (
                      <tr key={item.id}>
                        <th scope="row">{item.description}</th>
                        <td className={item.spec.trim() === '' ? 'gw-muted' : undefined}>{specText(item)}</td>
                        <td>{item.unit}</td>
                        <td className="gw-cot__num">{formatItemQuantity(item.quantity)}</td>
                        <td>{item.link ? <span>{item.link.partida}<span className="gw-muted"> · {item.link.kind}</span></span> : <span className="gw-muted">Sin enlace</span>}</td>
                        <td>
                          <div className="gw-cot__row-actions">
                            <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Editar ${item.description}`} onClick={() => setEditingId(item.id)}>
                              Editar
                            </button>
                            <ConfirmAction
                              triggerLabel="Quitar"
                              triggerAriaLabel={`Quitar ${item.description}`}
                              dialogLabel={`Quitar ${item.description}`}
                              message="¿Quitar este ítem? También se borran los precios que tiene."
                              confirmLabel="Quitar ítem"
                              onConfirm={() => onRemove(item.id)}
                            />
                          </div>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  );
}

type ItemValues = { description: string; spec: string; unit: string; quantity: number | null };

function ItemForm({ title, submitLabel, initial, bare, onSubmit, onCancel }: { title: string; submitLabel: string; initial?: QuoteItem; bare?: boolean; onSubmit: (values: ItemValues) => void; onCancel: () => void }) {
  const ids = { description: useId(), spec: useId(), unit: useId(), quantity: useId() };
  const [description, setDescription] = useState(initial?.description ?? '');
  const [spec, setSpec] = useState(initial?.spec ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [quantity, setQuantity] = useState(initial?.quantity != null ? priceToText(initial.quantity) : '');
  const [submitted, setSubmitted] = useState(false);

  const parsed = parsePrice(quantity);
  const quantityError = !parsed.ok || (parsed.value !== null && parsed.value <= 0) ? 'Escribe una cantidad mayor que 0, o déjala vacía.' : null;
  const descriptionError = description.trim() === '' ? 'Falta la descripción.' : null;
  const unitError = unit.trim() === '' ? 'Falta la unidad.' : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (descriptionError || unitError || quantityError || !parsed.ok) return;
    onSubmit({ description: description.trim(), spec: spec.trim(), unit: unit.trim(), quantity: parsed.value });
  }

  const err = (id: string, message: string | null, always = false) => ({
    'aria-invalid': message && (submitted || always) ? (true as const) : undefined,
    'aria-describedby': message && (submitted || always) ? `${id}-error` : undefined,
  });

  return (
    <form className={bare ? 'gw-cot__item-form' : 'gw-card gw-card--pad gw-cot__item-form'} onSubmit={submit} aria-label={title} noValidate>
      <div className="gw-field gw-cot__grow">
        <label className="gw-label" htmlFor={ids.description}>
          Descripción
        </label>
        <input id={ids.description} className="gw-input" value={description} onChange={(event) => setDescription(event.target.value)} {...err(ids.description, descriptionError)} />
        {submitted && descriptionError && (
          <p id={`${ids.description}-error`} className="gw-field-error">
            {descriptionError}
          </p>
        )}
      </div>
      <div className="gw-field gw-cot__grow">
        <label className="gw-label" htmlFor={ids.spec}>
          Especificación
        </label>
        <input id={ids.spec} className="gw-input" value={spec} placeholder="Marca, modelo o grado" onChange={(event) => setSpec(event.target.value)} />
        <p className="gw-hint">Si no la conoces, déjala vacía: dirá «Falta especificar».</p>
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.unit}>
          Unidad
        </label>
        <input id={ids.unit} className="gw-input" value={unit} placeholder="m², un, kg" onChange={(event) => setUnit(event.target.value)} {...err(ids.unit, unitError)} />
        {submitted && unitError && (
          <p id={`${ids.unit}-error`} className="gw-field-error">
            {unitError}
          </p>
        )}
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.quantity}>
          Cantidad
        </label>
        <input id={ids.quantity} className="gw-input gw-input--num" inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} {...err(ids.quantity, quantityError, true)} />
        {quantityError && (
          <p id={`${ids.quantity}-error`} className="gw-field-error">
            {quantityError}
          </p>
        )}
      </div>
      <div className="gw-cot__form-actions">
        <button type="button" className="gw-btn" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="gw-btn gw-btn--primary">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

/** The quantities measured in the project, to turn some of them into items. The ones already in the request are marked. */
function QuantityPicker({ projectId, request, onAdd, onCancel }: { projectId: string; request: QuoteRequest; onAdd: (items: QuoteItem[]) => void; onCancel: () => void }) {
  const { options, isLoading, error, refetch } = useQuantityOptions(projectId, true);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const taken = new Set(request.items.flatMap((item) => (item.link ? [`${item.link.conditionId}|${item.link.qkey}`] : [])));
  const available = options.filter((option) => !taken.has(option.key));

  function toggle(key: string) {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  }

  return (
    <section className="gw-card gw-card--pad gw-cot__picker" aria-label="Cantidades del proyecto">
      <h2>Cantidades del proyecto</h2>
      {error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(error)}</span>
          <button type="button" className="gw-btn gw-btn--sm" onClick={refetch}>
            Reintentar
          </button>
        </div>
      )}
      {isLoading && <span className="gw-skeleton gw-skeleton--text" role="status" aria-label="Cargando las cantidades" style={{ width: '40%' }} />}
      {!isLoading && error === null && options.length === 0 && <p className="gw-muted">El proyecto todavía no tiene partidas. Créalas y mide en el plano.</p>}
      {options.length > 0 && (
        <ul className="gw-cot__plain gw-cot__checks" aria-label="Cantidades disponibles">
          {options.map((option) => {
            const already = taken.has(option.key);
            const sameCondition = options.filter((other) => other.conditionId === option.conditionId).length > 1;
            return (
              <li key={option.key}>
                <label className="gw-cot__check">
                  <input type="checkbox" disabled={already} checked={already || selected.has(option.key)} onChange={() => toggle(option.key)} />
                  <span>
                    {option.partida}
                    {sameCondition ? `, ${option.quantityName}` : ''}
                    <span className="gw-muted">
                      {' '}
                      · {option.kindLabel} · {option.total === null ? 'Sin medir' : `${formatItemQuantity(option.total)} ${option.unit}`}
                      {already ? ' · Ya está en la solicitud' : ''}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <div className="gw-cot__form-actions">
        <button type="button" className="gw-btn" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className="gw-btn gw-btn--primary"
          disabled={selected.size === 0}
          onClick={() => onAdd(itemsFromOptions(available.filter((option) => selected.has(option.key)), options))}
        >
          Agregar seleccionados
        </button>
      </div>
    </section>
  );
}
