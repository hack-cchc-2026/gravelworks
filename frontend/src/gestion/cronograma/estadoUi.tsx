import { ESTADO_ICONO } from './estadoIconos';
import { ESTADO_CRONO_LABEL, type EstadoCrono } from './model';

/** The small badge with the icon of a state, for the legend, the table and the tooltip. Its text is always next to it. */
export function Glifo({ estado }: { estado: EstadoCrono }) {
  const Icon = ESTADO_ICONO[estado];
  return (
    <span className={`gw-crono__glifo is-${estado}`} aria-hidden="true">
      <Icon />
    </span>
  );
}

/** The state written with its icon: «icon Vencido». */
export function EstadoTexto({ estado, texto }: { estado: EstadoCrono; texto?: string }) {
  return (
    <span className="gw-crono__estado">
      <Glifo estado={estado} />
      {texto ?? ESTADO_CRONO_LABEL[estado]}
    </span>
  );
}
