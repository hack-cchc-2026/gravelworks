import { Layers, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../api';
import type { Condition, Measurement } from '../api/types';
import { armToolFor } from '../editor/tools/arming';
import { ConditionEditor } from './ConditionEditor';
import { ConditionRow, type MeasurementsStatus } from './ConditionRow';
import './conditions.css';
import { useConditions, usePageMeasurements } from './queries';
import { useActiveConditionId, useSetActiveCondition } from './store';

type EditorTarget = { mode: 'create' } | { mode: 'edit'; condition: Condition };

/** Where focus should land: a part of a row, or the button that creates a condition. */
type FocusTarget = { conditionId: string; part: 'main' | 'edit' } | 'new';

/** Focuses the target inside the panel; a row that is not there falls back to «Nueva partida». */
function focusIn(root: HTMLElement | null, target: FocusTarget) {
  if (!root) return;
  let element: HTMLElement | null = null;
  if (target !== 'new') {
    const row = [...root.querySelectorAll<HTMLElement>('[data-condition-id]')].find(
      (candidate) => candidate.dataset.conditionId === target.conditionId,
    );
    element = row?.querySelector<HTMLElement>(target.part === 'edit' ? '[data-row-edit]' : '[data-row-main]') ?? null;
  }
  (element ?? root.querySelector<HTMLElement>('[data-new-condition]'))?.focus();
}

/** Measurements of the sheet grouped by condition and then by qkey. */
function groupByCondition(measurements: Measurement[] | undefined): Map<string, Map<string, Measurement>> {
  const groups = new Map<string, Map<string, Measurement>>();
  for (const measurement of measurements ?? []) {
    let group = groups.get(measurement.condition_id);
    if (!group) {
      group = new Map();
      groups.set(measurement.condition_id, group);
    }
    group.set(measurement.qkey, measurement);
  }
  return groups;
}

/**
 * Left panel of the editor: the conditions ("partidas") of the project with
 * the quantities of the open sheet, and the form to create and edit them.
 * The props are the contract with the editor screen.
 */
export function ConditionsPanel({ projectId, pageId }: { projectId: string; pageId: string }) {
  const conditions = useConditions(projectId);
  const measurements = usePageMeasurements(pageId);
  const activeId = useActiveConditionId();
  const setActive = useSetActiveCondition();
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const editorWasOpen = useRef(false);
  const focusAfterEditor = useRef<FocusTarget>('new');
  /** Rows being deleted, with the position they had in the list. */
  const deleting = useRef(new Map<string, number>());

  const byCondition = useMemo(() => groupByCondition(measurements.data), [measurements.data]);
  const measurementsStatus: MeasurementsStatus = measurements.isSuccess ? 'ready' : measurements.isError ? 'error' : 'loading';
  const list = conditions.data;

  // The active condition can be gone: deleted elsewhere, or left over from another project.
  useEffect(() => {
    if (list && activeId && !list.some((condition) => condition.id === activeId)) setActive(null);
  }, [list, activeId, setActive]);

  // When the form closes, focus goes back to where the person was: the «Editar» button of
  // the edited row, the new row after creating, or the button that creates a condition.
  useEffect(() => {
    if (!editor && editorWasOpen.current) focusIn(rootRef.current, focusAfterEditor.current);
    editorWasOpen.current = editor !== null;
  }, [editor]);

  // A deleted row takes the focus with it: move it to the row that took its place (the next
  // one), else to the previous one, else to «Nueva partida». Never away from where the
  // person moved it in the meantime.
  useEffect(() => {
    if (!list) return;
    for (const [conditionId, index] of deleting.current) {
      if (list.some((condition) => condition.id === conditionId)) continue;
      deleting.current.delete(conditionId);
      const focused = document.activeElement;
      if (focused && focused !== document.body) continue;
      const neighbour = list[index] ?? list[index - 1];
      focusIn(rootRef.current, neighbour ? { conditionId: neighbour.id, part: 'main' } : 'new');
    }
  }, [list]);

  if (editor) {
    return (
      <div className="gw-conditions gw-conditions--editing" ref={rootRef}>
        <ConditionEditor
          key={editor.mode === 'edit' ? editor.condition.id : 'new'}
          projectId={projectId}
          pageId={pageId}
          condition={editor.mode === 'edit' ? editor.condition : undefined}
          existingCount={list?.length ?? 0}
          onClose={(created) => {
            if (created) {
              setActive(created.id);
              armToolFor(created); // created to measure with it (FE-07)
              focusAfterEditor.current = { conditionId: created.id, part: 'main' };
            } else {
              focusAfterEditor.current = editor.mode === 'edit' ? { conditionId: editor.condition.id, part: 'edit' } : 'new';
            }
            setEditor(null);
          }}
        />
      </div>
    );
  }

  const newButton = (
    <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" data-new-condition onClick={() => setEditor({ mode: 'create' })}>
      <Plus aria-hidden="true" />
      Nueva partida
    </button>
  );

  return (
    <div className="gw-conditions" ref={rootRef}>
      <div className="gw-cond-head">
        <h2>Partidas</h2>
        {list && list.length > 0 && newButton}
      </div>

      {conditions.isPending && (
        <div className="gw-cond-loading" aria-busy="true" aria-label="Cargando partidas">
          {[0, 1, 2].map((i) => (
            <span key={i} className="gw-skeleton" style={{ width: `${70 - i * 12}%` }} />
          ))}
        </div>
      )}

      {conditions.isError && (
        <div className="gw-alert gw-cond-alert" role="alert">
          <span>No se pudieron cargar las partidas. {errorMessage(conditions.error)}</span>
          <button type="button" className="gw-btn" onClick={() => conditions.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {list && list.length === 0 && (
        <div className="gw-empty gw-cond-empty">
          <Layers aria-hidden="true" />
          <div>
            <h3>Todavía no hay partidas</h3>
            <p className="gw-muted">Crea la primera para empezar a medir sobre el plano.</p>
          </div>
          {newButton}
        </div>
      )}

      {list && list.length > 0 && measurements.isError && (
        <div className="gw-alert gw-cond-alert" role="alert">
          <span>No se pudieron cargar las cantidades de esta hoja.</span>
          <button type="button" className="gw-btn" onClick={() => measurements.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {list && list.length > 0 && (
        <ul className="gw-cond-list" aria-label="Partidas del proyecto">
          {list.map((condition, index) => (
            <ConditionRow
              key={condition.id}
              projectId={projectId}
              pageId={pageId}
              condition={condition}
              measurements={byCondition.get(condition.id)}
              measurementsStatus={measurementsStatus}
              active={condition.id === activeId}
              onActivate={() => {
                if (condition.id !== activeId) setActive(condition.id);
                // The person chose it here: this, and only this, arms Línea or Conteo (FE-07).
                armToolFor(condition);
              }}
              onEdit={() => setEditor({ mode: 'edit', condition })}
              onDeleteStart={() => deleting.current.set(condition.id, index)}
              onDeleteFailed={() => deleting.current.delete(condition.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
