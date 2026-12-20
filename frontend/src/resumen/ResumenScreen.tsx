import { LayoutDashboard } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { SubgerenteCard } from '../subgerente/SubgerenteCard';
import { AlertsCard } from './AlertsCard';
import { AvanceEstudioCard } from './AvanceEstudioCard';
import { todayDay } from './days';
import { Model3dCard } from './Model3dCard';
import { EntregablesCard, FlujoCard } from './ManagementCards';
import { LicitarCard, MedirCard, PresupuestarCard } from './StageCards';
import { UpcomingCard } from './UpcomingCard';
import { useOverview, type UseOverview } from './useOverview';
import { paths } from '../app/paths';
import { EstudioSection } from '../estudios/EstudioSection';
import './resumen.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useResumenView } from '../assistant/views/resumen';
import { EmptyState } from '../ui/EmptyState';
import { ErrorAlert } from '../ui/ErrorAlert';

/**
 * The first view of a project: progress by stage, the nearest dates and tasks, the alerts, the plans and the 3D model.
 * Each block of progress shows only when its module has something to say; none of them ever shows a zero that was not
 * counted. The two blocks of management (Entregables and Flujo de caja) always show: while their module is empty they say
 * what to load there, with its link.
 */
export function ResumenScreen() {
  const { projectId = '' } = useParams();
  const state = useOverview(projectId);
  useViewAgent(useResumenView(projectId));
  // The study (type, state, cierre, permit documents, live study figures) goes first; the progress of the work follows.
  return (
    <>
      <EstudioSection
        projectId={projectId}
        avanceTotal={state.overview ? state.overview.avance.total : undefined}
        studySummary={state.overview?.studySummary ?? null}
      />
      <ResumenAvance projectId={projectId} state={state} />
    </>
  );
}

function ResumenAvance({ projectId, state }: { projectId: string; state: UseOverview }) {
  const { overview, isLoading, error, refetch } = state;
  const today = todayDay();

  if (error !== null) {
    return (
      <ErrorAlert onRetry={refetch}>{errorMessage(error)}</ErrorAlert>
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

  const { medir, presupuestar, licitar, upcoming, alerts, readySheets, has3d, entregables, flujo, studySummary } = overview;
  const empty =
    !medir &&
    !presupuestar &&
    !licitar &&
    !entregables &&
    !flujo &&
    !studySummary &&
    upcoming.length === 0 &&
    alerts.length === 0 &&
    readySheets.length === 0;
  // With no source of alerts there is nothing to say; with one and none open, the card says so.
  const alertsKnown = alerts.length > 0 || presupuestar !== null || licitar !== null;

  if (empty) {
    return (
      <EmptyState
        icon={<LayoutDashboard aria-hidden="true" />}
        action={
          <Link to={paths.project(projectId)} className="gw-btn gw-btn--primary">
            Ir a las hojas
          </Link>
        }
      >
        Todavía no hay avance que mostrar: sube los planos del proyecto.
      </EmptyState>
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
    </div>
  );
}
