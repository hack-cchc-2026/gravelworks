import { ClipboardList, Plus } from 'lucide-react';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { formatMoney } from '../itemizado/money';
import { usePrices } from '../itemizado/prices';
import { ProjectActions, ProjectNote } from '../project/ProjectLayout';
import { BoardPanel } from './BoardPanel';
import { ComparisonPanel } from './ComparisonPanel';
import { AlertasCondiciones, TiposDeCambioDeHoy } from './condiciones/AlertasCondiciones';
import { contextoDeAlertas, descartar, monedasConValor, setTipoDeCambio, useAjustes } from './condiciones/ajustes';
import { alertasDeCondiciones } from './condiciones/alertas';
import { RowActions } from './ConfirmAction';
import './cotizaciones.css';
import { InviteesPanel } from './InviteesPanel';
import { ItemsPanel } from './ItemsPanel';
import { PricesPanel } from './PricesPanel';
import { RequestForm, type RequestFormValues } from './RequestForm';
import { ClampText } from '../ui/ClampText';
import { daysLeftText, progressText, summarizeRequest } from './board';
import { formatDay, todayOf } from './dates';
import {
  REQUEST_KIND_LABEL,
  addInvitee,
  addItems,
  addRequest,
  newId,
  removeInvitee,
  removeItem,
  removeRequest,
  setPrice as setQuotePrice,
  updateInvitee,
  updateItem,
  updateRequest,
  type QuoteRequest,
} from './model';
import { useCotizaciones } from './store';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useCotizacionesView } from '../assistant/views/cotizaciones';

type Section = 'tablero' | 'items' | 'invitados' | 'precios' | 'comparativo';
type Mode = { name: 'view' } | { name: 'new' } | { name: 'edit'; requestId: string };

/**
 * Quotes of the project. After measuring, the proposals team asks procurement for materials and contractors for whole
 * specialties, and here it follows who answered and what is still missing before the deadline. What is missing is never
 * turned into zero: it says «Sin precio» or «Falta especificar». A price only goes to the itemizado after being confirmed.
 */
