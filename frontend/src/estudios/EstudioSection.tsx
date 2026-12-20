import { ClipboardList, Pencil } from 'lucide-react';
import { useState } from 'react';
import { paths } from '../app/paths';
import { ESTADO_LABEL, useCartera } from '../cartera/store';
import { todayDay } from '../gestion/dates';
import { formatMoney } from '../itemizado/money';
import { formatDate } from '../lib/format';
import { ProjectActions } from '../project/ProjectLayout';
import { Meter } from '../resumen/Meter';
import type { StudyOverviewSummary } from '../resumen/overview';
import { gestionSource } from '../resumen/sources/gestion';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import { avanceDelEstudio } from './avance';
import { esEjemplo } from './ejemplo';
import { EstudioDialog, type EstudioValues } from './EstudioDialog';
import { cierreDe, cierreTexto, formatAvance, SIN_INICIAR, totalDe } from './estudios';
import { avancePermiso, documentosDe, marcados, REVISAR_OGUC } from './permisos';
import { useEstudio } from './store';
import { isPermiso, TIPO_LABEL } from './tipos';
import './estudios.css';

/**
 * The study of the project at the top of its summary: what kind it is, who asked for it, where it stands and when it
 * closes; for a permit, its file with the municipality and the documents to tick. Unset optional metadata (tipo,
 * mandante, cierre) is omitted rather than shown as «Sin definir» / «Sin indicar»; real study figures (partidas,
 * revision, valued total) show as soon as the backend has them. Its «Tipo y estado» dialog opens from the ⋮ of the
 * head and from the button of the card.
 */
