import { Plus } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { errorMessage } from '../api';
import { parsePrice, priceToText } from '../itemizado/money';
import { formatItemQuantity, specText } from './format';
import { hasLine, itemsFromMaterialLines, useMaterialLines } from './fromMaterialLines';
import { itemsFromOptions, useQuantityOptions } from './fromProject';
import { newId, rentalText, type ItemPatch, type QuoteItem, type QuoteRequest } from './model';
import { RentalItemForm } from './RentalItemForm';
import { RowActions } from './ConfirmAction';

type ItemsPanelProps = {
  projectId: string;
  request: QuoteRequest;
  onAdd: (items: QuoteItem[]) => void;
  onChange: (itemId: string, patch: ItemPatch) => void;
  onRemove: (itemId: string) => void;
};

/** The items of a request: add by hand or from the quantities of the project, edit and remove them. */
export function ItemsPanel({ projectId, request, onAdd, onChange, onRemove }: ItemsPanelProps) {
  const [panel, setPanel] = useState<'item' | 'quantities' | 'materials' | null>(null);
  const adding = panel === 'item';
  const picking = panel === 'quantities';
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <div className="gw-cot__stack">
      <div className="gw-cot__toolbar">
        <button type="button" className="gw-btn" onClick={() => setPanel(adding ? null : 'item')} aria-expanded={adding}>
          <Plus aria-hidden="true" />
          {request.kind === 'maquinaria' ? 'Agregar equipo' : 'Agregar ítem'}
        </button>
        <button type="button" className="gw-btn" onClick={() => setPanel(picking ? null : 'quantities')} aria-expanded={picking}>
          <Plus aria-hidden="true" />
          Agregar desde cantidades
        </button>
        {request.kind === 'materiales' && (
          <button type="button" className="gw-btn" onClick={() => setPanel(panel === 'materials' ? null : 'materials')} aria-expanded={panel === 'materials'}>
            <Plus aria-hidden="true" />
            Agregar desde materiales
          </button>
        )}
      </div>

      {adding && request.kind === 'maquinaria' && (
        <RentalItemForm
          title="Nuevo equipo"
          submitLabel="Agregar equipo"
          onSubmit={(values) => {
            onAdd([{ id: newId('item'), ...values, link: null }]);
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      )}

      {adding && request.kind !== 'maquinaria' && (
        <ItemForm
          title="Nuevo ítem"
          submitLabel="Agregar ítem"
          onSubmit={(values) => {
            onAdd([{ id: newId('item'), ...values, link: null }]);
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      )}

      {picking && (
        <QuantityPicker
          projectId={projectId}
          request={request}
          onAdd={(items) => {
            onAdd(items);
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      )}

      {panel === 'materials' && (
        <MaterialPicker
          projectId={projectId}
          request={request}
          onAdd={(items) => {
            onAdd(items);
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      )}

      {request.items.length === 0 && panel === null ? (
        <div className="gw-card gw-empty gw-empty--compact">
          <div>
            <h2>La solicitud no tiene ítems</h2>
            <p className="gw-muted">{request.kind === 'maquinaria' ? 'Agrega los equipos que necesitas arrendar, con su modalidad y plazo de uso.' : 'Agrégalos a mano o desde las cantidades que mediste en el proyecto.'}</p>
          </div>
        </div>
      ) : (
        request.items.length > 0 && (
          <div className="gw-card gw-cot__table-card">
            <div className="gw-cot__scroll" role="region" aria-label="Tabla de ítems" tabIndex={0}>
              <table className="gw-cot__table">
                <thead>
                  <tr>
                    <th scope="col">{request.kind === 'maquinaria' ? 'Equipo' : 'Descripción'}</th>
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
                          {item.rental ? (
                            <RentalItemForm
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
                          ) : (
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
                          )}
                        </td>
                      </tr>
                    ) : (
                      <tr key={item.id}>
                        <th scope="row">{item.description}</th>
                        <td className={item.spec.trim() === '' ? 'gw-muted' : undefined}>
                          {specText(item)}
                          {item.rental && <span className="gw-cot__col-sub">{rentalText(item.rental)}</span>}
                        </td>
                        <td>{item.unit}</td>
                        <td className="gw-cot__num">{formatItemQuantity(item.quantity)}</td>
                        <td>{item.link ? <span>{item.link.partida}<span className="gw-muted"> · {item.link.kind}</span></span> : <span className="gw-muted">Sin enlace</span>}</td>
                        <td>
                          <div className="gw-cot__row-actions">
                            <RowActions
                              name={item.description}
                              onEdit={() => setEditingId(item.id)}
                              removeLabel="Quitar"
                              removeMessage="¿Quitar este ítem? También se borran los precios que tiene."
                              removeConfirmLabel="Quitar ítem"
                              onRemove={() => onRemove(item.id)}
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

/** The materials list of the project (the Materiales tab), to turn some of its lines into items of a materials request. */
function MaterialPicker({ projectId, request, onAdd, onCancel }: { projectId: string; request: QuoteRequest; onAdd: (items: QuoteItem[]) => void; onCancel: () => void }) {
  const { lines, isLoading, error, refetch } = useMaterialLines(projectId);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  function toggle(key: string) {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  }

  return (
    <section className="gw-card gw-card--pad gw-cot__picker" aria-label="Materiales del proyecto">
      <h2>Materiales del proyecto</h2>
      {error !== null && (
        <div className="gw-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="gw-btn gw-btn--sm" onClick={refetch}>
            Reintentar
          </button>
        </div>
      )}
      {isLoading && <span className="gw-skeleton gw-skeleton--text" role="status" aria-label="Cargando los materiales" style={{ width: '40%' }} />}
      {!isLoading && error === null && lines.length === 0 && <p className="gw-muted">El proyecto todavía no declara materiales. Agrégalos en la pestaña Materiales.</p>}
      {lines.length > 0 && (
        <ul className="gw-cot__plain gw-cot__checks" aria-label="Materiales disponibles">
          {lines.map((line) => {
            const already = hasLine(request.items, line);
            return (
              <li key={line.key}>
                <label className="gw-cot__check">
                  <input type="checkbox" disabled={already} checked={already || selected.has(line.key)} onChange={() => toggle(line.key)} />
                  <span>
                    {line.material}
                    <span className="gw-muted">
                      {' '}
                      · {line.specification} · {line.total === null ? 'Sin medir' : `${formatItemQuantity(line.total)} ${line.unit}`}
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
          onClick={() => onAdd(itemsFromMaterialLines(lines.filter((line) => selected.has(line.key) && !hasLine(request.items, line))))}
        >
          Agregar seleccionados
        </button>
      </div>
    </section>
  );
}
