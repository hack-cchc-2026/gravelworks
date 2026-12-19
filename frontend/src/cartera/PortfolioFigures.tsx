import type { PortfolioFigures as Figures } from './portfolio';

type Props = {
  figures: Figures;
  /** The filters the figures turn on, so a click is the same as choosing it in the bar. */
  active: { estudio: boolean; cierres: boolean; alertas: boolean };
  onEstudio: () => void;
  onCierres: () => void;
  onAlertas: () => void;
};

/** The three numbers of the whole portfolio, each one a button that filters the list to what it counts. */
export function PortfolioFigures({ figures, active, onEstudio, onCierres, onAlertas }: Props) {
  const items = [
    { label: 'En estudio', value: figures.enEstudio, on: active.estudio, click: onEstudio },
    { label: 'Cierres en 7 días', value: figures.cierres, on: active.cierres, click: onCierres },
    { label: 'Alertas abiertas', value: figures.alertas, on: active.alertas, click: onAlertas },
  ];
  return (
    <ul className="gw-cartera__figures" aria-label="Cifras de la cartera">
      {items.map((item) => (
        <li key={item.label}>
          <button type="button" className="gw-card gw-cartera__figure" aria-pressed={item.on} onClick={item.click}>
            <span className="gw-num gw-cartera__value">{item.value}</span>
            <span className="gw-muted">{item.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
