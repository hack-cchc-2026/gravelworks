import { useEffect } from 'react';
import type { Condition, ConditionKind } from '../../api/types';
import { useActiveConditionId } from '../../conditions/store';
import { useToolStore, type Tool } from '../toolStore';
import { notify, setArmedCondition, useTakeoffStore } from './takeoffStore';

export const AREAS_SOON = 'Medir dibuja líneas y conteos; las áreas todavía no se dibujan a mano';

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
 * The person chose `condition` in the conditions panel: a linear partida arms Línea, a count
 * partida arms Conteo, an area partida leaves Seleccionar and says areas come later. This is
 * the only way a drawing tool is armed: a partida made active any other way (the assistant,
 * a link) does not arm anything. Choosing the active partida again arms it again (after Esc).
 */
export function armToolFor(condition: Condition): void {
  const tool = toolForKind(condition.kind);
  setArmedCondition(tool ? condition.id : null);
  useToolStore.getState().setTool(tool ?? 'select');
  if (condition.kind === 'area') notify(AREAS_SOON);
}

/**
 * A drawing tool only draws for the partida it was armed with: if the active partida changes
 * by another way (the assistant, a link, the partida was deleted), the tool goes back to
 * Seleccionar. Esc and the toolbar leave the active partida as it is.
 */
export function useToolDisarming(): void {
  const activeId = useActiveConditionId();
  const tool = useToolStore((state) => state.tool);
  const armedId = useTakeoffStore((state) => state.armedConditionId);

  useEffect(() => {
    if (isDrawingTool(tool) && (activeId === null || activeId !== armedId)) {
      useToolStore.getState().setTool('select');
    }
  }, [tool, activeId, armedId]);
}
