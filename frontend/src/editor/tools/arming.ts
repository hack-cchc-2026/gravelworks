import { useEffect, useRef } from 'react';
import type { ConditionKind } from '../../api/types';
import { useActiveCondition } from '../../conditions/queries';
import { useConditionsStore } from '../../conditions/store';
import { useToolStore, type Tool } from '../toolStore';
import { notify } from './takeoffStore';

export const AREAS_SOON = 'Las áreas llegan pronto. Por ahora se miden líneas y conteos.';

/** The drawing tool a partida arms: there are no line or count buttons. Areas come with FE-08. */
export function toolForKind(kind: ConditionKind | null | undefined): Tool | null {
  if (kind === 'linear') return 'line';
  if (kind === 'count') return 'count';
  return null;
}

export function isDrawingTool(tool: Tool): boolean {
  return tool === 'line' || tool === 'count';
}

/**
 * The active partida and the drawing tool go together:
 * - choosing a linear or count partida arms its tool; an area partida shows that areas
 *   come later and leaves Seleccionar;
 * - leaving the drawing tool (Esc, Seleccionar, Mover) lets go of the partida, so clicking
 *   it again arms the tool again (the panel ignores a click on the partida already active).
 */
export function useToolArming(projectId: string): void {
  const active = useActiveCondition(projectId);
  const kind = active?.kind ?? null;
  const id = active?.id ?? null;
  /** Set while this hook changes the tool itself, so that change does not release the partida. */
  const arming = useRef(false);

  useEffect(() => {
    const { tool, setTool } = useToolStore.getState();
    const target = toolForKind(kind);
    if (target && tool !== target) {
      arming.current = true;
      setTool(target);
    } else if (!target && isDrawingTool(tool)) {
      arming.current = true;
      setTool('select');
    }
    if (kind === 'area') notify(AREAS_SOON);
  }, [id, kind]);

  useEffect(
    () =>
      useToolStore.subscribe((state, previous) => {
        const byArming = arming.current;
        arming.current = false;
        if (byArming || state.tool === previous.tool) return;
        if (isDrawingTool(previous.tool) && !isDrawingTool(state.tool)) {
          useConditionsStore.getState().setActiveCondition(null);
        }
      }),
    [],
  );
}
