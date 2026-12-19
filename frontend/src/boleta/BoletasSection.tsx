import { FilePlus2, FileText, Landmark, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { diffDays, formatDay, type Day } from '../gestion/dates';
import { ConfirmDelete } from '../gestion/Modal';
import {
  BOLETA_ESTADO_LABEL,
  BOLETA_ESTADOS,
  BOLETA_TIPO_LABEL,
  DOCUMENTO_TIPO_LABEL,
  EXTENSION_ESTADO_LABEL,
  EXTENSION_ESTADOS,
  type Boleta,
  type Documento,
  type Extension,
  type ExtensionEstado,
  type BoletaEstado,
  type GestionState,
} from '../gestion/types';
import { formatMoney } from '../itemizado/money';
import { OverflowMenu } from '../ui/OverflowMenu';
import { alertasBoletas, type AlertaBoleta } from './alertas';
import { BoletaForm, DocumentoForm, ExtensionForm } from './Forms';
import {
  addBoleta,
  addDocumento,
  addExtension,
  emptyBoleta,
  newBoletaId,
  nombreBoleta,
  removeBoleta,
  removeDocumento,
  removeExtension,
  updateBoleta,
  updateExtension,
  vencimientoEfectivo,
  vencimientoOriginal,
  vigencia,
  vigenciaMinima,
} from './model';
import './boleta.css';

type Dialog =
  | { kind: 'boleta'; boleta: Boleta | null }
  | { kind: 'extension'; boleta: Boleta; extension: Extension | null }
  | { kind: 'documento'; boleta: Boleta }
  | { kind: 'borrar-boleta'; boleta: Boleta }
  | { kind: 'borrar-extension'; boleta: Boleta; extension: Extension }
  | { kind: 'borrar-documento'; boleta: Boleta; documento: Documento };

type Props = {
  state: GestionState;
  today: Day;
  update: (change: (state: GestionState) => GestionState) => void;
};

const ESTADO_TONE: Record<BoletaEstado, string> = {
  'por-pedir': 'gw-badge gw-badge--outline',
  solicitada: 'gw-badge gw-badge--info',
  emitida: 'gw-badge gw-badge--success',
  entregada: 'gw-badge gw-badge--success',
  devuelta: 'gw-badge gw-badge--outline',
};

const EXTENSION_TONE: Record<ExtensionEstado, string> = {
  solicitada: 'gw-badge gw-badge--warning',
  aprobada: 'gw-badge gw-badge--success',
  rechazada: 'gw-badge gw-badge--danger',
};

const money = (boleta: Boleta) => (boleta.monto === null ? 'Sin monto' : formatMoney(boleta.monto, boleta.moneda));

/**
 * The boletas de garantía of the tender, inside Gestión: each one with its dates against what the bases ask, the
 * extensions asked to the bank and the record of its documents. The state is the one of Gestión: this only edits it.
 */
export function BoletasSection({ state, today, update }: Props) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const { cierre } = state.fechas;
  const alertas = alertasBoletas(state.boletas, cierre, today);

  // Always the latest boleta of the state, so a dialog never edits an old copy.
  const fresh = (boleta: Boleta) => state.boletas.find((item) => item.id === boleta.id) ?? boleta;

  return (
    <section className="gw-card gw-card--pad gw-gest__card gw-boletas" id="boletas" aria-labelledby="gw-boletas-titulo">
      <div className="gw-gest__card-head">
        <h2 id="gw-boletas-titulo">Boletas de garantía</h2>
        {state.boletas.length > 0 && <span className="gw-muted gw-num">{state.boletas.length}</span>}
        <button type="button" className="gw-btn gw-btn--sm gw-gest__card-action" onClick={() => setDialog({ kind: 'boleta', boleta: null })}>
          <Plus aria-hidden="true" />
          Nueva boleta
        </button>
      </div>

      {state.boletas.length === 0 ? (
        <div className="gw-gest__empty">
          <Landmark aria-hidden="true" />
          <p className="gw-muted">Todavía no hay boletas. Registra la de seriedad de la oferta con su banco, número y vencimiento, y sigue sus extensiones y documentos.</p>
        </div>
      ) : (
        <ul className="gw-boletas__list">
          {state.boletas.map((boleta) => (
            <BoletaCard
              key={boleta.id}
              boleta={boleta}
              cierre={cierre}
              today={today}
              alertas={alertas.filter((alerta) => alerta.boletaId === boleta.id)}
              onEstado={(estado) => update((current) => updateBoleta(current, boleta.id, { estado }))}
              onEditar={() => setDialog({ kind: 'boleta', boleta })}
              onBorrar={() => setDialog({ kind: 'borrar-boleta', boleta })}
              onExtension={(extension) => setDialog({ kind: 'extension', boleta, extension })}
              onExtensionEstado={(extension, estado) => update((current) => updateExtension(current, boleta.id, extension.id, { estado }))}
              onBorrarExtension={(extension) => setDialog({ kind: 'borrar-extension', boleta, extension })}
              onDocumento={() => setDialog({ kind: 'documento', boleta })}
              onBorrarDocumento={(documento) => setDialog({ kind: 'borrar-documento', boleta, documento })}
            />
          ))}
        </ul>
      )}

      {dialog?.kind === 'boleta' && (
        <BoletaForm
          inicial={dialog.boleta}
          onClose={close}
          onSave={(values) => {
            const editing = dialog.boleta;
            if (editing) update((current) => updateBoleta(current, editing.id, values));
            else update((current) => addBoleta(current, { ...emptyBoleta(values.tipo), ...values, id: newBoletaId('boleta'), extensiones: [], documentos: [] }));
            close();
          }}
        />
      )}
      {dialog?.kind === 'extension' && (
        <ExtensionForm
          inicial={dialog.extension}
          hoy={today}
          vencimientoActual={vencimientoOriginal(fresh(dialog.boleta))}
          onClose={close}
          onSave={(values) => {
            const { boleta, extension } = dialog;
            if (extension) update((current) => updateExtension(current, boleta.id, extension.id, values));
            else update((current) => addExtension(current, boleta.id, { ...values, id: newBoletaId('extension') }));
            close();
          }}
        />
      )}
      {dialog?.kind === 'documento' && (
        <DocumentoForm
          extensiones={fresh(dialog.boleta).extensiones}
          hoy={today}
          onClose={close}
          onSave={(values) => {
            const { boleta } = dialog;
            update((current) => addDocumento(current, boleta.id, { ...values, id: newBoletaId('documento') }));
            close();
          }}
        />
      )}
      {dialog?.kind === 'borrar-boleta' && (
        <ConfirmDelete
          title="Borrar boleta"
          message={`¿Borrar ${nombreBoleta(dialog.boleta).toLowerCase()}? Se borran también sus extensiones y el registro de sus documentos. No se puede deshacer.`}
          action="Borrar boleta"
          onClose={close}
          onConfirm={() => {
            const { boleta } = dialog;
            update((current) => removeBoleta(current, boleta.id));
            close();
          }}
        />
      )}
      {dialog?.kind === 'borrar-extension' && (
        <ConfirmDelete
          title="Borrar extensión"
          message={`¿Borrar la extensión «${dialog.extension.motivo}»? Se borran también las cartas registradas para ella. No se puede deshacer.`}
          action="Borrar extensión"
          onClose={close}
          onConfirm={() => {
            const { boleta, extension } = dialog;
            update((current) => removeExtension(current, boleta.id, extension.id));
            close();
          }}
        />
      )}
      {dialog?.kind === 'borrar-documento' && (
        <ConfirmDelete
          title="Borrar documento"
          message={`¿Quitar «${dialog.documento.nombre}» del registro? El archivo no se toca. No se puede deshacer.`}
          action="Borrar documento"
          onClose={close}
          onConfirm={() => {
            const { boleta, documento } = dialog;
            update((current) => removeDocumento(current, boleta.id, documento.id));
            close();
          }}
        />
      )}
    </section>
  );
}

