import { CalendarArrowDown, Copy, Mail } from 'lucide-react';
import { useMemo, useState } from 'react';
import { plural } from '../lib/format';
import type { Day } from '../gestion/dates';
import { Modal } from '../gestion/Modal';
import type { CargaEquipo, TareaAsignada } from './carga';
import { textoUltimoAviso } from './modelo';
import { MAILTO_LARGO, icsParaPersona, mailtoHref, resumenParaPersona } from './resumen';
import type { Aviso, PersonaDirectorio } from './types';

/** Puts a text in the clipboard. `false` when the browser does not allow it. */
async function copiarTexto(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Downloads a text as a file. The browser saves it; nothing is sent anywhere. */
function descargar(nombre: string, contenido: string, tipo: string): boolean {
  if (typeof URL.createObjectURL !== 'function') return false;
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const link = document.createElement('a');
  link.href = url;
  link.download = nombre;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'persona';

type AvisoProps = {
  persona: PersonaDirectorio;
  tareas: readonly TareaAsignada[];
  today: Day;
  /** Called when the person used «Enviar por correo» or «Copiar»: that is what counts as a notice. */
  onAvisado: (cuantas: number) => void;
  onClose: () => void;
};

/**
 * The notice of one person: their pending tasks written out, ready to send by email, copy for WhatsApp or take to a
 * calendar. The app sends nothing: the email opens in the program of whoever is using it.
 */
export function AvisoDialog({ persona, tareas, today, onAvisado, onClose }: AvisoProps) {
  const resumen = useMemo(() => resumenParaPersona(persona.nombre, tareas, today), [persona.nombre, tareas, today]);
  const correo = persona.correo.trim();
  const href = correo === '' ? null : mailtoHref(correo, resumen.asunto, resumen.cuerpo);
  const [abierto] = useState(() => new Date());
  const ics = useMemo(() => icsParaPersona(persona.nombre, tareas, abierto), [persona.nombre, tareas, abierto]);
  const [estado, setEstado] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  async function copiar() {
    if (await copiarTexto(resumen.whatsapp)) {
      onAvisado(resumen.total);
      setEstado({ tone: 'ok', text: 'Texto copiado: pégalo en WhatsApp.' });
    } else {
      setEstado({ tone: 'error', text: 'No se pudo copiar. Selecciona el texto y cópialo a mano.' });
    }
  }

  return (
    <Modal
      title={`Avisar a ${persona.nombre}`}
      wide
      onClose={onClose}
      foot={
        <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
          Cerrar
        </button>
      }
    >
      <div className="gw-dir__aviso">
        <p className="gw-muted">La app no envía nada. «Enviar por correo» abre tu programa de correo con el mensaje listo y lo envías tú.</p>
        {resumen.vacio ? (
          <p className="gw-alert gw-alert--info" role="status">
            <span>{persona.nombre} no tiene tareas asignadas y pendientes. No hay nada que avisar.</span>
          </p>
        ) : (
          <p className="gw-dir__aviso-counts">
            <span className="gw-badge">{plural(resumen.total, 'tarea', 'tareas')}</span>
            {resumen.vencidas > 0 && <span className="gw-badge gw-badge--danger">{plural(resumen.vencidas, 'vencida', 'vencidas')}</span>}
            {resumen.semana > 0 && <span className="gw-badge gw-badge--warning">{plural(resumen.semana, 'vence esta semana', 'vencen esta semana')}</span>}
          </p>
        )}
        <div className="gw-field">
          <span className="gw-label" id="gw-dir-asunto">
            Asunto
          </span>
          <p className="gw-dir__asunto" aria-labelledby="gw-dir-asunto">
            {resumen.asunto}
          </p>
        </div>
        <div className="gw-field">
          <span className="gw-label" id="gw-dir-texto">
            Mensaje
          </span>
          <pre className="gw-dir__preview" tabIndex={0} aria-labelledby="gw-dir-texto">
            {resumen.cuerpo}
          </pre>
        </div>
        <div className="gw-dir__actions">
          {href !== null && !resumen.vacio ? (
            <a className="gw-btn gw-btn--primary" href={href} onClick={() => onAvisado(resumen.total)}>
              <Mail aria-hidden="true" />
              Enviar por correo
            </a>
          ) : (
            <button type="button" className="gw-btn gw-btn--primary" disabled>
              <Mail aria-hidden="true" />
              Enviar por correo
            </button>
          )}
          <button type="button" className="gw-btn" disabled={resumen.vacio} onClick={() => void copiar()}>
            <Copy aria-hidden="true" />
            Copiar
          </button>
          <button
            type="button"
            className="gw-btn"
            disabled={ics === null}
            onClick={() => {
              if (ics && descargar(`tareas-${slug(persona.nombre)}.ics`, ics, 'text/calendar;charset=utf-8')) setEstado({ tone: 'ok', text: 'Calendario descargado.' });
            }}
          >
            <CalendarArrowDown aria-hidden="true" />
            Descargar .ics
          </button>
        </div>
        {correo === '' && !resumen.vacio && <p className="gw-muted">No tiene correo: usa «Copiar» o agrega su correo en «Editar».</p>}
        {href !== null && href.length > MAILTO_LARGO && <p className="gw-muted">El mensaje es largo y algunos programas de correo lo cortan. Si pasa, usa «Copiar» y pégalo en el correo.</p>}
        {ics === null && !resumen.vacio && <p className="gw-muted">Ninguna de sus tareas tiene fecha: no hay nada que poner en un calendario.</p>}
        {estado && (
          <p role="status" className={estado.tone === 'error' ? 'gw-dir__status is-error' : 'gw-dir__status'}>
            {estado.text}
          </p>
        )}
      </div>
    </Modal>
  );
}

type TodosProps = {
  /** The active people with at least one pending task. */
  cargas: readonly CargaEquipo[];
  /** Active people with nothing pending. */
  sinPendientes: number;
  avisos: Readonly<Record<string, Aviso>>;
  today: Day;
  onAvisado: (personaId: string, cuantas: number) => void;
  onClose: () => void;
};

/** Who to notify: the people with pending tasks and an email, and apart those with none. One message each. */
export function AvisarATodosDialog({ cargas, sinPendientes, avisos, today, onAvisado, onClose }: TodosProps) {
  const [estado, setEstado] = useState<string | null>(null);
  const conCorreo = cargas.filter((carga) => carga.persona.correo.trim() !== '');
  const sinCorreo = cargas.filter((carga) => carga.persona.correo.trim() === '');

  async function copiar(carga: CargaEquipo) {
    const resumen = resumenParaPersona(carga.persona.nombre, carga.abiertas, today);
    if (await copiarTexto(resumen.whatsapp)) {
      onAvisado(carga.persona.id, resumen.total);
      setEstado(`Texto de ${carga.persona.nombre} copiado: pégalo en WhatsApp.`);
    } else {
      setEstado('No se pudo copiar.');
    }
  }

  const fila = (carga: CargaEquipo, conLink: boolean) => {
    const resumen = resumenParaPersona(carga.persona.nombre, carga.abiertas, today);
    return (
      <li key={carga.persona.id} className="gw-dir__todos-row">
        <div className="gw-dir__todos-main">
          <span className="gw-dir__name">{carga.persona.nombre}</span>
          <span className="gw-muted">
            {plural(resumen.total, 'tarea', 'tareas')}
            {resumen.vencidas > 0 && `, ${plural(resumen.vencidas, 'vencida', 'vencidas')}`}
            {' · '}
            {textoUltimoAviso(avisos[carga.persona.id])}
          </span>
        </div>
        {conLink && (
          <a
            className="gw-btn gw-btn--sm gw-btn--primary"
            href={mailtoHref(carga.persona.correo, resumen.asunto, resumen.cuerpo)}
            aria-label={`Enviar por correo a ${carga.persona.nombre}`}
            onClick={() => onAvisado(carga.persona.id, resumen.total)}
          >
            <Mail aria-hidden="true" />
            Enviar por correo
          </a>
        )}
        <button type="button" className="gw-btn gw-btn--sm" aria-label={`Copiar el texto de ${carga.persona.nombre}`} onClick={() => void copiar(carga)}>
          <Copy aria-hidden="true" />
          Copiar
        </button>
      </li>
    );
  };

  return (
    <Modal
      title="Avisar a todos con pendientes"
      wide
      onClose={onClose}
      foot={
        <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
          Cerrar
        </button>
      }
    >
      <div className="gw-dir__aviso">
        <p className="gw-muted">Cada persona recibe su propio resumen. La app no envía nada: cada botón abre tu correo o copia el texto, y lo envías tú.</p>
        {cargas.length === 0 ? (
          <p className="gw-alert gw-alert--info" role="status">
            <span>Nadie tiene tareas asignadas y pendientes. No hay a quién avisar.</span>
          </p>
        ) : (
          <>
            <section aria-labelledby="gw-dir-a-avisar">
              <h3 id="gw-dir-a-avisar" className="gw-dir__subtitle">
                A avisar ({conCorreo.length})
              </h3>
              {conCorreo.length === 0 ? <p className="gw-muted">Nadie con pendientes tiene correo.</p> : <ul className="gw-dir__todos">{conCorreo.map((carga) => fila(carga, true))}</ul>}
            </section>
            <section aria-labelledby="gw-dir-sin-correo">
              <h3 id="gw-dir-sin-correo" className="gw-dir__subtitle">
                Sin correo ({sinCorreo.length})
              </h3>
              {sinCorreo.length === 0 ? (
                <p className="gw-muted">Todos los que tienen pendientes tienen correo.</p>
              ) : (
                <>
                  <p className="gw-muted">Agrega su correo en «Editar» o copia el texto para avisarles por WhatsApp.</p>
                  <ul className="gw-dir__todos">{sinCorreo.map((carga) => fila(carga, false))}</ul>
                </>
              )}
            </section>
          </>
        )}
        {sinPendientes > 0 && <p className="gw-muted">{plural(sinPendientes, 'persona activa no tiene', 'personas activas no tienen')} pendientes y no aparece aquí.</p>}
        {estado && (
          <p role="status" className="gw-dir__status">
            {estado}
          </p>
        )}
      </div>
    </Modal>
  );
}
