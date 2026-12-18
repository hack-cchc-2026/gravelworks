import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useConditions } from '../conditions/queries';
import { useSetActiveCondition } from '../conditions/store';
import { useToolStore } from '../editor/toolStore';

/** Query parameter with which the itemizado opens a sheet on the condition it comes from. */
export const EVIDENCE_PARAM = 'partida';

/**
 * Opening a sheet as evidence of an itemizado row (`?partida=<conditionId>`): that condition becomes the active one
 * and the tool goes back to Seleccionar, so opening the evidence never leaves a measuring tool armed.
 * It acts once per condition id; a condition that does not exist in the project is ignored.
 */
export function useEvidenceCondition(projectId: string): void {
  const [params] = useSearchParams();
  const conditionId = params.get(EVIDENCE_PARAM);
  const conditions = useConditions(projectId);
  const setActiveCondition = useSetActiveCondition();
  const applied = useRef<string | null>(null);

  useEffect(() => {
    if (!conditionId || applied.current === conditionId) return;
    if (!conditions.data?.some((condition) => condition.id === conditionId)) return;
    applied.current = conditionId;
    setActiveCondition(conditionId);
    useToolStore.getState().setTool('select');
  }, [conditionId, conditions.data, setActiveCondition]);
}