export function EstudioSection({
  projectId,
  avanceTotal,
  studySummary,
}: {
  projectId: string;
  /** Live total percent from `useOverview`, so Resumen never shows a stale «Sin iniciar» on first open. */
  avanceTotal?: number | null;
  /** Backend study figures already known for this project (partidas, revision, valued total). */
  studySummary?: StudyOverviewSummary | null;
}) {
  const { estudio, update } = useEstudio(projectId);
  const cartera = useCartera();
  const [editing, setEditing] = useState(false);
  const today = todayDay();
  const estado = cartera.projects[projectId]?.estado ?? 'estudio';
  const cierreGestion = gestionSource.read(projectId)?.fechas.cierre ?? null;
  const cierre = cierreDe(estudio, cierreGestion);
  const permiso = isPermiso(estudio.tipo);
  const documentos = documentosDe(estudio.tipo, estudio.documentos);
  const fallbackAvance = avanceDelEstudio(projectId);
  const total = permiso ? totalDe(estudio, fallbackAvance) : avanceTotal !== undefined ? avanceTotal : totalDe(estudio, fallbackAvance);
  const open = () => setEditing(true);

  const items: OverflowMenuItem[] = [
    {
      label: 'Tipo y estado',
      icon: <Pencil aria-hidden="true" />,
      onSelect: open,
    },
    {
      label: 'Ver todos los estudios',
      icon: <ClipboardList aria-hidden="true" />,
      to: paths.estudios(),
    },
  ];

  function save(values: EstudioValues) {
    const { estado: nuevoEstado, ...rest } = values;
    update((current) => ({ ...current, ...rest }));
    if (nuevoEstado !== estado) cartera.setEstado(projectId, nuevoEstado);
    setEditing(false);
  }

  function toggle(docId: string, done: boolean) {
    update((current) => ({
      ...current,
      hechos: done ? [...new Set([...current.hechos, docId])] : current.hechos.filter((id) => id !== docId),
    }));
  }

  return (
    <>
      <ProjectActions compactItems={items}>
        <OverflowMenu items={items} label="Acciones del estudio" />
      </ProjectActions>

      <section className="gw-card gw-card--pad gw-estudio" aria-labelledby={`estudio-${projectId}`}>
        <div className="gw-estudio__head">
          <h2 id={`estudio-${projectId}`}>
            Estudio
            {esEjemplo(projectId) && <span className="gw-badge gw-badge--outline">Ejemplo</span>}
          </h2>
          <button type="button" className="gw-btn gw-btn--sm" onClick={open}>
            <Pencil aria-hidden="true" />
            Tipo y estado
          </button>
        </div>

        <dl className="gw-estudio__facts">
          {estudio.tipo !== 'sin-definir' && (
            <div>
              <dt>Tipo</dt>
              <dd>{TIPO_LABEL[estudio.tipo]}</dd>
            </div>
          )}
          {estudio.mandante !== '' && (
            <div>
              <dt>Mandante</dt>
              <dd>{estudio.mandante}</dd>
            </div>
          )}
          <div>
            <dt>Estado</dt>
            <dd>
              <span className={estado === 'adjudicada' ? 'gw-badge gw-badge--success' : 'gw-badge'}>{ESTADO_LABEL[estado]}</span>
            </dd>
          </div>
          {cierre !== null && (
            <div>
              <dt>{permiso ? 'Vencimiento' : 'Cierre'}</dt>
              <dd className="gw-num">{cierreTexto({ cierre, dias: null, estado }, today)}</dd>
            </div>
          )}
          {studySummary && studySummary.totalItems > 0 && (
            <div>
              <dt>Partidas</dt>
              <dd className="gw-num">{studySummary.totalItems}</dd>
            </div>
          )}
          {studySummary?.latestRevision && (
            <div>
              <dt>Cubicación</dt>
              <dd className="gw-num">Revisión {studySummary.latestRevision.number}</dd>
            </div>
          )}
          {studySummary?.totalAmount && (
            <div>
              <dt>Presupuesto</dt>
              <dd className="gw-num">{formatMoney(studySummary.totalAmount.amount, studySummary.totalAmount.currency)}</dd>
            </div>
          )}
          <div>
            <dt>Avance total</dt>
            <dd className={formatAvance(total) === SIN_INICIAR ? 'gw-muted' : 'gw-num'}>{formatAvance(total)}</dd>
          </div>
          {permiso && (
            <>
              <div>
                <dt>DOM o municipalidad</dt>
                <dd>{estudio.dom || 'Sin indicar'}</dd>
              </div>
              <div>
                <dt>Número de ingreso</dt>
                <dd className="gw-num">{estudio.numeroIngreso || 'Sin indicar'}</dd>
              </div>
              <div>
                <dt>Fecha de ingreso</dt>
                <dd className="gw-num">{estudio.fechaIngreso ? formatDate(estudio.fechaIngreso) : 'Sin indicar'}</dd>
              </div>
            </>
          )}
        </dl>

        {permiso && (
          <div className="gw-estudio__permiso">
            <p className="gw-estudio__docs-head">
              <span className="gw-num">
                {marcados(documentos, estudio.hechos)} de {documentos.length}
              </span>{' '}
              <span className="gw-muted">documentos del permiso listos</span>
            </p>
            {documentos.length > 0 && (
              <Meter
                bar={{
                  done: marcados(documentos, estudio.hechos),
                  total: documentos.length,
                }}
                label={`Documentos del permiso (${avancePermiso(documentos, estudio.hechos) ?? 0} %)`}
              />
            )}
            <ul className="gw-estudio__docs" aria-label="Documentos del permiso">
              {documentos.map((item) => (
                <li key={item.id} className="gw-estudio__doc">
                  <label>
                    <input type="checkbox" checked={estudio.hechos.includes(item.id)} onChange={(event) => toggle(item.id, event.target.checked)} />{' '}
                    {item.nombre}
                  </label>
                  {item.revisar && <span className="gw-muted">{REVISAR_OGUC}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {editing && (
        <EstudioDialog
          inicial={{
            tipo: estudio.tipo,
            mandante: estudio.mandante,
            estado,
            cierre: estudio.cierre,
            dom: estudio.dom,
            numeroIngreso: estudio.numeroIngreso,
            fechaIngreso: estudio.fechaIngreso,
            documentos: estudio.documentos,
          }}
          cierreGestion={cierreGestion}
          onSave={save}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
