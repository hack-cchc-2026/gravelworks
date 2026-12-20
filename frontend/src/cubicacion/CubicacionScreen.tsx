import { Calculator, Plus } from "lucide-react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { errorMessage } from "../api";
import type { RevisionSummary } from "../api/cubicacion";
import { paths } from "../app/paths";
import { useViewAgent } from "../assistant/viewAgent/registry";
import { useCubicacionView } from "../assistant/views/cubicacion";
import { formatDate } from "../lib/format";
import { ProjectActions } from "../project/ProjectLayout";
import { REVISION_STATUS_LABEL, REVISION_STATUS_TONE } from "./format";
import { useCubicaciones } from "./queries";
import { RevisionView } from "./RevisionView";
import { SourcePicker } from "./SourcePicker";
import "./cubicacion.css";
import { EmptyState } from "../ui/EmptyState";
import { ErrorAlert } from "../ui/ErrorAlert";

function History({
  projectId,
  revisions,
  current,
}: {
  projectId: string;
  revisions: readonly RevisionSummary[];
  current: string | undefined;
}) {
  const numberOf = (id: string | null) =>
    revisions.find((revision) => revision.id === id)?.revision_number;
  return (
    <div className="gw-cub__revbar">
      <span className="gw-cub__revbar-label">Revisiones</span>
      <ul className="gw-cub__revs" aria-label="Historial de cubicaciones">
        {revisions.map((revision) => (
          <li key={revision.id}>
            <Link
              className={`gw-cub__rev${revision.id === current ? " is-selected" : ""}`}
              aria-current={revision.id === current ? "page" : undefined}
              to={paths.cubicacionRevision(projectId, revision.id)}
            >
              <span className="gw-cub__rev-title">
                Revisión {revision.revision_number}
              </span>
              <span
                className={`gw-badge ${REVISION_STATUS_TONE[revision.status]}`}
              >
                {REVISION_STATUS_LABEL[revision.status]}
              </span>
              <span className="gw-cub__rev-meta">
                {revision.based_on_revision_id
                  ? `Hija de la ${numberOf(revision.based_on_revision_id) ?? "anterior"} · `
                  : ""}
                {formatDate(revision.created_at)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The Cubicación tab: the agent's draft of the partidas from the sources of the project, its history and the
 * review of each revision. `cubicacion` opens the latest; `cubicacion/nueva` asks for one; `cubicacion/:revisionId`
 * is a link to one revision.
 */
export function CubicacionScreen() {
  const { projectId = "", revisionId } = useParams();
  const isNew = useLocation().pathname.endsWith("/cubicacion/nueva");
  useViewAgent(useCubicacionView(projectId, revisionId));
  const history = useCubicaciones(projectId);

  const actions = (
    <ProjectActions>
      <Link
        className="gw-btn gw-btn--primary"
        to={paths.cubicacionNueva(projectId)}
      >
        <Plus /> Nueva cubicación
      </Link>
    </ProjectActions>
  );

  if (history.error) {
    return (
      <ErrorAlert onRetry={() => void history.refetch()} small>
        {errorMessage(history.error)}
      </ErrorAlert>
    );
  }
  if (!history.data) {
    return (
      <div
        className="gw-card gw-list"
        aria-busy="true"
        aria-label="Cargando las cubicaciones"
      >
        <div className="gw-list__row">
          <span
            className="gw-skeleton gw-skeleton--text"
            style={{ width: "40%" }}
          />
        </div>
      </div>
    );
  }

  const revisions = history.data;
  if (!isNew && !revisionId && revisions.length > 0)
    return (
      <Navigate
        to={paths.cubicacionRevision(projectId, revisions[0].id)}
        replace
      />
    );

  return (
    <div className="gw-cub">
      {actions}
      {revisions.length > 0 && (
        <History
          projectId={projectId}
          revisions={revisions}
          current={revisionId}
        />
      )}
      {isNew ? (
        <SourcePicker projectId={projectId} />
      ) : revisionId ? (
        <RevisionView
          key={revisionId}
          projectId={projectId}
          revisionId={revisionId}
        />
      ) : (
        <EmptyState icon={<Calculator aria-hidden="true" />}>
          Todavía no hay cubicaciones.
        </EmptyState>
      )}
    </div>
  );
}
