import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { formatDay } from '../dates';
import { ESTADO_ICONO } from './estadoIconos';
import { EstadoTexto } from './estadoUi';
import { anchoDia, cajaDe, GEO, geometria, type CarrilGeo } from './layout';
import { describirEstado, ETIQUETA_MAX, FUENTE_LABEL, recortarTitulo, resumenTexto, type Cronograma, type ItemCrono } from './model';

type Props = {
  crono: Cronograma;
  /** What a click on an item does: take the person to it. */
  onAbrir: (item: ItemCrono) => void;
};

/** The drawing is narrower than this: the names of the lanes get the short column. */
const ANCHO_ANGOSTO = 560;
const CARACTER_PX = 6.5;
const ICONO = 10;
const ETIQUETA_GAP = 6;
const RADIO = GEO.marca / 2;

type Activo = { item: ItemCrono; x: number; y: number; abajo: boolean };

const px = (vars: Record<string, number>) => vars as unknown as CSSProperties;

/** The width of the box that holds the drawing, kept up to date as the window changes. */
function useAncho(ref: React.RefObject<HTMLElement | null>): number {
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => setAncho(element.clientWidth);
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return ancho;
}

/**
 * The time line as an SVG: one column per day, one lane per row group. The drawing itself says nothing to a screen
 * reader (it has a summary and the list view has everything); over it go real buttons, one per item, that take the
 * focus, show the tooltip and open the item.
 */
export function CronogramaChart({ crono, onAbrir }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const ancho = useAncho(scrollRef);
  const angosto = ancho > 0 && ancho < ANCHO_ANGOSTO;
  const etiquetasPx = angosto ? GEO.etiquetasCerca : GEO.etiquetasLejos;
  const dia = anchoDia(ancho - etiquetasPx, crono.dias);
  const geo = useMemo(() => geometria(crono, dia), [crono, dia]);
  const [activo, setActivo] = useState<Activo | null>(null);

  // A tooltip is placed against the screen, so it must not outlive a scroll or a resize.
  useEffect(() => {
    if (activo === null) return;
    const close = () => setActivo(null);
    const key = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key);
    };
  }, [activo]);

  // The scroll keeps today in view: when the line is longer than the screen it starts at the left, where today is.
  const hoyX = (crono.hoyCol + 0.5) * dia;
  const cierreX = crono.cierreCol === null ? null : (crono.cierreCol + 0.5) * dia;

  // Where today would be off to the right, as on a phone, the line opens a day before it.
  useEffect(() => {
    const element = scrollRef.current;
    if (element && ancho > 0 && hoyX > (ancho - etiquetasPx) / 2) element.scrollLeft = hoyX - dia * 1.5;
  }, [ancho, etiquetasPx, hoyX, dia]);

  function show(item: ItemCrono, element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    // Near the top of the window the tooltip goes under the mark.
    const abajo = rect.top < TOOLTIP_ALTO;
    setActivo({ item, x: rect.left + rect.width / 2, y: abajo ? rect.bottom : rect.top, abajo });
  }

  return (
    <div className="gw-crono__chart">
      <div ref={scrollRef} className="gw-crono__scroll">
        <div className="gw-crono__canvas" style={px({ '--crono-labels': etiquetasPx, '--crono-height': geo.alto })}>
          <div className={angosto ? "gw-crono__labels is-angosto" : "gw-crono__labels"} aria-hidden="true">
            {geo.carriles.map(({ carril, y, alto, primero }) => (
              <div key={carril.id} className="gw-crono__lane-label" style={px({ '--y': y, '--h': alto })}>
                {primero && <span className="gw-crono__lane-group">{carril.grupo}</span>}
                <span className="gw-crono__lane-name" title={carril.etiqueta}>
                  {carril.etiqueta}
                </span>
                {carril.detalle !== '' && !angosto && <span className="gw-crono__lane-sub" title={carril.detalle}>{carril.detalle}</span>}
              </div>
            ))}
          </div>

          <div className="gw-crono__plot" style={px({ '--w': geo.ancho })}>
            <svg className="gw-crono__svg" width={geo.ancho} height={geo.alto} viewBox={`0 0 ${geo.ancho} ${geo.alto}`} role="img" aria-label={resumenTexto(crono)}>
              {/* Weekends, days and weeks */}
              {crono.ticks.map((tick) => (
                <g key={tick.col}>
                  {tick.finDeSemana && <rect className="gw-crono__weekend" x={tick.col * dia} y={GEO.cabecera} width={dia} height={geo.alto - GEO.cabecera} />}
                  <line className={tick.lunes ? 'gw-crono__grid is-week' : 'gw-crono__grid'} x1={tick.col * dia} x2={tick.col * dia} y1={tick.lunes ? 16 : GEO.cabecera - 6} y2={geo.alto} />
                  <text className={tick.finDeSemana ? 'gw-crono__day is-weekend' : 'gw-crono__day'} x={(tick.col + 0.5) * dia} y={GEO.cabecera - 12} textAnchor="middle">
                    {tick.numero}
                  </text>
                </g>
              ))}
              {crono.semanas.map((week) => (
                <text key={week.col} className="gw-crono__week" x={week.col * dia + 4} y={30}>
                  {week.label}
                </text>
              ))}
              <line className="gw-crono__rule" x1={0} x2={geo.ancho} y1={GEO.cabecera} y2={GEO.cabecera} />

              {/* Lanes */}
              {geo.carriles.map((lane, index) => (
                <line
                  key={lane.carril.id}
                  className={index > 0 && geo.carriles[index - 1].carril.grupo !== lane.carril.grupo ? 'gw-crono__rule is-group' : 'gw-crono__rule'}
                  x1={0}
                  x2={geo.ancho}
                  y1={lane.y + lane.alto}
                  y2={lane.y + lane.alto}
                />
              ))}

              {/* Today and the cierre */}
              <line className="gw-crono__today" x1={hoyX} x2={hoyX} y1={GEO.cabecera - 4} y2={geo.alto} />
              {cierreX !== null && <line className="gw-crono__cierre" x1={cierreX} x2={cierreX} y1={GEO.cabecera - 4} y2={geo.alto} />}
              <Pill x={hoyX} texto="Hoy" clase="gw-crono__pill is-today" lado={crono.hoyCol < 2 ? 'der' : 'izq'} />
              {cierreX !== null && <Pill x={cierreX} texto="Cierre" clase="gw-crono__pill is-cierre" lado={crono.cierreCol! > crono.dias - 4 ? 'izq' : 'der'} />}

              {/* Items */}
              {geo.carriles.map((lane) =>
                lane.carril.items.map((item) => <ItemSvg key={item.id} item={item} lane={lane} dia={dia} total={geo.ancho} />),
              )}
            </svg>

            <div className="gw-crono__hits">
              {geo.carriles.map((lane) =>
                lane.carril.items.map((item) => {
                  const box = hitBox(item, lane, dia);
                  if (box === null) return null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="gw-crono__hit"
                      style={px({ '--x': box.x, '--y': box.y, '--w': box.ancho, '--h': box.alto })}
                      aria-label={etiquetaItem(item)}
                      onClick={() => onAbrir(item)}
                      onMouseEnter={(event) => show(item, event.currentTarget)}
                      onMouseLeave={() => setActivo(null)}
                      onFocus={(event) => show(item, event.currentTarget)}
                      onBlur={() => setActivo(null)}
                    />
                  );
                }),
              )}
            </div>
          </div>
        </div>
      </div>

      {activo && <Tooltip activo={activo} />}
    </div>
  );
}

