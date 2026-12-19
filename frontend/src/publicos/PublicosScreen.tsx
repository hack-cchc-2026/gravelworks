import { Landmark, Plus } from 'lucide-react';
import { useState } from 'react';
import { AddProject } from './AddProject';
import { lookupTender, withTender, type LookupResult } from './mercadoPublico';
import { STAGES, countByStage, filterByStage, valuesOf, type PublicProject, type StageFilter } from './model';
import { ProjectForm } from './ProjectForm';
import { ProjectRow } from './ProjectRow';
import { usePublicos } from './store';
import { ProjectsViewTabs } from './ViewTabs';
import './publicos.css';
import '../screens/screens.css';

type Props = {
  /** Replaceable in tests so they never reach the network. */
  lookup?: (code: string) => Promise<LookupResult>;
};

/** Public works of the State, with the stage each one is in, to manage them by how far the work has come. */
export function PublicosScreen({ lookup = lookupTender }: Props) {
  const { projects, add, update, remove } = usePublicos();
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<StageFilter>('todos');
  const [refreshing, setRefreshing] = useState<Record<string, 'loading' | 'error'>>({});

  const counts = countByStage(projects);
  // A filter whose last project was removed or moved falls back to the whole list.
  const active: StageFilter = filter !== 'todos' && counts[filter] === 0 ? 'todos' : filter;
  const shown = filterByStage(projects, active);
  const editing = projects.find((project) => project.id === editingId);

  async function refresh(project: PublicProject) {
    if (!project.code) return;
    setRefreshing((current) => ({ ...current, [project.id]: 'loading' }));
    const result = await lookup(project.code);
    setRefreshing((current) => {
      const next = { ...current };
      if (result.ok) delete next[project.id];
      else next[project.id] = 'error';
      return next;
    });
    if (result.ok) update(withTender(project, result.data));
  }

  return (
    <div className="gw-page">
      <div className="gw-page__head">
        <h1>Proyectos públicos</h1>
        {!adding && (
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Agregar por código
          </button>
        )}
      </div>

      <ProjectsViewTabs />

      {adding && (
        <AddProject
          existingCodes={projects.flatMap((project) => (project.code ? [project.code] : []))}
          lookup={lookup}
          onAdd={(project) => add(project)}
          onClose={() => setAdding(false)}
        />
      )}

      {editing && (
        <ProjectForm
          key={editing.id}
          title="Editar proyecto público"
          initial={valuesOf(editing)}
          base={editing}
          onSave={(project) => {
            update({ ...project, id: editing.id });
            setEditingId(null);
          }}
          onCancel={() => setEditingId(null)}
        />
      )}

      {projects.length === 0 && !adding && (
        <div className="gw-card gw-empty">
          <Landmark aria-hidden="true" />
          <div>
            <h2>Todavía no hay proyectos públicos</h2>
            <p className="gw-muted">Agrega una licitación con su código de Mercado Público para seguir en qué etapa va y cuánto avanzó la obra.</p>
          </div>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Agregar por código
          </button>
        </div>
      )}

      {projects.length > 0 && (
        <>
          <ul className="gw-pub__stats" aria-label="Proyectos por etapa">
            <li>
              <button type="button" className="gw-pub__stat" aria-pressed={active === 'todos'} onClick={() => setFilter('todos')}>
                <span className="gw-pub__stat-n gw-num">{projects.length}</span>
                <span className="gw-pub__stat-label">Todos</span>
              </button>
            </li>
            {STAGES.filter((stage) => counts[stage.id] > 0).map((stage) => (
              <li key={stage.id}>
                <button type="button" className="gw-pub__stat" aria-pressed={active === stage.id} onClick={() => setFilter(active === stage.id ? 'todos' : stage.id)}>
                  <span className="gw-pub__stat-n gw-num">{counts[stage.id]}</span>
                  <span className="gw-pub__stat-label">{stage.label}</span>
                </button>
              </li>
            ))}
          </ul>

          <ul className="gw-card gw-list gw-pub__list" aria-label="Proyectos públicos">
            {shown.map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                refresh={refreshing[project.id]}
                onEdit={() => {
                  setAdding(false);
                  setEditingId(project.id);
                }}
                onRefresh={() => void refresh(project)}
                onRemove={() => remove(project.id)}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
