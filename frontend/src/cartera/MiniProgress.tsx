import type { CSSProperties } from 'react';
import { percentOf, STAGE_LABEL, STAGE_ORDER, type Bar, type StageId } from '../resumen/types';

/**
 * The three stages of a project in one small bar of three segments. A stage with no figures has no segment (never a
 * bar at 0 %), and a project with none of them shows nothing. The title and the label carry the percentages.
 */
export function MiniProgress({ bars }: { bars: Record<StageId, Bar | null> }) {
  const shown = STAGE_ORDER.flatMap((stage) => {
    const bar = bars[stage];
    return bar ? [{ stage, percent: percentOf(bar) }] : [];
  });
  if (shown.length === 0) return null;
  const label = shown.map(({ stage, percent }) => `${STAGE_LABEL[stage]} ${percent} %`).join(', ');
  return (
    <span className="gw-mini" role="img" aria-label={`Avance: ${label}`} title={label}>
      {shown.map(({ stage, percent }) => (
        <span key={stage} className="gw-meter gw-mini__segment" style={{ '--share': `${percent}%` } as CSSProperties} />
      ))}
    </span>
  );
}
