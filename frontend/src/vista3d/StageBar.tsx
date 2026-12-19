import { useRef, type KeyboardEvent } from 'react';
import { plural } from '../lib/format';
import { STAGES, STAGE_LABEL, stageIndex, type Stage } from './stages';

type Props = {
  stage: Stage;
  onSelect: (stage: Stage) => void;
  /** How many partidas of the sheet go in each stage. */
  counts: Record<Stage, number>;
  /** Why the bar cannot be used right now (recording, comparing); it disables the bar and is shown next to it. */
  disabledReason?: string | null;
};

/**
 * "Etapas de obra": four positions, from structure to finish. The view shows the stage chosen and every stage before
 * it; the later ones are translucent. A radio group: the arrows, Home and End move the choice.
 */
export function StageBar({ stage, onSelect, counts, disabledReason = null }: Props) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const disabled = disabledReason !== null;
  const current = stageIndex(stage);

  const choose = (index: number) => {
    const next = Math.min(Math.max(index, 0), STAGES.length - 1);
    onSelect(STAGES[next]);
    buttons.current[next]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const moves: Record<string, number> = { ArrowRight: current + 1, ArrowDown: current + 1, ArrowLeft: current - 1, ArrowUp: current - 1, Home: 0, End: STAGES.length - 1 };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    choose(target);
  };

  return (
    <div className="gw-vista3d__stages">
      <span className="gw-vista3d__stages-title" id="gw-stages-title">
        Etapas de obra
      </span>
      <div className="gw-vista3d__stages-bar" role="radiogroup" aria-labelledby="gw-stages-title" aria-disabled={disabled} onKeyDown={onKeyDown} title={disabledReason ?? undefined}>
        {STAGES.map((candidate, index) => {
          const count = counts[candidate];
          return (
            <button
              key={candidate}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={candidate === stage}
              tabIndex={candidate === stage ? 0 : -1}
              disabled={disabled}
              className="gw-vista3d__stage-opt"
              data-reached={index <= current}
              title={disabled ? undefined : count === 0 ? 'Ninguna partida de esta hoja va en esta etapa' : `${plural(count, 'partida', 'partidas')} en esta etapa`}
              onClick={() => onSelect(candidate)}
            >
              <span className="gw-vista3d__stage-num" aria-hidden="true">
                {index + 1}
              </span>
              {STAGE_LABEL[candidate]}
            </button>
          );
        })}
      </div>
      {disabledReason && <span className="gw-hint gw-vista3d__stages-reason">{disabledReason}</span>}
    </div>
  );
}
