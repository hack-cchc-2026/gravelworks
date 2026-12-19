import { LayoutDashboard } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { SubgerenteCard } from '../subgerente/SubgerenteCard';
import { AlertsCard } from './AlertsCard';
import { AvanceEstudioCard } from './AvanceEstudioCard';
import { todayDay } from './days';
import { Model3dCard } from './Model3dCard';
import { SheetsCard } from './SheetsCard';
import { EntregablesCard, FlujoCard } from './ManagementCards';
import { LicitarCard, MedirCard, PresupuestarCard } from './StageCards';
import { UpcomingCard } from './UpcomingCard';
import { useOverview } from './useOverview';
import { paths } from '../app/paths';
import { EstudioSection } from '../estudios/EstudioSection';
import './resumen.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useResumenView } from '../assistant/views/resumen';

/**
 * The first view of a project: progress by stage, the nearest dates and tasks, the alerts, the plans and the 3D model.
 * Each block of progress shows only when its module has something to say; none of them ever shows a zero that was not
 * counted. The two blocks of management (Entregables and Flujo de caja) always show: while their module is empty they say
 * what to load there, with its link.
 */
export function ResumenScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useResumenView(projectId));
  // The study (type, state, cierre, permit documents) goes first; the progress of the work follows.
  return (
    <>
      <EstudioSection projectId={projectId} />
      <ResumenAvance projectId={projectId} />
    </>
  );
}

function ResumenAvance({ projectId }: { projectId: string }) {
  const { overview, isLoading, error, refetch } = useOverview(projectId);
  const today = todayDay();

  if (error !== null) {
    return (
      <div className="gw-alert" role="alert">
        <span>{errorMessage(error)}</span>
        <button type="button" className="gw-btn" onClick={refetch}>
          Reintentar
        </button>
      </div>
    );
  }

  if (isLoading || !overview) {
    return (
      <div className="gw-resumen" aria-busy="true" aria-label="Cargando el resumen">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="gw-card gw-card--pad gw-resumen__card">
            <span className="gw-skeleton gw-skeleton--text" style={{ width: '40%' }} />
            <span className="gw-skeleton gw-skeleton--text" style={{ width: '70%' }} />
          </div>
        ))}
      </div>
    );
  }

  const { medir, presupuestar, licitar, upcoming, alerts, readySheets, has3d, entregables, flujo } = overview;
  const empty =
    !medir && !presupuestar && !licitar && !entregables && !flujo && upcoming.length === 0 && alerts.length === 0 && readySheets.length === 0;
  // With no source of alerts there is nothing to say; with one and none open, the card says so.
  const alertsKnown = alerts.length > 0 || presupuestar !== null || licitar !== null;

  if (empty) {
    return (
      <div className="gw-card gw-empty">
        <LayoutDashboard aria-hidden="true" />
        <div>
          <h2>Todavía no hay avance que mostrar</h2>
          <p className="gw-muted">Sube los planos del proyecto: aquí aparece lo que mides, lo que presupuestas y lo que falta para licitar.</p>
        </div>
        <Link to={paths.project(projectId)} className="gw-btn gw-btn--primary">
          Ir a las hojas
        </Link>
      </div>
    );
  }

  // Columns taken before the alerts, out of four: with whole rows used up, the alerts take a row of their own.
  const small = [medir, presupuestar, licitar, has3d || null].filter(Boolean).length + 2;
  const alertsFull = (small + (upcoming.length > 0 ? 2 : 0)) % 4 === 0;

  return (
    <div className="gw-resumen">
      <AvanceEstudioCard avance={overview.avance} />
      <SubgerenteCard projectId={projectId} />
      {medir && <MedirCard projectId={projectId} medir={medir} />}
      {presupuestar && <PresupuestarCard projectId={projectId} presupuestar={presupuestar} />}
      {licitar && <LicitarCard projectId={projectId} licitar={licitar} />}
      <EntregablesCard projectId={projectId} cifras={entregables} />
      <FlujoCard projectId={projectId} flujo={flujo} />
      {has3d && <Model3dCard projectId={projectId} />}
      {upcoming.length > 0 && <UpcomingCard items={upcoming} today={today} />}
      {alertsKnown && <AlertsCard alerts={alerts} full={alertsFull} />}
      {readySheets.length > 0 && <SheetsCard projectId={projectId} sheets={readySheets} />}
    </div>
  );
}