/** What a screen reader says for an item: its title, state, time left and date. */
function etiquetaItem(item: ItemCrono): string {
  const fecha = item.fecha === null ? '' : `, ${formatDay(item.fecha)}`;
  return `${FUENTE_LABEL[item.fuente]}: ${item.titulo}, ${describirEstado(item)}${fecha}`;
}

function hitBox(item: ItemCrono, lane: CarrilGeo, dia: number) {
  const box = cajaDe(item, lane, dia);
  if (box === null || item.pos === null) return null;
  const alto = Math.max(box.alto, GEO.fila - 4);
  const y = box.cy - alto / 2;
  const label = (GEO.marca / 2 + 6 + Math.min(item.titulo.length, ETIQUETA_MAX) * CARACTER_PX) | 0;
  if (item.forma === 'barra') {
    if (item.pos.etiqueta === 'dentro') return { x: box.x, y, ancho: box.ancho, alto };
    const fuera = ETIQUETA_GAP + Math.min(item.titulo.length, ETIQUETA_MAX) * CARACTER_PX;
    return item.pos.etiqueta === 'der' ? { x: box.x, y, ancho: box.ancho + fuera, alto } : { x: box.x - fuera, y, ancho: box.ancho + fuera, alto };
  }
  return item.pos.etiqueta === 'der' ? { x: box.x, y, ancho: GEO.marca + 6 + label - GEO.marca / 2, alto } : { x: box.cx - label - RADIO, y, ancho: label + GEO.marca, alto };
}

function Pill({ x, texto, clase, lado }: { x: number; texto: string; clase: string; lado: 'izq' | 'der' }) {
  const width = texto.length * 7 + 14;
  const left = lado === 'der' ? x : x - width;
  return (
    <g className={clase} aria-hidden="true">
      <rect x={left} y={2} width={width} height={16} rx={8} />
      <text x={left + width / 2} y={10.5} textAnchor="middle" dominantBaseline="central">
        {texto}
      </text>
    </g>
  );
}

