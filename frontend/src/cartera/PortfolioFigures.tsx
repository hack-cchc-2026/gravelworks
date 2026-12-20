import { BellRing, CalendarClock, FolderOpen } from 'lucide-react';
import { StatCard, StatGrid } from '../ui/StatGrid';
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
    { label: 'En estudio', icon: <FolderOpen />, value: figures.enEstudio, on: active.estudio, click: onEstudio },
    { label: 'Cierres en 7 días', icon: <CalendarClock />, value: figures.cierres, on: active.cierres, click: onCierres },
    { label: 'Alertas abiertas', icon: <BellRing />, value: figures.alertas, on: active.alertas, click: onAlertas, tone: figures.alertas > 0 ? 'danger' as const : undefined },
  ];
  return (
    <StatGrid label="Cifras de la cartera">
      {items.map((item) => (
        <StatCard key={item.label} icon={item.icon} label={item.label} value={item.value} tone={item.tone} pressed={item.on} onClick={item.click} />
      ))}
    </StatGrid>
  );
}
