import { ChevronRight, FolderOpen, Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { useCreateProject, useProjects } from '../api/queries';
import { paths } from '../app/paths';
import { formatDate } from '../lib/format';
import './projects.css';
import './screens.css';

export function ProjectsScreen() {
  const projects = useProjects();
  const [creating, setCreating] = useState(false);

  return (
    <div className="gw-page">
      <div className="gw-page__head">
        <div>
          <h1>Proyectos</h1>
          <p className="gw-muted">Cada proyecto reúne sus planos, sus partidas y sus cantidades.</p>
        </div>
        {!creating && (
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            Nuevo proyecto
          </button>
        )}
      </div>

      {creating && <NewProjectForm onClose={() => setCreating(false)} />}

      {projects.isPending && (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando proyectos">
          {[0, 1, 2].map((i) => (
            <div key={i} className="gw-list__row">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: `${40 - i * 8}%` }} />
            </div>
          ))}
        </div>
      )}

      {projects.isError && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(projects.error)}</span>
          <button type="button" className="gw-btn" onClick={() => projects.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {projects.isSuccess && projects.data.length === 0 && !creating && (
        <div className="gw-card gw-empty">
          <FolderOpen aria-hidden="true" />
          <div>
            <h2>Todavía no hay proyectos</h2>
            <p className="gw-muted">Crea el primero para subir sus planos y empezar a cubicar.</p>
          </div>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />
            Nuevo proyecto
          </button>
        </div>
      )}

      {projects.isSuccess && projects.data.length > 0 && (
        <ul className="gw-card gw-list" aria-label="Proyectos">
          {projects.data.map((project) => (
            <li key={project.id}>
              <Link to={paths.project(project.id)} className="gw-list__row gw-list__row--link">
                <span className="gw-list__title">{project.name}</span>
                <span className="gw-muted gw-num">{formatDate(project.created_at)}</span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewProjectForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const createProject = useCreateProject();
  const [name, setName] = useState('');
  const trimmed = name.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!trimmed || createProject.isPending) return;
    createProject.mutate(trimmed, { onSuccess: (project) => navigate(paths.project(project.id)) });
  }

  return (
    <form className="gw-card gw-inline-form" onSubmit={submit} aria-label="Nuevo proyecto">
      <div className="gw-field">
        <label className="gw-label" htmlFor="new-project-name">
          Nombre del proyecto
        </label>
        <input
          id="new-project-name"
          className="gw-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Ej.: Sede vecinal Pudahuel"
          maxLength={255}
          autoFocus
          autoComplete="off"
        />
        {createProject.isError && (
          <p className="gw-field-error" role="alert">
            {errorMessage(createProject.error)}
          </p>
        )}
      </div>
      <div className="gw-inline-form__actions">
        <button type="button" className="gw-btn gw-btn--ghost" onClick={onClose}>
          Cancelar
        </button>
        <button type="submit" className="gw-btn gw-btn--primary" disabled={!trimmed || createProject.isPending}>
          {createProject.isPending ? 'Creando' : 'Crear proyecto'}
        </button>
      </div>
    </form>
  );
}