/** What a letter of a title takes on screen, to tell how many fit. */
const LETRA_PX = 6;
/** The title, cut only when the room in pixels is not enough for it. */
const enEspacio = (titulo: string, px: number) => recortarTitulo(titulo, Math.max(2, Math.min(ETIQUETA_MAX, Math.floor(px / LETRA_PX))));

function ItemSvg({ item, lane, dia, total }: { item: ItemCrono; lane: CarrilGeo; dia: number; total: number }) {
  const box = cajaDe(item, lane, dia);
  if (box === null || item.pos === null) return null;
  const { pos } = item;
  const Icon = ESTADO_ICONO[item.estado];
  const radio = item.destacado ? RADIO + 2 : RADIO;
  const clase = `gw-crono__item is-${item.estado}${item.destacado ? ' is-cierre' : ''}`;

  const marker =
    item.forma === 'rombo' ? (
      <path className="gw-crono__shape" d={`M ${box.cx} ${box.cy - radio - 1} L ${box.cx + radio + 1} ${box.cy} L ${box.cx} ${box.cy + radio + 1} L ${box.cx - radio - 1} ${box.cy} Z`} />
    ) : (
      <circle className="gw-crono__shape" cx={box.cx} cy={box.cy} r={radio} />
    );
  const icon = <Icon className="gw-crono__icon" x={box.cx - ICONO / 2} y={box.cy - ICONO / 2} width={ICONO} height={ICONO} strokeWidth={3} />;

  if (item.forma === 'barra') {
    const capIzq = pos.col <= pos.colDesde;
    const dentro = pos.etiqueta === 'dentro';
    const inicio = capIzq ? box.cx + radio + 4 : box.x + 8;
    const fin = capIzq ? box.x + box.ancho - 8 : box.cx - radio - 4;
    const derecha = pos.etiqueta === 'der';
    return (
      <g className={clase}>
        <rect className="gw-crono__bar" x={box.x} y={box.y} width={box.ancho} height={box.alto} rx={box.alto / 2} />
        {dentro && fin - inicio > 24 && (
          <svg x={inicio} y={box.cy - box.alto / 2} width={fin - inicio} height={box.alto} aria-hidden="true">
            <text className="gw-crono__text" x={0} y={box.alto / 2} dominantBaseline="central">
              {enEspacio(item.titulo, fin - inicio)}
            </text>
          </svg>
        )}
        {marker}
        {icon}
        {!dentro && (
          <text className="gw-crono__text" x={derecha ? box.x + box.ancho + 6 : box.x - 6} y={box.cy} textAnchor={derecha ? 'start' : 'end'} dominantBaseline="central">
            {enEspacio(item.titulo, derecha ? total - (box.x + box.ancho + 6) : box.x - 6)}
          </text>
        )}
      </g>
    );
  }

  const derecha = pos.etiqueta === 'der';
  return (
    <g className={clase}>
      {marker}
      {icon}
      <text className="gw-crono__text" x={derecha ? box.cx + radio + 6 : box.cx - radio - 6} y={box.cy} textAnchor={derecha ? 'start' : 'end'} dominantBaseline="central">
        {enEspacio(item.titulo, derecha ? total - (box.cx + radio + 6) : box.cx - radio - 6)}
      </text>
    </g>
  );
}

const TOOLTIP_MITAD = 150;
/** Room a tooltip needs above a mark, a little more than its tallest content. */
const TOOLTIP_ALTO = 140;

function Tooltip({ activo }: { activo: Activo }) {
  const { item } = activo;
  // Kept inside the window: it is centered on the mark except near the sides.
  const margin = 8;
  const max = typeof window === 'undefined' ? 1024 : window.innerWidth;
  const left = Math.min(Math.max(activo.x, TOOLTIP_MITAD + margin), Math.max(max - TOOLTIP_MITAD - margin, TOOLTIP_MITAD + margin));
  return (
    <div className={activo.abajo ? "gw-crono__tooltip is-below" : "gw-crono__tooltip"} style={px({ '--x': left, '--y': activo.y })} aria-hidden="true">
      <span className="gw-crono__tip-source">{FUENTE_LABEL[item.fuente]}</span>
      <strong className="gw-crono__tip-title">{item.titulo}</strong>
      <EstadoTexto estado={item.estado} texto={describirEstado(item)} />
      <span className="gw-muted">{item.detalle}</span>
      {item.fecha !== null && <span className="gw-num">{formatDay(item.fecha)}</span>}
    </div>
  );
}
