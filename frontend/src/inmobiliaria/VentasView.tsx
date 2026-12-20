import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { type Day } from '../gestion/dates';
import { ConfirmDelete, Modal } from '../gestion/Modal';
import { agregarUnidad, cambiarEstadoUnidad, editarUnidad, quitarUnidad } from './acciones';
import { Field, Figure } from './common';
import { dayOrNull, millones, newId, parseAmount, pesos, percentText, textValue, uf } from './format';
import { flujoMandante, margenProyectado, monthLabel, precioPesos, resumirVentas, ufPorM2 } from './model';
import { UNIDAD_ESTADOS, UNIDAD_ESTADO_LABEL, type Cadena, type Unidad, type UnidadEstado } from './types';
import { EmptyState } from '../ui/EmptyState';

type Props = { cadena: Cadena; today: Day; change: (change: (cadena: Cadena) => Cadena) => void };

/** The units for sale, from the promesa to the escritura, and what that means for the cash and the margin of the mandante. */
export function VentasView({ cadena, today, change }: Props) {
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Unidad | null>(null);
  const resumen = resumirVentas(cadena);
  const flujo = flujoMandante(cadena, today);
  const margen = margenProyectado(cadena);
  const mayor = Math.max(1, ...flujo.meses.map((mes) => Math.max(mes.egresos, mes.ingresos)));

  return (
    <div className="gw-inm__stack">
      <div className="gw-inm__figures">
        <Figure label="Unidades promesadas o más" value={`${resumen.promesadas + resumen.escrituradas + resumen.entregadas} de ${resumen.unidades}`} note={`${percentText(resumen.porcentajePromesado)} de las unidades`} />
        <Figure label="Escrituradas y entregadas" value={`${resumen.escrituradas + resumen.entregadas}`} note={`${resumen.entregadas} entregadas`} />
        <Figure label="Valor de las unidades" value={uf(resumen.totalUf)} note={`${uf(resumen.promesadoUf)} promesadas o más`} />
        <Figure label="Precio por m²" value={resumen.ufPorM2 === null ? 'Aún sin ventas' : `${uf(resumen.ufPorM2)}/m²`} note="Sobre las unidades promesadas o más" />
      </div>

      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-unidades-h">
        <header className="gw-inm__etapa-head">
          <h2 id="gw-inm-unidades-h" className="gw-inm__h2">
            Unidades
          </h2>
          <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Nueva unidad
          </button>
        </header>
        {cadena.unidades.length === 0 ? (
          <EmptyState plain className="gw-inm__empty">Aún no hay unidades: agrega las que vas a vender.</EmptyState>
        ) : (
          <div className="gw-inm__scroll">
            <table className="gw-inm__table">
              <caption className="gw-sr-only">Unidades en venta</caption>
              <thead>
                <tr>
                  <th scope="col">Unidad</th>
                  <th scope="col" className="gw-inm__num">m²</th>
                  <th scope="col" className="gw-inm__num">Precio</th>
                  <th scope="col" className="gw-inm__num">UF por m²</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Escritura</th>
                  <th scope="col">
                    <span className="gw-sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cadena.unidades.map((unidad) => {
                  const porM2 = ufPorM2(unidad);
                  return (
                    <tr key={unidad.id}>
                      <th scope="row">
                        {unidad.nombre}
                        {unidad.credito && (
                          <span className="gw-badge gw-badge--outline gw-inm__credit" title="El comprador paga el saldo con crédito hipotecario">
                            Crédito
                          </span>
                        )}
                      </th>
                      <td className="gw-inm__num gw-num">{unidad.m2}</td>
                      <td className="gw-inm__num gw-num">{uf(unidad.precioUf)}</td>
                      <td className="gw-inm__num gw-num">{porM2 === null ? '' : uf(porM2)}</td>
                      <td>
                        <select
                          className="gw-select gw-inm__select"
                          aria-label={`Estado de ${unidad.nombre}`}
                          value={unidad.estado}
                          onChange={(event) => change((c) => cambiarEstadoUnidad(c, unidad.id, event.target.value as UnidadEstado, today))}
                        >
                          {UNIDAD_ESTADOS.map((estado) => (
                            <option key={estado} value={estado}>
                              {UNIDAD_ESTADO_LABEL[estado]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {unidad.estado === 'disponible' ? (
                          <span className="gw-muted">No aplica</span>
                        ) : (
                          <input
                            type="date"
                            className="gw-input gw-input--sm gw-inm__date"
                            aria-label={`Día de la escritura de ${unidad.nombre}`}
                            value={textValue(unidad.fechaEscritura)}
                            onChange={(event) => change((c) => editarUnidad(c, unidad.id, { fechaEscritura: dayOrNull(event.target.value) }))}
                          />
                        )}
                      </td>
                      <td className="gw-inm__actions">
                        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Quitar ${unidad.nombre}`} onClick={() => setAsking(unidad)}>
                          <Trash2 aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-flujo-h">
        <header className="gw-inm__etapa-head">
          <div>
            <h2 id="gw-inm-flujo-h" className="gw-inm__h2">
              Flujo de caja del mandante
            </h2>
            <p className="gw-muted">Egresos por estados de pago contra ingresos por escrituras, con el valor de la UF de los supuestos ({pesos(cadena.supuestos.valorUf)}).</p>
          </div>
        </header>
        {flujo.meses.length === 0 ? (
          <p className="gw-muted gw-inm__empty">El flujo aparece cuando hay un contrato y estados de pago o unidades con día de escritura.</p>
        ) : (
          <div className="gw-inm__scroll">
            <table className="gw-inm__table">
              <caption className="gw-sr-only">Flujo de caja del mandante por mes</caption>
              <thead>
                <tr>
                  <th scope="col">Mes</th>
                  <th scope="col" className="gw-inm__num">Egresos</th>
                  <th scope="col" className="gw-inm__num">Ingresos</th>
                  <th scope="col" className="gw-inm__num">Neto del mes</th>
                  <th scope="col" className="gw-inm__num">Acumulado</th>
                  <th scope="col">Movimiento</th>
                </tr>
              </thead>
              <tbody>
                {flujo.meses.map((mes) => (
                  <tr key={mes.mes}>
                    <th scope="row">
                      {monthLabel(mes.mes)}
                      {mes.proyectado && <span className="gw-muted gw-inm__docs">Proyectado</span>}
                    </th>
                    <td className="gw-inm__num gw-num">{pesos(mes.egresos)}</td>
                    <td className="gw-inm__num gw-num">{pesos(mes.ingresos)}</td>
                    <td className="gw-inm__num gw-num">{pesos(mes.neto)}</td>
                    <td className={`gw-inm__num gw-num${mes.acumulado < 0 ? ' gw-inm__neg' : ''}`}>{pesos(mes.acumulado)}</td>
                    <td>
                      <span className="gw-inm__bars" aria-hidden="true">
                        <span className="gw-inm__bar gw-inm__bar--out" style={{ width: `${(mes.egresos / mayor) * 100}%` }} />
                        <span className="gw-inm__bar gw-inm__bar--in" style={{ width: `${(mes.ingresos / mayor) * 100}%` }} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td className="gw-inm__num gw-num">{pesos(flujo.egresos)}</td>
                  <td className="gw-inm__num gw-num">{pesos(flujo.ingresos)}</td>
                  <td className="gw-inm__num gw-num">{pesos(flujo.ingresos - flujo.egresos)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="gw-muted gw-inm__note">
          Barra oscura: egresos. Barra de color: ingresos. Los ingresos entran el mes de la escritura; una unidad promesada sin día de escritura no entra en ningún mes
          {flujo.sinFecha > 0 ? ` (hoy ${flujo.sinFecha}).` : '.'} Lo que falta del contrato se reparte en línea recta hasta el término del plazo, con la misma retención.
          {flujo.minimo < 0 ? ` El mandante necesita poner hasta ${millones(-flujo.minimo)} antes de que entren las escrituras.` : ''}
        </p>
      </section>

      <section className="gw-card gw-card--pad" aria-labelledby="gw-inm-margen-h">
        <h2 id="gw-inm-margen-h" className="gw-inm__h2">
          Margen proyectado
        </h2>
        {margen === null ? (
          <p className="gw-muted">Agrega las unidades para ver el margen.</p>
        ) : (
          <dl className="gw-inm__dl">
            <dt>Ingresos por todas las unidades, a precio de lista las disponibles</dt>
            <dd className="gw-num">{pesos(margen.ingresos)}</dd>
            <dt>Costo del contrato vigente, menos multas</dt>
            <dd className="gw-num">{pesos(margen.costoContrato)}</dd>
            <dt>Otros costos del mandante (supuesto)</dt>
            <dd className="gw-num">{pesos(margen.costosMandante)}</dd>
            <dt className="gw-inm__total">Margen</dt>
            <dd className={`gw-num gw-inm__total${margen.margen < 0 ? ' gw-inm__neg' : ''}`}>
              {pesos(margen.margen)} ({percentText(margen.porcentaje, 1)})
            </dd>
          </dl>
        )}
        {margen !== null && margen.costosMandante === 0 && <p className="gw-hint">Los otros costos del mandante están en 0: cárgalos en Supuestos para que el margen sea realista.</p>}
      </section>

      {adding && <UnidadDialog cadena={cadena} onSave={change} onClose={() => setAdding(false)} />}
      {asking && (
        <ConfirmDelete
          title="Quitar la unidad"
          message={`Se quita ${asking.nombre} (${uf(asking.precioUf)}, ${pesos(precioPesos(asking, cadena.supuestos.valorUf))}) de las ventas. Los reclamos que tenga quedan sin unidad.`}
          action="Quitar unidad"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            change((c) => quitarUnidad(c, asking.id));
            setAsking(null);
          }}
        />
      )}
    </div>
  );
}

function UnidadDialog({ cadena, onSave, onClose }: { cadena: Cadena; onSave: Props['change']; onClose: () => void }) {
  const [nombre, setNombre] = useState('');
  const [m2, setM2] = useState('');
  const [precio, setPrecio] = useState('');
  const [credito, setCredito] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const area = parseAmount(m2);
    const price = parseAmount(precio);
    if (nombre.trim() === '') found.nombre = 'Escribe el nombre de la unidad.';
    else if (cadena.unidades.some((unidad) => unidad.nombre.toLowerCase() === nombre.trim().toLowerCase())) found.nombre = 'Ya hay una unidad con ese nombre.';
    if (area === null || area <= 0) found.m2 = 'Escribe los m² útiles, mayores que 0.';
    if (price === null || price <= 0) found.precio = 'Escribe el precio en UF, mayor que 0.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave((current) =>
      agregarUnidad(current, { id: newId('u'), nombre: nombre.trim(), m2: area as number, precioUf: price as number, estado: 'disponible', fechaPromesa: null, fechaEscritura: null, fechaInscripcion: null, fechaEntrega: null, credito }),
    );
    onClose();
  }

  return (
    <Modal
      title="Nueva unidad"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-unidad" className="gw-btn gw-btn--primary">
            Guardar unidad
          </button>
        </>
      }
    >
      <form id="gw-inm-unidad" className="gw-inm__form" onSubmit={submit} noValidate>
        <Field label="Nombre" error={errors.nombre}>
          {(props) => <input {...props} className="gw-input" value={nombre} onChange={(event) => setNombre(event.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Superficie útil (m²)" error={errors.m2}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="decimal" value={m2} onChange={(event) => setM2(event.target.value)} />}
        </Field>
        <Field label="Precio de lista (UF)" error={errors.precio}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="decimal" value={precio} onChange={(event) => setPrecio(event.target.value)} />}
        </Field>
        <label className="gw-inm__check">
          <input type="checkbox" checked={credito} onChange={(event) => setCredito(event.target.checked)} />
          El comprador paga el saldo con crédito hipotecario
        </label>
      </form>
    </Modal>
  );
}
