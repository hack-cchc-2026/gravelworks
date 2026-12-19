import { Pencil, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatDay, type Day } from '../gestion/dates';
import { ConfirmDelete, Modal } from '../gestion/Modal';
import { agregarHito, cumplirHito, editarCosto, editarHito, quitarHito, reabrirHito } from './acciones';
import { FoldedNotice } from '../ui/FoldedNotice';
import { Field, StateBadge } from './common';
import { dayOrNull, millones, newId, parseAmount, textValue } from './format';
import { alertas, avanceEtapa, costoReal, hitosDe, leerEtapa, leerHito } from './model';
import { ETAPAS, ETAPA_LABEL, type Cadena, type EtapaId, type Hito } from './types';

type Props = { cadena: Cadena; today: Day; change: (change: (cadena: Cadena) => Cadena) => void };

type Dialog = { kind: 'hito'; etapa: EtapaId; hito: Hito | null } | { kind: 'costo'; etapa: EtapaId } | null;

/** The chain as a line of stages with their state, and under it each stage with its milestones, alerts and cost. */
export function CadenaView({ cadena, today, change }: Props) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const avisos = alertas(cadena, today);

  return (
    <div className="gw-inm__stack">
      {avisos.length > 0 && (
        <section aria-label="Alertas de la cadena">
          <FoldedNotice count={avisos.length === 1 ? '1 alerta' : `${avisos.length} alertas`} first={avisos[0].texto} danger={avisos.some((aviso) => aviso.nivel === 'alta')}>
            <ul className="gw-inm__alert-list">
              {avisos.map((aviso) => (
                <li key={aviso.id}>
                  <strong>{aviso.nivel === 'alta' ? 'Urgente' : 'Atención'}.</strong> {aviso.texto} <span className="gw-inm__alert-stage">({ETAPA_LABEL[aviso.etapa]})</span>
                </li>
              ))}
            </ul>
          </FoldedNotice>
        </section>
      )}

      <ol className="gw-inm__line" aria-label="Etapas de la cadena">
        {ETAPAS.map((etapa, index) => {
          const avance = avanceEtapa(cadena, etapa);
          return (
            <li key={etapa} className="gw-inm__step">
              <a href={`#gw-inm-etapa-${etapa}`} className="gw-inm__step-link">
                <span className="gw-inm__step-n gw-num">{index + 1}</span>
                <span className="gw-inm__step-name">{ETAPA_LABEL[etapa]}</span>
                <StateBadge state={leerEtapa(cadena, etapa, today)} />
                <span className="gw-muted gw-num">
                  {avance.hechos} de {avance.total}
                </span>
              </a>
            </li>
          );
        })}
      </ol>

      {ETAPAS.map((etapa) => (
        <EtapaCard key={etapa} cadena={cadena} etapa={etapa} today={today} onHito={(hito) => setDialog({ kind: 'hito', etapa, hito })} onCosto={() => setDialog({ kind: 'costo', etapa })} change={change} />
      ))}

      {dialog?.kind === 'hito' && <HitoDialog etapa={dialog.etapa} hito={dialog.hito} onSave={(next) => change(next)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'costo' && <CostoDialog cadena={cadena} etapa={dialog.etapa} onSave={(next) => change(next)} onClose={() => setDialog(null)} />}
    </div>
  );
}

