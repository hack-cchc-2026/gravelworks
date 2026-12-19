import type { CSSProperties } from 'react';
import { AREA_IDS, type AvancePorArea } from './areas';
import { areaTexto } from './estudios';

/**
 * The nine areas of a study, one small bar each, always all nine and always in the same order. Each one has its name
 * in the tooltip and in text for screen readers; an area with nothing counted is an empty bar, never a «0 %».
 */
export function AvanceAreas({ porArea }: { porArea: AvancePorArea }) {
  return (
    <ul className="gw-areas" aria-label="Avance por área">
      {AREA_IDS.map((area) => {
        const percent = porArea[area];
        const shown = typeof percent === 'number' && percent > 0;
        return (
          <li key={area} className="gw-areas__item" title={areaTexto(area, percent)} data-area={area}>
            <span
              className={shown ? 'gw-meter gw-areas__bar' : 'gw-meter gw-areas__bar is-empty'}
              aria-hidden="true"
              style={
                {
                  '--share': `${shown ? Math.min(100, Math.round(percent as number)) : 0}%`,
                } as CSSProperties
              }
            />
            <span className="gw-sr-only">{areaTexto(area, percent)}</span>
          </li>
        );
      })}
    </ul>
  );
}
