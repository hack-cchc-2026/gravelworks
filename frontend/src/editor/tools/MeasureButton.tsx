import { CirclePlus, PenLine, Pentagon } from 'lucide-react';
import type { Page } from '../../api/types';
import { useActiveCondition } from '../../conditions/queries';
import { keepFocus } from '../keepFocus';
import { useToolStore } from '../toolStore';
import { armToolFor, toolForKind } from './arming';
import { useTakeoffStore } from './takeoffStore';

/**
 * Shows which tool is armed: one button for the active partida (linear, area or count). Pressed while its tool is armed; a click arms it, or goes back to
 * Seleccionar. Same classes as Seleccionar and Mover, so it looks pressed the same way.
 */
export function MeasureButton({ page }: { page: Page }) {
  const condition = useActiveCondition(page.project_id);
  const tool = useToolStore((state) => state.tool);
  const armedId = useTakeoffStore((state) => state.armedConditionId);
  const target = toolForKind(condition?.kind);
  if (!condition || !target) return null;

  const armed = tool === target && armedId === condition.id;
  const Icon = condition.kind === 'linear' ? PenLine : condition.kind === 'area' ? Pentagon : CirclePlus;
  const label = `Medir «${condition.name}»`;
  return (
    <button
      type="button"
      className="gw-viewer__tool gw-viewer__tool--icon"
      aria-pressed={armed}
      aria-label={label}
      title={label}
      onMouseDown={keepFocus}
      onClick={() => (armed ? useToolStore.getState().setTool('select') : armToolFor(condition))}
    >
      <Icon aria-hidden="true" />
    </button>
  );
}
