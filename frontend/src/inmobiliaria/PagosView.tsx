import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatDay, type Day } from '../gestion/dates';
import { ConfirmDelete, Modal } from '../gestion/Modal';
import { agregarMulta, agregarOrden, agregarPago, cambiarEstadoOrden, cambiarEstadoPago, quitarMulta, quitarOrden, quitarPago, siguienteNumero } from './acciones';
import { Field, Figure } from './common';
import { millones, newId, parseAmount, pesos, percentText } from './format';
import { avanceFinanciero, avanceFisico, contratoVigente, monthLabel, ordenesPendientes, resumirPagos } from './model';
import { ORDEN_TIPOS, ORDEN_TIPO_LABEL, type Cadena, type OrdenTipo } from './types';
import { EmptyState } from '../ui/EmptyState';

type Props = { cadena: Cadena; today: Day; change: (change: (cadena: Cadena) => Cadena) => void };

type Dialog = 'pago' | 'orden' | 'multa' | null;
type Asking = { title: string; message: string; action: string; run: (cadena: Cadena) => Cadena } | null;

const PAGO_LABEL = { borrador: 'Borrador', aprobado: 'Aprobado', pagado: 'Pagado' } as const;
const ORDEN_LABEL = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada' } as const;

/** The estados de pago of the contractor with the retention, and the órdenes de cambio and multas that move the contract. */
export function PagosView({ cadena, today, change }: Props) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const resumen = resumirPagos(cadena);
  const vigente = contratoVigente(cadena);
  const diferencia = vigente - cadena.adjudicacion.monto;
  const fisico = avanceFisico(cadena);
  const financiero = avanceFinanciero(cadena);
  const todosLosPagos = [...cadena.pagos].sort((a, b) => a.numero - b.numero);
  const lineaDe = (id: string) => resumen.lineas.find((linea) => linea.pago.id === id);

  return (
    <div className="gw-inm__stack">
      <div className="gw-inm__figures">
        <Figure label="Contrato vigente" value={millones(vigente)} note={diferencia === 0 ? 'Igual al adjudicado' : `${diferencia > 0 ? '+' : '-'}${millones(Math.abs(diferencia))} por órdenes aprobadas`} />
        <Figure label="Certificado" value={millones(resumen.bruto)} note={`${percentText(financiero, 1)} del contrato`} />
        <Figure label="Avance físico" value={percentText(fisico)} note={financiero - fisico > 5 ? 'Va por detrás de lo certificado' : 'Informado por la ITO'} tone={financiero - fisico > 5 ? 'danger' : undefined} />
        <Figure label="Retenido" value={millones(resumen.retenido)} note={`Tope ${millones(resumen.topeRetencion)}`} />
      </div>

      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-pagos-h">
        <header className="gw-inm__etapa-head">
          <h2 id="gw-inm-pagos-h" className="gw-inm__h2">
            Estados de pago
          </h2>
          <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" onClick={() => setDialog('pago')}>
            <Plus aria-hidden="true" />
            Nuevo estado de pago
          </button>
        </header>
        {todosLosPagos.length === 0 ? (
          <EmptyState plain className="gw-inm__empty">Aún no hay estados de pago.</EmptyState>
        ) : (
          <div className="gw-inm__scroll">
            <table className="gw-inm__table">
              <caption className="gw-sr-only">Estados de pago de la constructora</caption>
              <thead>
                <tr>
                  <th scope="col">N°</th>
                  <th scope="col">Período</th>
                  <th scope="col" className="gw-inm__num">Avance físico</th>
                  <th scope="col" className="gw-inm__num">Bruto</th>
                  <th scope="col" className="gw-inm__num">Anticipo devuelto</th>
                  <th scope="col" className="gw-inm__num">Retención</th>
                  <th scope="col" className="gw-inm__num">A pagar</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className="gw-sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {todosLosPagos.map((pago) => {
                  const linea = lineaDe(pago.id);
                  return (
                    <tr key={pago.id}>
                      <th scope="row">{pago.numero}</th>
                      <td>{monthLabel(pago.periodo)}</td>
                      <td className="gw-inm__num gw-num">{percentText(pago.avanceFisico)}</td>
                      <td className="gw-inm__num gw-num">{pesos(pago.bruto)}</td>
                      <td className="gw-inm__num gw-num">{linea ? pesos(linea.devolucionAnticipo) : 'Se calcula al aprobar'}</td>
                      <td className="gw-inm__num gw-num">{linea ? pesos(linea.retencion) : 'Se calcula al aprobar'}</td>
                      <td className="gw-inm__num gw-num">{linea ? pesos(linea.neto) : 'Se calcula al aprobar'}</td>
                      <td>
                        {PAGO_LABEL[pago.estado]}
                        {pago.pagadoEl && <span className="gw-muted gw-inm__delay">Pagado el {formatDay(pago.pagadoEl)}</span>}
                      </td>
                      <td className="gw-inm__actions">
                        {pago.estado === 'borrador' && (
                          <button type="button" className="gw-btn gw-btn--sm" aria-label={`Aprobar el estado de pago ${pago.numero}`} onClick={() => change((c) => cambiarEstadoPago(c, pago.id, 'aprobado', today))}>
                            Aprobar
                          </button>
                        )}
                        {pago.estado === 'aprobado' && (
                          <button type="button" className="gw-btn gw-btn--sm" aria-label={`Marcar pagado el estado de pago ${pago.numero}`} onClick={() => change((c) => cambiarEstadoPago(c, pago.id, 'pagado', today))}>
                            Marcar pagado
                          </button>
                        )}
                        <button
                          type="button"
                          className="gw-icon-btn gw-icon-btn--sm"
                          aria-label={`Quitar el estado de pago ${pago.numero}`}
                          onClick={() => setAsking({ title: 'Quitar el estado de pago', message: `Se quita el estado de pago N° ${pago.numero} (${pesos(pago.bruto)}). El certificado y el flujo se recalculan.`, action: 'Quitar estado de pago', run: (c) => quitarPago(c, pago.id) })}
                        >
                          <Trash2 aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3}>
                    Total aprobado y pagado
                  </th>
                  <td className="gw-inm__num gw-num">{pesos(resumen.bruto)}</td>
                  <td className="gw-inm__num gw-num">{pesos(resumen.anticipoDevuelto)}</td>
                  <td className="gw-inm__num gw-num">{pesos(resumen.retenido)}</td>
                  <td className="gw-inm__num gw-num">{pesos(resumen.neto)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="gw-muted gw-inm__note">
          El anticipo ({percentText(cadena.supuestos.anticipoPct)}) se devuelve en proporción a cada estado y la retención ({percentText(cadena.supuestos.retencionPct)}) llega hasta el {percentText(cadena.supuestos.retencionTopePct)} del contrato. Son supuestos que
          puedes cambiar. Un borrador no se cuenta.
        </p>
      </section>

      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-ordenes-h">
        <header className="gw-inm__etapa-head">
          <div>
            <h2 id="gw-inm-ordenes-h" className="gw-inm__h2">
              Órdenes de cambio y aumentos de obra
            </h2>
            {ordenesPendientes(cadena).length > 0 && <p className="gw-muted">{ordenesPendientes(cadena).length} esperan tu respuesta</p>}
          </div>
          <button type="button" className="gw-btn gw-btn--sm" onClick={() => setDialog('orden')}>
            <Plus aria-hidden="true" />
            Nueva orden
          </button>
        </header>
        {cadena.ordenes.length === 0 ? (
          <EmptyState plain className="gw-inm__empty">No hay órdenes de cambio ni aumentos de obra.</EmptyState>
        ) : (
          <div className="gw-inm__scroll">
            <table className="gw-inm__table">
              <caption className="gw-sr-only">Órdenes de cambio</caption>
              <thead>
                <tr>
                  <th scope="col">N°</th>
                  <th scope="col">Detalle</th>
                  <th scope="col" className="gw-inm__num">Monto</th>
                  <th scope="col" className="gw-inm__num">Plazo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className="gw-sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cadena.ordenes.map((orden) => (
                  <tr key={orden.id}>
                    <th scope="row">{orden.numero}</th>
                    <td className="gw-inm__title-cell">
                      <span>{orden.descripcion || ORDEN_TIPO_LABEL[orden.tipo]}</span>
                      <span className="gw-muted gw-inm__docs">
                        {ORDEN_TIPO_LABEL[orden.tipo]}, {formatDay(orden.fecha)}
                      </span>
                    </td>
                    <td className="gw-inm__num gw-num">{pesos(orden.monto)}</td>
                    <td className="gw-inm__num gw-num">{orden.plazoDias} días</td>
                    <td>{ORDEN_LABEL[orden.estado]}</td>
                    <td className="gw-inm__actions">
                      {orden.estado === 'pendiente' ? (
                        <>
                          <button type="button" className="gw-btn gw-btn--sm" aria-label={`Aprobar la orden ${orden.numero}`} onClick={() => change((c) => cambiarEstadoOrden(c, orden.id, 'aprobada'))}>
                            Aprobar
                          </button>
                          <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Rechazar la orden ${orden.numero}`} onClick={() => change((c) => cambiarEstadoOrden(c, orden.id, 'rechazada'))}>
                            Rechazar
                          </button>
                        </>
                      ) : (
                        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Volver a pendiente la orden ${orden.numero}`} onClick={() => change((c) => cambiarEstadoOrden(c, orden.id, 'pendiente'))}>
                          Volver a pendiente
                        </button>
                      )}
                      <button
                        type="button"
                        className="gw-icon-btn gw-icon-btn--sm"
                        aria-label={`Quitar la orden ${orden.numero}`}
                        onClick={() => setAsking({ title: 'Quitar la orden', message: `Se quita la orden N° ${orden.numero}. Si estaba aprobada, el contrato vigente vuelve a bajar.`, action: 'Quitar orden', run: (c) => quitarOrden(c, orden.id) })}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-multas-h">
        <header className="gw-inm__etapa-head">
          <h2 id="gw-inm-multas-h" className="gw-inm__h2">
            Multas a la constructora
          </h2>
          <button type="button" className="gw-btn gw-btn--sm" onClick={() => setDialog('multa')}>
            <Plus aria-hidden="true" />
            Nueva multa
          </button>
        </header>
        {cadena.multas.length === 0 ? (
          <EmptyState plain className="gw-inm__empty">No hay multas cursadas.</EmptyState>
        ) : (
          <ul className="gw-list gw-list--dense">
            {cadena.multas.map((multa) => (
              <li key={multa.id} className="gw-list__row gw-inm__row">
                <span className="gw-list__title">{multa.descripcion || 'Multa'}</span>
                <span className="gw-muted">{formatDay(multa.fecha)}</span>
                <span className="gw-num">{pesos(multa.monto)}</span>
                <button
                  type="button"
                  className="gw-icon-btn gw-icon-btn--sm"
                  aria-label={`Quitar la multa ${multa.descripcion || formatDay(multa.fecha)}`}
                  onClick={() => setAsking({ title: 'Quitar la multa', message: `Se quita la multa de ${pesos(multa.monto)}. El costo proyectado y el margen se recalculan.`, action: 'Quitar multa', run: (c) => quitarMulta(c, multa.id) })}
                >
                  <Trash2 aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {dialog === 'pago' && <PagoDialog cadena={cadena} today={today} onSave={change} onClose={() => setDialog(null)} />}
      {dialog === 'orden' && <OrdenDialog today={today} onSave={change} onClose={() => setDialog(null)} />}
      {dialog === 'multa' && <MultaDialog today={today} onSave={change} onClose={() => setDialog(null)} />}
      {asking && (
        <ConfirmDelete
          title={asking.title}
          message={asking.message}
          action={asking.action}
          onClose={() => setAsking(null)}
          onConfirm={() => {
            change(asking.run);
            setAsking(null);
          }}
        />
      )}
    </div>
  );
}

type SaveProps = { onSave: Props['change']; onClose: () => void };

function PagoDialog({ cadena, today, onSave, onClose }: SaveProps & { cadena: Cadena; today: Day }) {
  const [fecha, setFecha] = useState(today);
  const [fisico, setFisico] = useState(String(avanceFisico(cadena)));
  const [bruto, setBruto] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const gross = parseAmount(bruto);
    const physical = parseAmount(fisico);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) found.fecha = 'Escribe el día del estado de pago.';
    if (gross === null || gross <= 0) found.bruto = 'Escribe el monto bruto del período, mayor que 0.';
    if (physical === null || physical > 100) found.fisico = 'Escribe un avance entre 0 y 100.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave((current) => agregarPago(current, { id: newId('p'), numero: siguienteNumero(current.pagos), periodo: fecha.slice(0, 7), fecha, avanceFisico: physical as number, bruto: gross as number, estado: 'borrador', pagadoEl: null }));
    onClose();
  }

  return (
    <Modal
      title="Nuevo estado de pago"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-pago" className="gw-btn gw-btn--primary">
            Guardar como borrador
          </button>
        </>
      }
    >
      <form id="gw-inm-pago" className="gw-inm__form" onSubmit={submit} noValidate>
        <Field label="Día del estado de pago" error={errors.fecha} hint="Su mes es el período de la obra.">
          {(props) => <input {...props} type="date" className="gw-input" value={fecha} onChange={(event) => setFecha(event.target.value)} />}
        </Field>
        <Field label="Monto bruto del período, sin IVA ($)" error={errors.bruto}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={bruto} onChange={(event) => setBruto(event.target.value)} />}
        </Field>
        <Field label="Avance físico acumulado según la ITO (%)" error={errors.fisico}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="decimal" value={fisico} onChange={(event) => setFisico(event.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

function OrdenDialog({ today, onSave, onClose }: SaveProps & { today: Day }) {
  const [tipo, setTipo] = useState<OrdenTipo>('orden-de-cambio');
  const [descripcion, setDescripcion] = useState('');
  const [monto, setMonto] = useState('');
  const [plazo, setPlazo] = useState('0');
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const amount = parseAmount(monto);
    const days = parseAmount(plazo);
    if (descripcion.trim() === '') found.descripcion = 'Describe el cambio.';
    if (amount === null) found.monto = 'Escribe el monto sin IVA, de 0 o más.';
    if (days === null || !Number.isInteger(days)) found.plazo = 'Escribe un número entero de días, de 0 o más.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave((current) => agregarOrden(current, { id: newId('o'), numero: siguienteNumero(current.ordenes), tipo, descripcion: descripcion.trim(), monto: amount as number, plazoDias: days as number, estado: 'pendiente', fecha: today }));
    onClose();
  }

  return (
    <Modal
      title="Nueva orden"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-orden" className="gw-btn gw-btn--primary">
            Guardar orden
          </button>
        </>
      }
    >
      <form id="gw-inm-orden" className="gw-inm__form" onSubmit={submit} noValidate>
        <Field label="Tipo">
          {(props) => (
            <select {...props} className="gw-select" value={tipo} onChange={(event) => setTipo(event.target.value as OrdenTipo)}>
              {ORDEN_TIPOS.map((item) => (
                <option key={item} value={item}>
                  {ORDEN_TIPO_LABEL[item]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Detalle" error={errors.descripcion}>
          {(props) => <input {...props} className="gw-input" value={descripcion} onChange={(event) => setDescripcion(event.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Monto sin IVA ($)" error={errors.monto} hint="Solo suma al contrato cuando la apruebas.">
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={monto} onChange={(event) => setMonto(event.target.value)} />}
        </Field>
        <Field label="Días que suma al plazo" error={errors.plazo}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={plazo} onChange={(event) => setPlazo(event.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

function MultaDialog({ today, onSave, onClose }: SaveProps & { today: Day }) {
  const [descripcion, setDescripcion] = useState('');
  const [monto, setMonto] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const amount = parseAmount(monto);
    if (descripcion.trim() === '') found.descripcion = 'Escribe el motivo de la multa.';
    if (amount === null || amount <= 0) found.monto = 'Escribe un monto mayor que 0.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave((current) => agregarMulta(current, { id: newId('m'), descripcion: descripcion.trim(), monto: amount as number, fecha: today }));
    onClose();
  }

  return (
    <Modal
      title="Nueva multa"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-multa" className="gw-btn gw-btn--primary">
            Guardar multa
          </button>
        </>
      }
    >
      <form id="gw-inm-multa" className="gw-inm__form" onSubmit={submit} noValidate>
        <Field label="Motivo" error={errors.descripcion}>
          {(props) => <input {...props} className="gw-input" value={descripcion} onChange={(event) => setDescripcion(event.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Monto ($)" error={errors.monto}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={monto} onChange={(event) => setMonto(event.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
