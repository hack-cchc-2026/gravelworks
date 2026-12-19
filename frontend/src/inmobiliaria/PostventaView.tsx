import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatDay, relativeDay, type Day } from '../gestion/dates';
import { ConfirmDelete, Modal } from '../gestion/Modal';
import { agregarReclamo, cerrarReclamo, editarUnidad, fijarRecepcion, quitarReclamo, reabrirReclamo } from './acciones';
import { Field, GarantiaBadge } from './common';
import { dayOrNull, newId, textValue } from './format';
import { garantias, garantiasTerminaciones } from './model';
import { RECLAMO_TIPOS, RECLAMO_TIPO_LABEL, type Cadena, type Reclamo, type ReclamoTipo } from './types';

type Props = { cadena: Cadena; today: Day; change: (change: (cadena: Cadena) => Cadena) => void };

/** The legal guarantees by term, and the claims of the buyers until the project closes. */
export function PostventaView({ cadena, today, change }: Props) {
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<Reclamo | null>(null);
  const lista = garantias(cadena, today);
  const unidades = garantiasTerminaciones(cadena, today);
  const abiertos = cadena.reclamos.filter((reclamo) => !reclamo.cierre).length;
  const nombreUnidad = (id: string | null) => cadena.unidades.find((unidad) => unidad.id === id)?.nombre ?? 'Edificio completo';

  return (
    <div className="gw-inm__stack">
      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-garantias-h">
        <header className="gw-inm__etapa-head">
          <div>
            <h2 id="gw-inm-garantias-h" className="gw-inm__h2">
              Garantías legales
            </h2>
            <p className="gw-muted">
              Artículo 18 de la Ley General de Urbanismo y Construcciones (modificado por la Ley 20.016): 10 años para fallas que afecten la estructura soportante, 5 para elementos constructivos e instalaciones y 3 para
              terminaciones. Los años son supuestos que puedes editar; confírmalos con tu asesor legal.
            </p>
          </div>
        </header>
        <div className="gw-inm__field-row">
          <Field label="Recepción municipal definitiva" hint="De aquí corren las garantías de estructura e instalaciones. Se llena sola al cumplir ese hito en la cadena.">
            {(props) => <input {...props} type="date" className="gw-input" value={textValue(cadena.recepcionDefinitiva)} onChange={(event) => change((c) => fijarRecepcion(c, dayOrNull(event.target.value)))} />}
          </Field>
        </div>
        <div className="gw-inm__scroll">
          <table className="gw-inm__table">
            <caption className="gw-sr-only">Garantías legales y su vencimiento</caption>
            <thead>
              <tr>
                <th scope="col">Garantía</th>
                <th scope="col" className="gw-inm__num">Años</th>
                <th scope="col">Corre desde</th>
                <th scope="col">Vence</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((garantia) => (
                <tr key={garantia.id}>
                  <th scope="row">{garantia.label}</th>
                  <td className="gw-inm__num gw-num">{garantia.anos}</td>
                  <td>
                    {garantia.inicio ? formatDay(garantia.inicio) : 'Aún no corre'}
                    <span className="gw-muted gw-inm__docs">Desde {garantia.desde}</span>
                  </td>
                  <td className="gw-num">
                    {garantia.vence ? formatDay(garantia.vence) : 'Sin fecha'}
                    {garantia.vence && <span className="gw-muted gw-inm__docs">{relativeDay(today, garantia.vence)}</span>}
                  </td>
                  <td>
                    <GarantiaBadge state={garantia.estado} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-term-h">
        <header className="gw-inm__etapa-head">
          <div>
            <h2 id="gw-inm-term-h" className="gw-inm__h2">
              Terminaciones por unidad
            </h2>
            <p className="gw-muted">Cada unidad cuenta sus años desde su inscripción a nombre del comprador en el Conservador de Bienes Raíces.</p>
          </div>
        </header>
        {unidades.length === 0 ? (
          <p className="gw-muted gw-inm__empty">Aún no hay unidades. Agrégalas en Ventas.</p>
        ) : (
          <div className="gw-inm__scroll">
            <table className="gw-inm__table">
              <caption className="gw-sr-only">Garantía de terminaciones por unidad</caption>
              <thead>
                <tr>
                  <th scope="col">Unidad</th>
                  <th scope="col">Inscripción</th>
                  <th scope="col">Vence</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {unidades.map(({ unidad, vence, estado }) => (
                  <tr key={unidad.id}>
                    <th scope="row">{unidad.nombre}</th>
                    <td>
                      <input
                        type="date"
                        className="gw-input gw-input--sm gw-inm__date"
                        aria-label={`Día de inscripción de ${unidad.nombre}`}
                        value={textValue(unidad.fechaInscripcion)}
                        onChange={(event) => change((c) => editarUnidad(c, unidad.id, { fechaInscripcion: dayOrNull(event.target.value) }))}
                      />
                    </td>
                    <td className="gw-num">{vence ? formatDay(vence) : 'Sin fecha'}</td>
                    <td>
                      <GarantiaBadge state={estado} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="gw-card gw-card--clip" aria-labelledby="gw-inm-reclamos-h">
        <header className="gw-inm__etapa-head">
          <div>
            <h2 id="gw-inm-reclamos-h" className="gw-inm__h2">
              Reclamos
            </h2>
            <p className="gw-muted">{cadena.reclamos.length === 0 ? 'Sin reclamos registrados' : `${abiertos} ${abiertos === 1 ? 'abierto' : 'abiertos'} de ${cadena.reclamos.length}`}</p>
          </div>
          <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Nuevo reclamo
          </button>
        </header>
        {cadena.reclamos.length > 0 && (
          <div className="gw-inm__scroll">
            <table className="gw-inm__table">
              <caption className="gw-sr-only">Reclamos de postventa</caption>
              <thead>
                <tr>
                  <th scope="col">Reclamo</th>
                  <th scope="col">Unidad</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Ingreso</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className="gw-sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cadena.reclamos.map((reclamo) => (
                  <tr key={reclamo.id}>
                    <th scope="row" className="gw-inm__title-cell">
                      <span>{reclamo.descripcion || 'Reclamo'}</span>
                    </th>
                    <td>{nombreUnidad(reclamo.unidadId)}</td>
                    <td>{RECLAMO_TIPO_LABEL[reclamo.tipo]}</td>
                    <td className="gw-num">{formatDay(reclamo.fecha)}</td>
                    <td>{reclamo.cierre ? `Cerrado el ${formatDay(reclamo.cierre)}` : 'Abierto'}</td>
                    <td className="gw-inm__actions">
                      {reclamo.cierre ? (
                        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Reabrir el reclamo «${reclamo.descripcion}»`} onClick={() => change((c) => reabrirReclamo(c, reclamo.id))}>
                          Reabrir
                        </button>
                      ) : (
                        <button type="button" className="gw-btn gw-btn--sm" aria-label={`Cerrar el reclamo «${reclamo.descripcion}»`} onClick={() => change((c) => cerrarReclamo(c, reclamo.id, today))}>
                          Cerrar
                        </button>
                      )}
                      <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Quitar el reclamo «${reclamo.descripcion}»`} onClick={() => setAsking(reclamo)}>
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

      {adding && <ReclamoDialog cadena={cadena} today={today} onSave={change} onClose={() => setAdding(false)} />}
      {asking && (
        <ConfirmDelete
          title="Quitar el reclamo"
          message={`Se quita el reclamo «${asking.descripcion}». Si solo lo resolviste, ciérralo en vez de quitarlo.`}
          action="Quitar reclamo"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            change((c) => quitarReclamo(c, asking.id));
            setAsking(null);
          }}
        />
      )}
    </div>
  );
}

function ReclamoDialog({ cadena, today, onSave, onClose }: { cadena: Cadena; today: Day; onSave: Props['change']; onClose: () => void }) {
  const [descripcion, setDescripcion] = useState('');
  const [tipo, setTipo] = useState<ReclamoTipo>('terminaciones');
  const [unidadId, setUnidadId] = useState('');
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (descripcion.trim() === '') {
      setError('Describe el reclamo.');
      return;
    }
    onSave((current) => agregarReclamo(current, { id: newId('r'), unidadId: unidadId || null, tipo, descripcion: descripcion.trim(), fecha: today, cierre: null }));
    onClose();
  }

  return (
    <Modal
      title="Nuevo reclamo"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-reclamo" className="gw-btn gw-btn--primary">
            Guardar reclamo
          </button>
        </>
      }
    >
      <form id="gw-inm-reclamo" className="gw-inm__form" onSubmit={submit} noValidate>
        <Field label="Qué falla" error={error}>
          {(props) => <input {...props} className="gw-input" value={descripcion} onChange={(event) => setDescripcion(event.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Tipo" hint="Define a qué garantía legal corresponde.">
          {(props) => (
            <select {...props} className="gw-select" value={tipo} onChange={(event) => setTipo(event.target.value as ReclamoTipo)}>
              {RECLAMO_TIPOS.map((item) => (
                <option key={item} value={item}>
                  {RECLAMO_TIPO_LABEL[item]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Unidad">
          {(props) => (
            <select {...props} className="gw-select" value={unidadId} onChange={(event) => setUnidadId(event.target.value)}>
              <option value="">Edificio completo</option>
              {cadena.unidades.map((unidad) => (
                <option key={unidad.id} value={unidad.id}>
                  {unidad.nombre}
                </option>
              ))}
            </select>
          )}
        </Field>
      </form>
    </Modal>
  );
}
