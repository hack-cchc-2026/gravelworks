import { useId, useState } from 'react';
import { parsePrice } from '../../itemizado/money';
import { Modal } from '../../gestion/Modal';
import { ConfirmAction } from '../ConfirmAction';
import { isDay, type Day } from '../dates';
import type { Invitee } from '../model';
import { setCorreccion, useAjustes } from './ajustes';
import { condicionesDe } from './corregir';
import { formatFechaCompleta, formatNumero } from './numeros';
import { leerCondiciones } from './leer';
import { notasDe } from './alertas';
import { TIPO_LABEL, type Condicion, type Correccion } from './types';
import './condiciones.css';

/** The longest note kept: a quote pasted whole fits, a book does not. */
export const NOTAS_MAXIMO = 4000;

type CondicionesNotasProps = {
  projectId: string;
  invitee: Invitee;
  today: Day;
  disabled?: boolean;
  onNotes: (notes: string) => void;
};

/**
 * The notes of a quote («Notas y condiciones de la cotización») and, under them, what was read in them: each condition as a tag with
 * its type and its value. Passing over a tag shows its piece in the text; clicking it opens a place to correct the value or to say
 * it is not a condition. Reading never changes a price.
 */
export function CondicionesNotas({ projectId, invitee, today, disabled = false, onNotes }: CondicionesNotasProps) {
  const areaId = useId();
  const ayudaId = useId();
  const ajustes = useAjustes(projectId);
  const [activa, setActiva] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState(false);

  const notas = notasDe(invitee);
  const contexto = { hoy: today, recibidoEl: invitee.receivedAt };
  const correcciones = ajustes.correcciones[invitee.id];
  const condiciones = condicionesDe(notas, contexto, correcciones);
  const ignoradas = leerCondiciones(notas, contexto).filter((condicion) => correcciones?.[condicion.clave]?.ignorar === true);
  const abierta = condiciones.find((condicion) => condicion.id === editando) ?? null;

  function guardar(condicion: Condicion, correccion: Correccion) {
    ajustes.update((actual) => setCorreccion(actual, invitee.id, condicion.clave, { ...(actual.correcciones[invitee.id]?.[condicion.clave] ?? {}), ...correccion }));
    setEditando(null);
  }

  function restaurar() {
    ajustes.update((actual) => {
      let siguiente = actual;
      for (const condicion of ignoradas) siguiente = setCorreccion(siguiente, invitee.id, condicion.clave, null);
      return siguiente;
    });
  }

  const resumen = notas.trim() === '' ? 'Sin condiciones' : condiciones.length === 0 ? 'No se leyó ninguna condición' : condiciones.length === 1 ? '1 condición leída' : `${condiciones.length} condiciones leídas`;

  function cerrar() {
    setDialogo(false);
    setEditando(null);
    setActiva(null);
  }

  return (
    <section className="gw-cond" aria-label={`Condiciones de ${invitee.name}`}>
      <div className="gw-cond__summary">
        <span className={notas.trim() === '' ? 'gw-muted' : undefined}>{resumen}</span>
        <button type="button" className="gw-btn gw-btn--sm" aria-haspopup="dialog" onClick={() => setDialogo(true)}>
          Condiciones
        </button>
      </div>
      {dialogo && (
        <Modal
          title={`Condiciones de ${invitee.name || 'este invitado'}`}
          wide
          onClose={cerrar}
          foot={
            <button type="button" className="gw-btn gw-btn--primary" onClick={cerrar}>
              Listo
            </button>
          }
        >
          <div className="gw-cond">
            <div className="gw-field">
              <label className="gw-label" htmlFor={areaId}>
                Notas y condiciones de la cotización
              </label>
              <textarea
                id={areaId}
                className="gw-textarea gw-cond__area"
                rows={5}
                maxLength={NOTAS_MAXIMO}
                disabled={disabled}
                aria-describedby={ayudaId}
                value={notas}
                onChange={(event) => onNotes(event.target.value.normalize('NFC'))}
              />
              <p id={ayudaId} className="gw-hint">
                Pega el texto o las condiciones que vienen en la cotización de {invitee.name || 'este invitado'}: validez, tipo de cambio, IVA, lo que no incluye. Se leen
                aquí mismo y no cambian ningún precio.
              </p>
            </div>

            {notas.trim() !== '' && (
              <div className="gw-cond__read">
                <h3 className="gw-cond__title">
                  Lo que se leyó <span className="gw-badge">{condiciones.length}</span>
                </h3>
                {condiciones.length === 0 ? (
                  <p className="gw-muted">No se leyó ninguna condición en este texto.</p>
                ) : (
                  <ul className="gw-cond__tags" aria-label="Condiciones leídas">
                    {condiciones.map((condicion) => (
                      <li key={condicion.id}>
                        <button
                          type="button"
                          className={`gw-cond__tag${editando === condicion.id ? ' is-open' : ''}${condicion.confianza === 'media' ? ' is-media' : ''}`}
                          aria-expanded={editando === condicion.id}
                          aria-label={`${conTipo(condicion) ? `${TIPO_LABEL[condicion.tipo]}: ` : ''}${condicion.etiqueta}${condicion.confianza === 'media' ? ', confianza media' : ''}. Corregir`}
                          onMouseEnter={() => setActiva(condicion.id)}
                          onMouseLeave={() => setActiva((actual) => (actual === condicion.id ? null : actual))}
                          onFocus={() => setActiva(condicion.id)}
                          onBlur={() => setActiva((actual) => (actual === condicion.id ? null : actual))}
                          onClick={() => setEditando((actual) => (actual === condicion.id ? null : condicion.id))}
                        >
                          {conTipo(condicion) && <span className="gw-cond__tag-type">{TIPO_LABEL[condicion.tipo]}</span>}
                          <span>{condicion.etiqueta}</span>
                          {condicion.confianza === 'media' && <span className="gw-cond__tag-note">revisa</span>}
                          {condicion.corregida && <span className="gw-cond__tag-note">corregida</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {abierta && (
                  <EditorDeCondicion
                    key={abierta.id}
                    condicion={abierta}
                    onSave={(correccion) => guardar(abierta, correccion)}
                    onClose={() => setEditando(null)}
                    onNotACondition={() => {
                      ajustes.update((actual) => setCorreccion(actual, invitee.id, abierta.clave, { ignorar: true }));
                      setEditando(null);
                      setActiva(null);
                    }}
                    onReset={() => {
                      ajustes.update((actual) => setCorreccion(actual, invitee.id, abierta.clave, null));
                      setEditando(null);
                    }}
                  />
                )}

                {condiciones.length > 0 && <TextoLeido texto={notas} condiciones={condiciones} activa={activa} />}

                {ignoradas.length > 0 && (
                  <p className="gw-hint">
                    {ignoradas.length === 1 ? 'Marcaste 1 frase como «No es una condición».' : `Marcaste ${ignoradas.length} frases como «No es una condición».`}{' '}
                    <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={restaurar}>
                      Volver a leerlas
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </section>
  );
}

/** The tag says its type apart unless the value already starts with it («Validez: 15 días»). */
const conTipo = (condicion: Condicion) => !condicion.etiqueta.startsWith(TIPO_LABEL[condicion.tipo]);

/** The text with what was read marked, and the piece of the tag under the cursor marked stronger. */
function TextoLeido({ texto, condiciones, activa }: { texto: string; condiciones: readonly Condicion[]; activa: string | null }) {
  const cortes = new Set<number>([0, texto.length]);
  for (const condicion of condiciones) {
    cortes.add(condicion.inicio);
    cortes.add(condicion.fin);
  }
  const posiciones = [...cortes].filter((posicion) => posicion >= 0 && posicion <= texto.length).sort((a, b) => a - b);
  const piezas = [];
  for (let i = 0; i < posiciones.length - 1; i += 1) {
    const [desde, hasta] = [posiciones[i], posiciones[i + 1]];
    const cubren = condiciones.filter((condicion) => condicion.inicio <= desde && condicion.fin >= hasta);
    const resaltada = cubren.some((condicion) => condicion.id === activa);
    const trozo = texto.slice(desde, hasta);
    piezas.push(
      cubren.length === 0 ? (
        <span key={desde}>{trozo}</span>
      ) : (
        <mark key={desde} className={resaltada ? 'gw-cond__mark is-active' : 'gw-cond__mark'}>
          {trozo}
        </mark>
      ),
    );
  }
  return (
    <p className="gw-cond__text" aria-label="Texto con las condiciones marcadas">
      {piezas}
    </p>
  );
}

type EditorProps = {
  condicion: Condicion;
  onSave: (correccion: Correccion) => void;
  onClose: () => void;
  onNotACondition: () => void;
  onReset: () => void;
};

const MENSAJE_NUMERO = 'Escribe un número mayor que 0.';

/** What can be corrected of a condition, and the way out: «No es una condición». */
function EditorDeCondicion({ condicion, onSave, onClose, onNotACondition, onReset }: EditorProps) {
  const campoId = useId();
  const errorId = useId();
  const [error, setError] = useState<string | null>(null);

  const campo = campoDe(condicion);
  const [texto, setTexto] = useState(campo.kind === 'numero' ? campo.inicial : campo.kind === 'fecha' ? campo.inicial : '');
  const [incluido, setIncluido] = useState(condicion.tipo === 'iva' ? condicion.valor.incluido : false);

  function enviar() {
    if (campo.kind === 'numero') {
      const leido = parsePrice(texto);
      if (!leido.ok || leido.value === null || !(leido.value > 0)) return setError(MENSAJE_NUMERO);
      return onSave({ numero: leido.value });
    }
    if (campo.kind === 'fecha') {
      if (!isDay(texto)) return setError('Escribe una fecha.');
      return onSave({ fecha: texto });
    }
    if (campo.kind === 'iva') return onSave({ incluido });
    return onClose();
  }

  return (
    <div
      className="gw-cond__editor"
      role="group"
      aria-label={`Corregir ${condicion.etiqueta}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <p className="gw-cond__quote">
        Dice: «{condicion.fragmento}»
        {condicion.tipo === 'validez' && condicion.valor.vence && <strong> · Vence el {formatFechaCompleta(condicion.valor.vence)}</strong>}
      </p>
      {condicion.avisos.map((aviso) => (
        <p key={aviso} className="gw-hint">
          {aviso}
        </p>
      ))}
      {campo.kind !== 'ninguno' && (
        <div className="gw-field gw-cond__field">
          <label className="gw-label" htmlFor={campoId}>
            {campo.label}
          </label>
          {campo.kind === 'iva' ? (
            <select id={campoId} className="gw-select" value={incluido ? 'con' : 'neto'} onChange={(event) => setIncluido(event.target.value === 'con')}>
              <option value="neto">Valores netos, sin IVA</option>
              <option value="con">IVA incluido</option>
            </select>
          ) : (
            <input
              id={campoId}
              type={campo.kind === 'fecha' ? 'date' : 'text'}
              inputMode={campo.kind === 'numero' ? 'decimal' : undefined}
              autoComplete="off"
              className="gw-input gw-input--sm gw-input--num"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              value={texto}
              onChange={(event) => {
                setTexto(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  enviar();
                }
              }}
            />
          )}
          {error && (
            <p id={errorId} className="gw-field-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      <div className="gw-cond__actions">
        {campo.kind !== 'ninguno' && (
          <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" onClick={enviar}>
            Guardar valor
          </button>
        )}
        <button type="button" className="gw-btn gw-btn--sm" onClick={onClose}>
          Cerrar
        </button>
        <ConfirmAction
          triggerLabel="No es una condición"
          triggerClassName="gw-btn gw-btn--text gw-btn--sm"
          dialogLabel={`No es una condición: ${condicion.etiqueta}`}
          message={`¿Marcar «${condicion.fragmento}» como que no es una condición? Deja de leerse y de generar alertas; puedes volver a leerla después.`}
          confirmLabel="No es condición"
          tone="primary"
          onConfirm={onNotACondition}
        />
        {condicion.corregida && (
          <ConfirmAction
            triggerLabel="Volver al valor leído"
            dialogLabel={`Volver al valor leído: ${condicion.etiqueta}`}
            message="¿Descartar tu corrección y usar el valor que se leyó en el texto?"
            confirmLabel="Volver"
            tone="primary"
            onConfirm={onReset}
          />
        )}
      </div>
    </div>
  );
}

type Campo = { kind: 'numero'; label: string; inicial: string } | { kind: 'fecha'; label: string; inicial: string } | { kind: 'iva'; label: string } | { kind: 'ninguno' };

function campoDe(condicion: Condicion): Campo {
  switch (condicion.tipo) {
    case 'validez':
      return condicion.valor.fecha !== null
        ? { kind: 'fecha', label: 'Válida hasta', inicial: condicion.valor.fecha }
        : { kind: 'numero', label: condicion.valor.habiles ? 'Días hábiles de validez' : 'Días de validez', inicial: formatNumero(condicion.valor.dias ?? 0) };
    case 'tipo-cambio':
      return { kind: 'numero', label: 'Valor en pesos', inicial: condicion.valor.valor === null ? '' : formatNumero(condicion.valor.valor) };
    case 'entrega':
      return { kind: 'numero', label: condicion.valor.habiles ? 'Días hábiles de entrega' : 'Días de entrega', inicial: formatNumero(condicion.valor.dias) };
    case 'pago':
      if (condicion.valor.forma === 'anticipo') return { kind: 'numero', label: 'Porcentaje de anticipo', inicial: formatNumero(condicion.valor.porcentaje ?? 0) };
      if (condicion.valor.forma === 'plazo') return { kind: 'numero', label: 'Días de plazo de pago', inicial: formatNumero(condicion.valor.dias ?? 0) };
      return { kind: 'ninguno' };
    case 'iva':
      return { kind: 'iva', label: 'Cómo vienen los valores' };
    default:
      return { kind: 'ninguno' };
  }
}
