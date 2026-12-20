import {
  BadgeCheck,
  Calculator,
  ChartGantt,
  ChevronRight,
  DraftingCompass,
  Gavel,
  HardHat,
  Mail,
  MapPin,
  MessagesSquare,
  NotebookPen,
  Package,
  Receipt,
  Ruler,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { NO_APLICA, SIN_INICIAR, type AreaId, type AvanceArea, type AvanceDelEstudio, type AvanceFrente, type FrenteId, type Tono } from './avance';
import { Meter } from './Meter';
import './avance.css';

type Corte = 'frente' | 'area';

/** One icon per front and per area, so the rows read at a glance and not as a flat list. */
const FRENTE_ICON: Record<FrenteId, LucideIcon> = {
  cubicaciones: Ruler,
  materiales: Package,
  precios: Tag,
  'estudio-precios': Scale,
  cotizaciones: Mail,
  gantt: ChartGantt,
  preguntas: MessagesSquare,
  gastos: Wallet,
  notas: NotebookPen,
  boleta: ShieldCheck,
};

const AREA_ICON: Record<AreaId, LucideIcon> = {
  estudios: Calculator,
  oficina: DraftingCompass,
  adquisiciones: ShoppingCart,
  contabilidad: Receipt,
  legal: Gavel,
  prevencion: HardHat,
  calidad: BadgeCheck,
  terreno: MapPin,
  especialidades: Wrench,
};

const CORTES: { id: Corte; label: string }[] = [
  { id: 'frente', label: 'Por frente' },
  { id: 'area', label: 'Por área' },
];

const BADGE: Record<Tono, string> = {
  ok: 'gw-badge gw-badge--success',
  warning: 'gw-badge gw-badge--warning',
  danger: 'gw-badge gw-badge--danger',
};

/** The state of a row at its right: its share with a bar, a badge, or «Sin iniciar». Never a 0 %. */
function Estado({ label, estado, percent, badge }: { label: string; estado: AvanceFrente['estado'] | AvanceArea['estado']; percent: number | null; badge?: AvanceFrente['badge'] }) {
  if (badge) return <span className={BADGE[badge.tone]}>{badge.text}</span>;
  if (estado === 'no-aplica') return <span className="gw-badge gw-badge--outline">{NO_APLICA}</span>;
  if (estado === 'sin-iniciar' || percent === null) return <span className="gw-badge gw-badge--outline">{SIN_INICIAR}</span>;
  return (
    <span className="gw-avance__share">
      <span className="gw-num gw-avance__percent">{percent} %</span>
      <Meter bar={{ done: percent, total: 100 }} label={`Avance de ${label}`} />
    </span>
  );
}

function Contenido({ label, detail, icon: Icon, children }: { label: string; detail: string; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <>
      <span className="gw-avance__icon" aria-hidden="true">
        <Icon />
      </span>
      <span className="gw-avance__what">
        <span className="gw-avance__label">{label}</span>
        <span className="gw-muted gw-avance__detail">{detail}</span>
      </span>
      {children}
    </>
  );
}

/**
 * How far the study of the tender is: one row per front (cubicaciones, precios, carta Gantt, preguntas, gastos, notas,
 * boleta...) or per area of the proposal. A row with nothing counted says «Sin iniciar»; an area that the bases do not
 * touch says «No aplica en estas bases». A 0 % is never shown.
 */
export function AvanceEstudioCard({ avance }: { avance: AvanceDelEstudio }) {
  const [corte, setCorte] = useState<Corte>('frente');
  return (
    <section className="gw-card gw-card--pad gw-resumen__card gw-resumen__card--full gw-avance" aria-label="Avance del estudio">
      <div className="gw-resumen__head gw-avance__head">
        <h2>Avance del estudio</h2>
        {avance.total !== null && (
          <span className="gw-avance__total" aria-label={`Avance total ${avance.total} por ciento`}>
            <span className="gw-num gw-resumen__big">{avance.total} %</span>
            <span className="gw-muted">del estudio</span>
          </span>
        )}
        <div className="gw-segmented gw-avance__cortes" role="group" aria-label="Cómo ver el avance">
          {CORTES.map((item) => (
            <button key={item.id} type="button" aria-pressed={corte === item.id} onClick={() => setCorte(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {corte === 'frente' ? (
        <ul className="gw-resumen__rows gw-avance__rows" aria-label="Avance por frente">
          {avance.porFrente.map((frente) => (
            <li key={frente.id}>
              <Link to={frente.to} className="gw-resumen__row gw-avance__row" aria-label={`${frente.label}: ${frente.badge?.text ?? (frente.percent === null ? SIN_INICIAR : `${frente.percent} %`)}. ${frente.detail}`}>
                <Contenido label={frente.label} detail={frente.detail} icon={FRENTE_ICON[frente.id]}>
                  <Estado label={frente.label} estado={frente.estado} percent={frente.percent} badge={frente.badge} />
                </Contenido>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="gw-resumen__rows gw-avance__rows" aria-label="Avance por área">
          {avance.porArea.map((area) => (
            <li key={area.id} className="gw-resumen__row gw-avance__row gw-avance__row--static">
              <Contenido label={area.label} detail={area.detail} icon={AREA_ICON[area.id]}>
                <Estado label={area.label} estado={area.estado} percent={area.percent} />
              </Contenido>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
