import { useEffect, useId, useRef, useState } from 'react';
import { formatMoney, type Currency } from '../itemizado/money';
import { axisTicks, compactAmount } from './axis';
import { monthLabel, type FlujoRow } from './model';

const HEIGHT = 280;
const FALLBACK_WIDTH = 640;
const MARGIN = { top: 12, right: 16, bottom: 42, left: 56 };
/** Half the width of the tooltip, so it never covers the amounts of the axis. */
const TOOLTIP_HALF = 100;
/** Room one month label needs, so the labels are thinned out before they overlap. */
const LABEL_WIDTH = 30;

type Props = {
  rows: readonly FlujoRow[];
  currency: Currency;
  contract: number;
};

/**
 * What comes in each month (bars) and what has come in so far (line), on one scale. Drawn at the real width of its
 * box so the text keeps its size on a phone; the exact amounts are in the table under it and in the tooltip.
 */
export function FlujoChart({ rows, currency, contract }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  const [hover, setHover] = useState<number | null>(null);
  const descriptionId = useId();

  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const count = rows.length;
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 40);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = plotWidth / Math.max(count, 1);
  const barWidth = Math.min(Math.max(band * 0.62, 2), 36);

  const lowest = Math.min(0, ...rows.map((row) => row.net));
  const highest = Math.max(contract, ...rows.map((row) => row.net), ...rows.map((row) => row.cumulative));
  const ticks = axisTicks(lowest, highest);
  const bottom = ticks[0] ?? 0;
  const top = ticks.at(-1) ?? 1;
  const y = (value: number) => MARGIN.top + plotHeight - ((value - bottom) / (top - bottom || 1)) * plotHeight;
  const x = (index: number) => MARGIN.left + band * index + band / 2;
  const zero = y(0);
  const step = Math.max(1, Math.ceil(LABEL_WIDTH / band));

  const line = rows.map((row, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)} ${y(row.cumulative).toFixed(1)}`).join(' ');
  const biggest = rows.reduce((best, row) => (row.net > best.net ? row : best), rows[0]!);
  const summary =
    `Flujo de caja de ${count === 1 ? '1 pago' : `${count} pagos`}: barras con lo que se recibe cada mes y línea con lo acumulado, que llega a ${formatMoney(contract, currency)}. ` +
    `El pago más grande es ${monthLabel(biggest).toLowerCase()}, con ${formatMoney(biggest.net, currency)}.`;

  const shown = hover === null ? null : rows[hover];
  const tooltipLeft = hover === null ? 0 : Math.min(Math.max(x(hover), MARGIN.left + TOOLTIP_HALF), Math.max(width - TOOLTIP_HALF, MARGIN.left + TOOLTIP_HALF));

  return (
    <figure className="gw-flujo__chart">
      <div className="gw-flujo__legend" aria-hidden="true">
        <span>
          <i className="gw-flujo__swatch gw-flujo__swatch--bar" />
          Neto a recibir en el mes
        </span>
        <span>
          <i className="gw-flujo__swatch gw-flujo__swatch--line" />
          Acumulado
        </span>
      </div>
      <div ref={box} className="gw-flujo__plot" onMouseLeave={() => setHover(null)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={summary} aria-describedby={descriptionId}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} className={tick === 0 ? 'gw-flujo__zero' : 'gw-flujo__grid'} />
              <text x={MARGIN.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="gw-flujo__tick">
                {compactAmount(tick, currency)}
              </text>
            </g>
          ))}
          {rows.map((row, index) => (
            <g key={`${row.kind}-${row.month}`}>
              {hover === index && <rect x={x(index) - band / 2} y={MARGIN.top} width={band} height={plotHeight} className="gw-flujo__hover" />}
              <rect
                x={x(index) - barWidth / 2}
                y={Math.min(y(row.net), zero)}
                width={barWidth}
                height={Math.max(Math.abs(y(row.net) - zero), row.net === 0 ? 0 : 1)}
                className="gw-flujo__bar"
              />
              {index % step === 0 && (
                <text x={x(index)} y={HEIGHT - MARGIN.bottom + 18} textAnchor="middle" className="gw-flujo__tick">
                  {row.month}
                </text>
              )}
            </g>
          ))}
          <path d={line} className="gw-flujo__line" />
          {band >= 14 && rows.map((row, index) => <circle key={`dot-${row.kind}-${row.month}`} cx={x(index)} cy={y(row.cumulative)} r={3} className="gw-flujo__dot" />)}
          <text x={MARGIN.left + plotWidth / 2} y={HEIGHT - 6} textAnchor="middle" className="gw-flujo__axis-title">
            Mes
          </text>
          {rows.map((row, index) => (
            <rect
              key={`hit-${row.kind}-${row.month}`}
              x={x(index) - band / 2}
              y={MARGIN.top}
              width={band}
              height={plotHeight}
              fill="transparent"
              onMouseEnter={() => setHover(index)}
              onMouseMove={() => setHover(index)}
            />
          ))}
        </svg>
        {shown && (
          <div className="gw-flujo__tooltip" style={{ left: tooltipLeft }} role="presentation">
            <strong>{monthLabel(shown)}</strong>
            <span>
              Neto: <b className="gw-num">{formatMoney(shown.net, currency)}</b>
            </span>
            <span>
              Acumulado: <b className="gw-num">{formatMoney(shown.cumulative, currency)}</b>
            </span>
          </div>
        )}
      </div>
      <figcaption id={descriptionId} className="gw-sr-only">
        Los montos de cada mes están en la tabla de abajo.
      </figcaption>
    </figure>
  );
}