type CardProps = {
  boleta: Boleta;
  cierre: Day | null;
  today: Day;
  alertas: AlertaBoleta[];
  onEstado: (estado: BoletaEstado) => void;
  onEditar: () => void;
  onBorrar: () => void;
  onExtension: (extension: Extension | null) => void;
  onExtensionEstado: (extension: Extension, estado: ExtensionEstado) => void;
  onBorrarExtension: (extension: Extension) => void;
  onDocumento: () => void;
  onBorrarDocumento: (documento: Documento) => void;
};

function BoletaCard({ boleta, cierre, today, alertas, onEstado, onEditar, onBorrar, onExtension, onExtensionEstado, onBorrarExtension, onDocumento, onBorrarDocumento }: CardProps) {
  const nombre = nombreBoleta(boleta);
  const vence = vencimientoEfectivo(boleta);
  const original = vencimientoOriginal(boleta);
  const minima = vigenciaMinima(boleta, cierre);
  const check = vigencia(boleta, cierre);
  const extendida = vence !== null && original !== null && vence !== original;

  return (
    <li className="gw-boletas__item" data-boleta-id={boleta.id}>
      <div className="gw-boletas__head">
        <h3 className="gw-boletas__title">{nombre}</h3>
        <div className="gw-boletas__controls">
          <span className={ESTADO_TONE[boleta.estado]}>{BOLETA_ESTADO_LABEL[boleta.estado]}</span>
          <select className="gw-select gw-input--sm gw-boletas__estado" aria-label={`Estado de ${nombre}`} value={boleta.estado} onChange={(event) => onEstado(event.target.value as BoletaEstado)}>
            {BOLETA_ESTADOS.map((estado) => (
              <option key={estado} value={estado}>
                {BOLETA_ESTADO_LABEL[estado]}
              </option>
            ))}
          </select>
          <OverflowMenu
            label={`Más acciones de ${nombre}`}
            items={[
              { label: 'Editar', icon: <Pencil aria-hidden="true" />, onSelect: onEditar },
              { label: 'Borrar', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: onBorrar },
            ]}
          />
        </div>
      </div>

      <dl className="gw-boletas__facts">
        <div>
          <dt className="gw-muted">Tipo</dt>
          <dd>{BOLETA_TIPO_LABEL[boleta.tipo]}</dd>
        </div>
        <div>
          <dt className="gw-muted">Monto</dt>
          <dd className="gw-num">{money(boleta)}</dd>
        </div>
        <div>
          <dt className="gw-muted">Beneficiario</dt>
          <dd>{boleta.beneficiario || 'Sin escribir'}</dd>
        </div>
        <div>
          <dt className="gw-muted">Emisión</dt>
          <dd>{formatDay(boleta.emision) || 'Sin fecha'}</dd>
        </div>
        <div>
          <dt className="gw-muted">Vencimiento</dt>
          <dd>
            {formatDay(vence) || 'Sin fecha'}
            {extendida && <span className="gw-muted"> (extendido, antes {formatDay(original)})</span>}
          </dd>
        </div>
        <div>
          <dt className="gw-muted">Vigencia mínima exigida</dt>
          <dd>{formatDay(minima) || 'Sin fecha'}</dd>
        </div>
      </dl>

      {check ? (
        <p className={check.cumple ? 'gw-hint' : 'gw-field-error'} aria-live="polite">
          {check.cumple
            ? `Cumple: vence ${check.holgura === 0 ? 'el mismo día de la vigencia mínima' : `${check.holgura} ${check.holgura === 1 ? 'día' : 'días'} después de la vigencia mínima`}.`
            : `No alcanza: vence ${-check.holgura} ${-check.holgura === 1 ? 'día' : 'días'} antes de la vigencia mínima.`}
        </p>
      ) : (
        <p className="gw-hint">Con el vencimiento y la vigencia mínima se calcula si la boleta alcanza.</p>
      )}

      {alertas.length > 0 && (
        <ul className="gw-boletas__alertas" aria-label={`Alertas de ${nombre}`}>
          {alertas.map((alerta) => (
            <li key={alerta.id} className={alerta.tone === 'danger' ? 'is-danger' : 'is-warning'}>
              <TriangleAlert aria-hidden="true" />
              {alerta.text}
            </li>
          ))}
        </ul>
      )}

      <div className="gw-boletas__block">
        <div className="gw-boletas__block-head">
          <h4>Extensiones</h4>
          <button type="button" className="gw-btn gw-btn--sm" onClick={() => onExtension(null)}>
            <Plus aria-hidden="true" />
            Pedir extensión
          </button>
        </div>
        {boleta.extensiones.length === 0 ? (
          <p className="gw-muted">Ninguna pedida.</p>
        ) : (
          <ul className="gw-boletas__rows">
            {boleta.extensiones.map((extension) => (
              <li key={extension.id} className="gw-boletas__row">
                <div className="gw-boletas__row-main">
                  <span className="gw-boletas__row-title">{extension.motivo}</span>
                  <span className="gw-muted">
                    Pedida {formatDay(extension.solicitud) || 'sin fecha'} · nuevo vencimiento {formatDay(extension.nuevoVencimiento) || 'sin fecha'}
                    {extension.comision !== null && ` · comisión ${formatMoney(extension.comision, 'CLP')}`}
                    {extension.nuevoVencimiento !== null && diffDays(today, extension.nuevoVencimiento) < 0 && ' · ya pasó'}
                  </span>
                </div>
                <div className="gw-boletas__controls">
                  <span className={EXTENSION_TONE[extension.estado]}>{EXTENSION_ESTADO_LABEL[extension.estado]}</span>
                  <select
                    className="gw-select gw-input--sm gw-boletas__estado"
                    aria-label={`Estado de la extensión ${extension.motivo}`}
                    value={extension.estado}
                    onChange={(event) => onExtensionEstado(extension, event.target.value as ExtensionEstado)}
                  >
                    {EXTENSION_ESTADOS.map((estado) => (
                      <option key={estado} value={estado}>
                        {EXTENSION_ESTADO_LABEL[estado]}
                      </option>
                    ))}
                  </select>
                  <OverflowMenu
                    label={`Más acciones de la extensión ${extension.motivo}`}
                    items={[
                      { label: 'Editar', icon: <Pencil aria-hidden="true" />, onSelect: () => onExtension(extension) },
                      { label: 'Borrar', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => onBorrarExtension(extension) },
                    ]}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="gw-boletas__block">
        <div className="gw-boletas__block-head">
          <h4>Documentos</h4>
          <button type="button" className="gw-btn gw-btn--sm" onClick={onDocumento}>
            <FilePlus2 aria-hidden="true" />
            Registrar documento
          </button>
        </div>
        {boleta.documentos.length === 0 ? (
          <p className="gw-muted">Ninguno registrado: carta de solicitud al banco, boleta escaneada, endoso o carta de extensión.</p>
        ) : (
          <ul className="gw-boletas__rows">
            {boleta.documentos.map((documento) => (
              <li key={documento.id} className="gw-boletas__row">
                <FileText aria-hidden="true" className="gw-boletas__icon" />
                <div className="gw-boletas__row-main">
                  <span className="gw-boletas__row-title">{documento.nombre}</span>
                  <span className="gw-muted">
                    {DOCUMENTO_TIPO_LABEL[documento.tipo]}
                    {documento.fecha !== null && ` · ${formatDay(documento.fecha)}`}
                    {documento.extensionId !== null && ` · de la extensión ${boleta.extensiones.find((item) => item.id === documento.extensionId)?.motivo ?? ''}`}
                  </span>
                </div>
                <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Borrar el documento ${documento.nombre}`} onClick={() => onBorrarDocumento(documento)}>
                  <Trash2 aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
