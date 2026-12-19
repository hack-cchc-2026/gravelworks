import { useEffect } from 'react';
import type { Condition, ConditionKind } from '../../api/types';
import { useActiveConditionId } from '../../conditions/store';
import { useToolStore, type Tool } from '../toolStore';
import { notify, setArmedCondition, useTakeoffStore } from './takeoffStore';

/** How an area is drawn, said once when an area partida is armed. */
export const AREA_HINT = 'Haz clic en cada esquina del área y ciérrala en el primer punto o con doble clic';

/** The drawing tool a partida arms: there are no line, area or count buttons. */
export function toolForKind(kind: ConditionKind | null | undefined): Tool | null {
  if (kind === 'linear') return 'line';
  if (kind === 'area') return 'area';
  if (kind === 'count') return 'count';
  return null;
}

/** A tool armed by a partida: it only draws for that partida. */
export function isPartidaTool(tool: Tool): boolean {
  return tool === 'line' || tool === 'area' || tool === 'count';
}

/** A tool that draws on the plan (crosshair): the partida tools and the hole of an area. */
export function isDrawingTool(tool: Tool): boolean {
  return isPartidaTool(tool) || tool === 'backout';
}

/**
 * The person chose `condition` in the conditions panel: a linear partida arms Línea, an area
 * partida arms Área and a count partida arms Conteo. This is the only way a drawing tool is
 * armed: a partida made active any other way (the assistant, a link) does not arm anything.
 * Choosing the active partida again arms it again (after Esc).
 */
export function armToolFor(condition: Condition): void {
  const tool = toolForKind(condition.kind);
  setArmedCondition(tool ? condition.id : null);
  useToolStore.getState().setTool(tool ?? 'select');
  if (tool === 'area') notify(AREA_HINT);
}

/**
 * A drawing tool only draws for the partida it was armed with: if the active partida changes
 * by another way (the assistant, a link, the partida was deleted), the tool goes back to
 * Seleccionar. Esc and the toolbar leave the active partida as it is. The hole tool belongs
 * to an area, not to the active partida (see area/backout.ts).
 */
export function useToolDisarming(): void {
  const activeId = useActiveConditionId();
  const tool = useToolStore((state) => state.tool);
  const armedId = useTakeoffStore((state) => state.armedConditionId);

  useEffect(() => {
    if (isPartidaTool(tool) && (activeId === null || activeId !== armedId)) {
      useToolStore.getState().setTool('select');
    }
  }, [tool, activeId, armedId]);
}
