import { formatDay } from '../dates';
import { EstadoTexto } from './estadoUi';
import { describirEstado, FUENTE_LABEL, type ItemCrono } from './model';

type Props = {
  items: readonly ItemCrono[];
  onAbrir: (item: ItemCrono) => void;
};

/** The same items as the drawing, as a table: the earliest first, with the ones that have no date at the end. */
export function CronogramaTabla({ items, onAbrir }: Props) {
  return (
    <div className="gw-crono__table-scroll" role="region" aria-label="Cronograma como lista" tabIndex={0}>
      <table className="gw-crono__table">
        <thead>
          <tr>
            <th scope="col">Fecha</th>
            <th scope="col">Elemento</th>
            <th scope="col">Origen</th>
            <th scope="col">Estado</th>
            <th scope="col">Detalle</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td className="gw-num">{item.fecha === null ? 'Sin fecha' : formatDay(item.fecha)}</td>
              <th scope="row">
                <button type="button" className="gw-btn gw-btn--sm gw-btn--text gw-crono__open" onClick={() => onAbrir(item)}>
                  {item.titulo}
                  <span className="gw-sr-only"> ({FUENTE_LABEL[item.fuente].toLowerCase()})</span>
                </button>
              </th>
              <td>{FUENTE_LABEL[item.fuente]}</td>
              <td>
                <EstadoTexto estado={item.estado} texto={describirEstado(item)} />
              </td>
              <td className="gw-muted">{item.detalle}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