export function CotizacionesScreen() {
  const { projectId = '' } = useParams();
  const { requests, update } = useCotizaciones(projectId);
  const { prices, currency, setPrice } = usePrices(projectId);
  // The cronograma of Gestión links here with ?solicitud=<id>.
  const [params] = useSearchParams();
  const [selectedId, setSelectedId] = useState<string | null>(() => params.get('solicitud'));
  const ajustes = useAjustes(projectId);
  const [section, setSection] = useState<Section>('tablero');
  const [mode, setMode] = useState<Mode>({ name: 'view' });
  const [notice, setNotice] = useState<string | null>(null);
  useViewAgent(useCotizacionesView(projectId, { crearSolicitud: () => setMode({ name: 'new' }) }));

  const today = todayOf();
  const selected = requests.find((request) => request.id === selectedId) ?? requests[0] ?? null;
  const board = selected ? summarizeRequest(selected, today) : null;
  // What the notes of the quotes say that deserves a look; the person's dismissals are already left out.
  const alertas = selected
    ? alertasDeCondiciones(selected, contextoDeAlertas(projectId, selected, ajustes, { hoy: today, preciosItemizado: prices, moneda: currency }))
    : [];
  const dismissAlerta = (alertaId: string) => ajustes.update((actual) => descartar(actual, alertaId));

  function create(values: RequestFormValues) {
    const request: QuoteRequest = { id: newId('sol'), ...values, items: [], invitees: [] };
    update((state) => addRequest(state, request));
    setSelectedId(request.id);
    setSection('items');
    setNotice(null);
    setMode({ name: 'view' });
  }

  function choose(requestId: string) {
    setSelectedId(requestId);
    setNotice(null);
    setMode({ name: 'view' });
  }

  const editing = mode.name === 'edit' ? requests.find((request) => request.id === mode.requestId) ?? null : null;

  return (
    <>
      <ProjectActions
        compactItems={[{ label: 'Nueva solicitud', icon: <Plus aria-hidden="true" />, disabled: mode.name === 'new', onSelect: () => setMode({ name: 'new' }) }]}
      >
        <button type="button" className="gw-btn gw-btn--primary" onClick={() => setMode({ name: 'new' })} disabled={mode.name === 'new'}>
          <Plus aria-hidden="true" />
          Nueva solicitud
        </button>
      </ProjectActions>

      {selected && board && mode.name === 'view' && (
        <ProjectNote>
          <span>{progressText(board)}</span>
        </ProjectNote>
      )}

      {mode.name === 'new' && <RequestForm request={null} onSubmit={create} onCancel={() => setMode({ name: 'view' })} />}

      {mode.name === 'edit' && editing && (
        <RequestForm
          request={editing}
          onSubmit={(values) => {
            update((state) => updateRequest(state, editing.id, values));
            setMode({ name: 'view' });
          }}
          onCancel={() => setMode({ name: 'view' })}
        />
      )}

      {requests.length === 0 && mode.name === 'view' && (
        <div className="gw-card gw-empty">
          <ClipboardList aria-hidden="true" />
          <div>
            <h2>Todavía no pides cotizaciones</h2>
            <p className="gw-muted">Después de cubicar, pide materiales a adquisiciones y especialidades completas a contratistas, y sigue quién respondió.</p>
          </div>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => setMode({ name: 'new' })}>
            Nueva solicitud
          </button>
        </div>
      )}

      {selected && board && mode.name === 'view' && (
        <div className="gw-cot">
          <ul className="gw-card gw-list gw-cot__requests" aria-label="Solicitudes">
            {requests.map((request) => {
              const summary = summarizeRequest(request, today);
              const current = request.id === selected.id;
              return (
                <li key={request.id}>
                  <button type="button" className={current ? 'gw-list__row gw-cot__request is-selected' : 'gw-list__row gw-cot__request'} aria-current={current ? 'true' : undefined} onClick={() => choose(request.id)}>
                    <span className="gw-list__title">
                      <ClampText text={request.name} />
                    </span>
                    <span className="gw-cot__request-meta">
                      <span className="gw-badge">{REQUEST_KIND_LABEL[request.kind]}</span>
                      <span className="gw-muted">{progressText(summary)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="gw-cot__detail">
            <header className="gw-cot__head">
              <div>
                <h2>{selected.name}</h2>
                <p className="gw-muted">
                  {REQUEST_KIND_LABEL[selected.kind]} · Cierre {formatDay(selected.closingDate)} · Respuestas hasta el {formatDay(selected.responseDeadline)} ({daysLeftText(board.daysLeft).toLowerCase()})
                </p>
              </div>
              <div className="gw-cot__row-actions">
                <button type="button" className="gw-btn gw-btn--sm" onClick={() => setMode({ name: 'edit', requestId: selected.id })}>
                  Editar solicitud
                </button>
                <RowActions
                  name={selected.name}
                  removeLabel="Borrar solicitud"
                  removeMessage="¿Borrar esta solicitud con sus ítems, invitados y precios? No se puede deshacer."
                  removeConfirmLabel="Borrar solicitud"
                  onRemove={() => {
                    update((state) => removeRequest(state, selected.id));
                    setSelectedId(null);
                    setNotice(null);
                  }}
                />
              </div>
            </header>

            <div className="gw-segmented gw-cot__sections" role="group" aria-label="Secciones de la solicitud">
              {(
                [
                  ['tablero', 'Tablero'],
                  ['items', 'Ítems'],
                  ['invitados', 'Invitados'],
                  ['precios', 'Precios'],
                  ['comparativo', 'Comparativo'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={section === id}
                  onClick={() => {
                    setSection(id);
                    setNotice(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {section === 'tablero' && (
              <>
                <AlertasCondiciones alertas={alertas} onDismiss={dismissAlerta} />
                <TiposDeCambioDeHoy
                  monedas={monedasConValor(selected, ajustes, today)}
                  ajustes={ajustes}
                  onChange={(moneda, valor) => ajustes.update((actual) => setTipoDeCambio(actual, moneda, valor))}
                />
                <BoardPanel request={selected} board={board} />
              </>
            )}
            {section === 'items' && (
              <ItemsPanel
                projectId={projectId}
                request={selected}
                onAdd={(items) => update((state) => addItems(state, selected.id, items))}
                onChange={(itemId, patch) => update((state) => updateItem(state, selected.id, itemId, patch))}
                onRemove={(itemId) => update((state) => removeItem(state, selected.id, itemId))}
              />
            )}
            {section === 'invitados' && (
              <InviteesPanel
                request={selected}
                onAdd={(invitee) => update((state) => addInvitee(state, selected.id, invitee))}
                onChange={(inviteeId, patch) => update((state) => updateInvitee(state, selected.id, inviteeId, patch))}
                onRemove={(inviteeId) => update((state) => removeInvitee(state, selected.id, inviteeId))}
              />
            )}
            {section === 'precios' && (
              <PricesPanel
                request={selected}
                projectId={projectId}
                onNotes={(inviteeId, notes) => update((state) => updateInvitee(state, selected.id, inviteeId, { notes }))}
                onPrice={(inviteeId, itemId, value) => update((state) => setQuotePrice(state, selected.id, inviteeId, itemId, value, todayOf()))}
                onReceivedAt={(inviteeId, day) => update((state) => updateInvitee(state, selected.id, inviteeId, { receivedAt: day }))}
              />
            )}
            {section === 'comparativo' && (
              <ComparisonPanel
                request={selected}
                currency={currency}
                prices={prices}
                notice={notice}
                alertas={alertas}
                onDismissAlerta={dismissAlerta}
                onUsePrice={(item, price, inviteeName) => {
                  if (!item.link) return;
                  setPrice(item.link.conditionId, item.link.qkey, price);
                  setNotice(`Precio escrito en el itemizado: ${item.link.partida}, ${formatMoney(price, currency)} (${inviteeName}).`);
                }}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
