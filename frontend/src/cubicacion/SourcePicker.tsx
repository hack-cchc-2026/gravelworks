import { useEffect, useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage, IS_MOCK } from '../api';
import type { CreateRevisionInput, SelectedSource } from '../api/cubicacion';
import { paths } from '../app/paths';
import { useCreateCubicacion, useCubicacionSources } from './queries';

type Document = { id: string; path: string; category: string | null; decision: string; source_file_id: string | null };
type Archive = { filename: string; documents: Document[] };

export function SourcePicker({ projectId }: { projectId: string }) {
  const create = useCreateCubicacion(projectId);
  const navigate = useNavigate();
  const scopeId = useId();
  const sourcesQuery = useCubicacionSources(projectId);
  const [archives, setArchives] = useState<Archive[]>([]);
  const [itemCount, setItemCount] = useState(0);
  const [loading, setLoading] = useState(!IS_MOCK);
  const [scope, setScope] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (IS_MOCK) return;
    let active = true;
    const base = `/api/projects/${encodeURIComponent(projectId)}/study`;
    Promise.all([fetch(`${base}/archives`), fetch(`${base}/items`)])
      .then(async ([a, b]) => {
        if (!a.ok || !b.ok) throw new Error('No se pudieron consultar los antecedentes.');
        return [await a.json() as Archive[], await b.json() as unknown[]] as const;
      }).then(([next, items]) => { if (active) { setArchives(next); setItemCount(items.length); } })
      .catch(() => { if (active) setProblem('No se pudieron consultar los antecedentes.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId]);

  const docs = archives.flatMap((archive) => archive.documents).filter((doc) => doc.decision === 'confirmado');
  const documents = docs.filter((doc) => /\.(dxf|docx|txt|md|json|csv)$/i.test(doc.path)).map((doc) => doc.id);
  const sources: SelectedSource[] = (sourcesQuery.data ?? []).filter((source) => source.status === 'ready').map((source) => {
    const doc = docs.find((candidate) => candidate.source_file_id === source.source_id);
    const role = doc && !['arquitectura', 'estructura', 'instalaciones', 'plano'].includes(doc.category ?? '')
      && source.allowed_roles.includes('supporting_document') ? 'supporting_document' : source.allowed_roles[0];
    return { version_id: source.version_id, role };
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!sources.length && !documents.length) return setProblem('Sube un paquete con antecedentes que se puedan revisar.');
    setProblem(null);
    const input: CreateRevisionInput = { sources, ...(documents.length ? { document_ids: documents } : {}),
      ...(scope.trim() ? { scope: scope.trim() } : {}) };
    try {
      const revision = await create.mutateAsync(input);
      navigate(paths.cubicacionRevision(projectId, revision.id));
    } catch (error) { setProblem(errorMessage(error)); }
  }
  return <form className="gw-card gw-card--pad gw-cub__form" onSubmit={submit} aria-label="Nueva cubicación">
    <h2>Nueva cubicación</h2>
    <div className="gw-card gw-card--pad" aria-label="Antecedentes">
      {loading || sourcesQuery.isPending ? <p role="status">Revisando antecedentes…</p> : <>
        <p>La cubicación revisará en conjunto {sources.length + documents.length} documentos del proyecto.</p>
        {itemCount > 0 && <p>Itemizado: {itemCount} partidas.</p>}
        {!sources.length && !documents.length && <p>Sube los antecedentes desde <a href={paths.project(projectId)}>Hojas</a>.</p>}
      </>}
    </div>
    <div className="gw-field">
      <label className="gw-label" htmlFor={scopeId}>Alcance (opcional)</label>
      <textarea id={scopeId} className="gw-textarea" value={scope} onChange={(event) => setScope(event.target.value)} />
    </div>
    {problem && <p className="gw-field-error" role="alert">{problem}</p>}
    <div className="gw-cub__actions">
      <button type="submit" className="gw-btn gw-btn--primary" disabled={loading || sourcesQuery.isPending || create.isPending || (!sources.length && !documents.length)} aria-busy={create.isPending}>
        Pedir cubicación
      </button>
    </div>
  </form>;
}
