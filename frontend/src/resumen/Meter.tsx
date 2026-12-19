import type { CSSProperties } from 'react';
import { percentOf, type Bar } from './types';

/** A thin bar for a share of something: «3 de 8». The share is written in the label for readers that do not see it. */
export function Meter({ bar, label }: { bar: Bar; label: string }) {
  const percent = percentOf(bar);
  return (
    <div
      className="gw-meter"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${bar.done} de ${bar.total} (${percent} %)`}
      style={{ '--share': `${percent}%` } as CSSProperties}
    />
  );
}

/** «3 de 8» with its bar, in one line of a card. */
export function MeterLine({ bar, label, unit }: { bar: Bar; label: string; unit: string }) {
  return (
    <div className="gw-resumen__metric">
      <p className="gw-resumen__figure">
        <span className="gw-num gw-resumen__big">
          {bar.done} <span className="gw-muted gw-resumen__of">de {bar.total}</span>
        </span>
        <span className="gw-muted">{unit}</span>
      </p>
      <Meter bar={bar} label={label} />
    </div>
  );
}