function EtapaCard({ cadena, etapa, today, onHito, onCosto, change }: { cadena: Cadena; etapa: EtapaId; today: Day; onHito: (hito: Hito | null) => void; onCosto: () => void; change: Props['change'] }) {
  const hitos = hitosDe(cadena, etapa);
  const avance = avanceEtapa(cadena, etapa);
  const costo = cadena.costos[etapa];
  const real = costoReal(cadena, etapa);
  const budget = costo.presupuestado;
  const diff = budget !== null && budget > 0 ? real - budget : null;
  return (
    <section id={`gw-inm-etapa-${etapa}`} className="gw-card gw-card--clip gw-inm__etapa" aria-labelledby={`gw-inm-h-${etapa}`}>
      <header className="gw-inm__etapa-head">
        <div>
          <h2 id={`gw-inm-h-${etapa}`} className="gw-inm__h2">
            {ETAPA_LABEL[etapa]}
          </h2>
          <p className="gw-muted">
            {avance.hechos} de {avance.total} {avance.total === 1 ? 'hito' : 'hitos'} ({avance.porcentaje} %)
          </p>
        </div>
        <StateBadge state={leerEtapa(cadena, etapa, today)} />
      </header>

      <div className="gw-inm__scroll">
        <table className="gw-inm__table">
          <caption className="gw-sr-only">Hitos de {ETAPA_LABEL[etapa]}</caption>
          <thead>
            <tr>
              <th scope="col">Hito</th>
              <th scope="col">Responsable</th>
              <th scope="col">Plan</th>
              <th scope="col">Real</th>
              <th scope="col">Estado</th>
              <th scope="col">
                <span className="gw-sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {hitos.map((hito) => {
              const lectura = leerHito(hito, today);
              return (
                <tr key={hito.id}>
                  <th scope="row" className="gw-inm__title-cell">
                    <span>{hito.titulo}</span>
                    {hito.documentos.length > 0 && <span className="gw-muted gw-inm__docs">Documentos: {hito.documentos.join(', ')}</span>}
                  </th>
                  <td>{hito.responsable}</td>
                  <td className="gw-num">{formatDay(hito.plan)}</td>
                  <td className="gw-num">{formatDay(hito.real)}</td>
                  <td>
                    <StateBadge state={lectura.vista} />
                    {lectura.atrasoDias > 0 && (
                      <span className="gw-muted gw-inm__delay">
                        {lectura.vista === 'cumplido' ? `Se cumplió con ${lectura.atrasoDias} días de atraso` : `${lectura.atrasoDias} días de atraso`}
                      </span>
                    )}
                  </td>
                  <td className="gw-inm__actions">
                    {hito.estado === 'cumplido' ? (
                      <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Reabrir «${hito.titulo}»`} onClick={() => change((current) => reabrirHito(current, hito.id))}>
                        Reabrir
                      </button>
                    ) : (
                      <button type="button" className="gw-btn gw-btn--sm" aria-label={`Marcar cumplido «${hito.titulo}»`} onClick={() => change((current) => cumplirHito(current, hito.id, today))}>
                        Marcar cumplido
                      </button>
                    )}
                    <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Editar «${hito.titulo}»`} onClick={() => onHito(hito)}>
                      <Pencil aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <footer className="gw-inm__etapa-foot">
        <p className="gw-inm__cost">
          <span className="gw-muted">Presupuestado</span> <span className="gw-num">{budget === null ? 'Por cargar' : millones(budget)}</span>
          <span className="gw-inm__dot" aria-hidden="true" />
          <span className="gw-muted">Real</span> <span className="gw-num">{millones(real)}</span>
          {diff !== null && real > 0 && (
            <span className={diff > 0 ? 'gw-inm__over' : 'gw-muted'}>
              {diff > 0 ? `${millones(diff)} sobre lo presupuestado` : diff < 0 ? `${millones(-diff)} bajo lo presupuestado` : 'Según lo presupuestado'}
            </span>
          )}
        </p>
        <div className="gw-inm__foot-actions">
          <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={onCosto}>
            Editar costo
          </button>
          <button type="button" className="gw-btn gw-btn--sm" onClick={() => onHito(null)}>
            <Plus aria-hidden="true" />
            Agregar hito
          </button>
        </div>
      </footer>
    </section>
  );
}

type HitoDialogProps = { etapa: EtapaId; hito: Hito | null; onSave: (change: (cadena: Cadena) => Cadena) => void; onClose: () => void };

function HitoDialog({ etapa, hito, onSave, onClose }: HitoDialogProps) {
  const [titulo, setTitulo] = useState(hito?.titulo ?? '');
  const [responsable, setResponsable] = useState(hito?.responsable ?? '');
  const [plan, setPlan] = useState(textValue(hito?.plan ?? null));
  const [real, setReal] = useState(textValue(hito?.real ?? null));
  const [documentos, setDocumentos] = useState(hito?.documentos.join(', ') ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (titulo.trim() === '') found.titulo = 'Escribe el nombre del hito.';
    if (hito?.estado === 'cumplido' && dayOrNull(real) === null) found.real = 'Escribe el día en que se cumplió.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const patch = {
      titulo: titulo.trim(),
      responsable: responsable.trim(),
      plan: dayOrNull(plan),
      documentos: documentos.split(',').map((item) => item.trim()).filter(Boolean),
    };
    onSave((cadena) => {
      if (!hito) return agregarHito(cadena, { id: newId('h'), etapa, estado: 'pendiente', real: null, ...patch });
      const edited = editarHito(cadena, hito.id, patch);
      // The day it was met can be corrected; the recepción definitiva follows it.
      return hito.estado === 'cumplido' && real !== hito.real ? cumplirHito(edited, hito.id, real) : edited;
    });
    onClose();
  }

  if (asking && hito) {
    return (
      <ConfirmDelete
        title="Quitar el hito"
        message={`Se quita «${hito.titulo}» de la cadena. Los demás hitos no cambian.`}
        action="Quitar hito"
        onClose={() => setAsking(false)}
        onConfirm={() => {
          onSave((cadena) => quitarHito(cadena, hito.id));
          onClose();
        }}
      />
    );
  }

  return (
    <Modal
      title={hito ? 'Editar hito' : `Agregar hito a ${ETAPA_LABEL[etapa]}`}
      onClose={onClose}
      foot={
        <>
          {hito && (
            <button type="button" className="gw-btn gw-btn--danger gw-inm__foot-left" onClick={() => setAsking(true)}>
              Quitar hito
            </button>
          )}
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-hito" className="gw-btn gw-btn--primary">
            Guardar hito
          </button>
        </>
      }
    >
      <form id="gw-inm-hito" className="gw-inm__form" onSubmit={submit} noValidate>
        <Field label="Hito" error={errors.titulo}>
          {(props) => <input {...props} className="gw-input" value={titulo} onChange={(event) => setTitulo(event.target.value)} autoComplete="off" />}
        </Field>
        <Field label="Responsable">{(props) => <input {...props} className="gw-input" value={responsable} onChange={(event) => setResponsable(event.target.value)} autoComplete="off" />}</Field>
        <Field label="Día planificado">{(props) => <input {...props} type="date" className="gw-input" value={plan} onChange={(event) => setPlan(event.target.value)} />}</Field>
        {hito?.estado === 'cumplido' && (
          <Field label="Día en que se cumplió" error={errors.real}>
            {(props) => <input {...props} type="date" className="gw-input" value={real} onChange={(event) => setReal(event.target.value)} />}
          </Field>
        )}
        <Field label="Documentos" hint="Solo se anota el nombre; separa varios con comas. El archivo se guarda donde ya lo tengas.">
          {(props) => <input {...props} className="gw-input" value={documentos} onChange={(event) => setDocumentos(event.target.value)} autoComplete="off" />}
        </Field>
      </form>
    </Modal>
  );
}

function CostoDialog({ cadena, etapa, onSave, onClose }: { cadena: Cadena; etapa: EtapaId; onSave: (change: (cadena: Cadena) => Cadena) => void; onClose: () => void }) {
  const costo = cadena.costos[etapa];
  const derived = etapa === 'construccion';
  const [presupuestado, setPresupuestado] = useState(costo.presupuestado === null ? '' : String(costo.presupuestado));
  const [real, setReal] = useState(String(costo.real));
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const budget = presupuestado.trim() === '' ? null : parseAmount(presupuestado);
    const spent = parseAmount(real);
    if (presupuestado.trim() !== '' && budget === null) found.presupuestado = 'Escribe un monto de 0 o más, o déjalo vacío si aún no lo cargas.';
    if (!derived && spent === null) found.real = 'Escribe un monto de 0 o más.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave((current) => editarCosto(current, etapa, budget, derived ? costo.real : (spent as number)));
    onClose();
  }

  return (
    <Modal
      title={`Costo de ${ETAPA_LABEL[etapa]}`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="gw-inm-costo" className="gw-btn gw-btn--primary">
            Guardar costo
          </button>
        </>
      }
    >
      <form id="gw-inm-costo" className="gw-inm__form" onSubmit={submit} noValidate>
        <Field label="Presupuestado, sin IVA ($)" error={errors.presupuestado} hint={derived ? 'Parte en el monto adjudicado.' : 'Vacío significa que aún no lo cargas.'}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={presupuestado} onChange={(event) => setPresupuestado(event.target.value)} />}
        </Field>
        <Field label="Real, sin IVA ($)" error={errors.real} hint={derived ? 'En construcción sale de los estados de pago.' : undefined}>
          {(props) => <input {...props} className="gw-input gw-input--num" inputMode="numeric" value={derived ? String(costoReal(cadena, etapa)) : real} disabled={derived} onChange={(event) => setReal(event.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
