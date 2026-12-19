import { Check, Copy, Download, Tags, X } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useProject } from '../../api/queries';
import type { Page } from '../../api/types';
import { downloadCsv } from '../../itemizado/csv';
import { NOT_MEASURED } from '../../lib/quantities';
import {
  cuadroCsv,
  cuadroFileName,
  cuadroText,
  formatMetres,
  formatSquare,
  OPENING_LABEL,
  roomTitle,
  slabNames,
  type Cuadro,
  type CuadroRoom,
  type OpeningRow,
} from './cuadro';
import { NAME_MAX, renamePatch, suggestNames } from './recintos';
import { ROOMS_PANEL_ID } from './RoomsButtons';
import { useRoomsUi } from './uiStore';
import { useRooms } from './useRooms';
import './recintos.css';

const NOTE_MS = 2500;

/**
 * The surface table of the sheet, docked on the right of the plan (a sheet from the bottom on a
 * phone): the rooms with their name, area and perimeter, the doors and windows by partida, and the
 * total built. A row points at its room on the plan; the name is written in the row. «Sugerir
 * nombres» numbers the rooms that have none; «Copiar» and «Descargar CSV» take the same numbers.
 */
export function RoomsPanel({ page }: { page: Page }) {
  const open = useRoomsUi((state) => state.panelOpen);
  const closePanel = useRoomsUi((state) => state.closePanel);
  // Another sheet is another table: nothing stays pointed at.
  useEffect(() => () => useRoomsUi.getState().highlight(null), [page.id]);
  if (!open) return null;

  return <RoomsPanelContent page={page} onClose={closePanel} />;
}

function RoomsPanelContent({ page, onClose }: { page: Page; onClose: () => void }) {
  const project = useProject(page.project_id);
  const { rooms, cuadro, setMany, loading, failed } = useRooms(page);
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!note) return undefined;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  // Esc closes the table, except while a name is being typed (there it gives the edit back).
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if ((event.target as HTMLElement).tagName === 'INPUT') return;
    onClose();
  }

  const unnamed = rooms.filter((room) => !room.name).length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(cuadroText(cuadro, page.name));
      setNote({ tone: 'ok', text: 'Cuadro copiado.' });
    } catch {
      setNote({ tone: 'error', text: 'No se pudo copiar el cuadro.' });
    }
  }

  function download() {
    downloadCsv(cuadroCsv(cuadro, page.name), cuadroFileName(project.data?.name, page.name));
    setNote({ tone: 'ok', text: 'Descargaste el cuadro en CSV.' });
  }

  return (
    <aside id={ROOMS_PANEL_ID} className="gw-float gw-float--right gw-float--rooms gw-panel gw-rooms" aria-label="Cuadro de superficies" onKeyDown={onKeyDown}>
      <header className="gw-panel__head">
        <h2 className="gw-panel__title">
          Cuadro de superficies
        </h2>
        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar el cuadro" title="Cerrar el cuadro" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>

      <div className="gw-panel__body gw-rooms__body">
        {failed && (
          <p className="gw-alert" role="alert">
            No se pudieron leer las formas de la hoja.
          </p>
        )}
        {!cuadro.scaled && !loading && (
          <p className="gw-hint gw-rooms__notice">La hoja no tiene escala: las medidas se ven como {NOT_MEASURED} hasta que la fijes.</p>
        )}

        <section aria-labelledby="gw-rooms-rooms">
          <div className="gw-rooms__section-head">
            <h3 className="gw-group-title" id="gw-rooms-rooms">
              Recintos
            </h3>
            <button
              type="button"
              className="gw-btn gw-btn--ghost gw-btn--sm"
              disabled={unnamed === 0}
              title="Pone «Recinto 1», «Recinto 2» a los que no tienen nombre"
              onClick={() => setMany(suggestNames(rooms))}
            >
              <Tags aria-hidden="true" />
              Sugerir nombres
            </button>
          </div>
          {cuadro.source && (
            <p className="gw-hint gw-rooms__notice" title={cuadro.source === 'walls' ? 'Une extremos a menos de 0,30 m; una puerta de hasta 1,2 m no abre un recinto; descarta lo menor a 1 m² y el exterior.' : undefined}>
              {SOURCE_NOTE[cuadro.source]}
            </p>
          )}
          <RoomsTable cuadro={cuadro} onRename={(room, name) => setMany(renamePatch(room, name))} loading={loading} />
          <SlabLines cuadro={cuadro} />
        </section>

        <section aria-labelledby="gw-rooms-openings">
          <h3 className="gw-group-title" id="gw-rooms-openings">
            Puertas y ventanas
          </h3>
          <OpeningsTable cuadro={cuadro} loading={loading} />
        </section>

        <section aria-labelledby="gw-rooms-total" className="gw-rooms__total">
          <h3 className="gw-group-title" id="gw-rooms-total">
            Total construido
          </h3>
          <p className="gw-rooms__total-value">
            <strong>{formatSquare(cuadro.builtM2)}</strong> {cuadro.builtM2 === null ? '' : 'm²'}
          </p>
          <p className="gw-hint">
            {cuadro.slabs.length > 0
              ? 'La superficie de losa de la hoja. Los recintos miden el interior y no la suman.'
              : 'Suma de los m² de los recintos de la hoja.'}
          </p>
        </section>
      </div>

      <footer className="gw-panel__foot gw-rooms__foot">
        {note && (
          <p className={`gw-rooms__note gw-rooms__note--${note.tone}`} role="status">
            {note.tone === 'ok' && <Check aria-hidden="true" />}
            {note.text}
          </p>
        )}
        <button type="button" className="gw-btn gw-btn--ghost gw-btn--sm" onClick={() => void copy()}>
          <Copy aria-hidden="true" />
          Copiar
        </button>
        <button type="button" className="gw-btn gw-btn--primary gw-btn--sm" onClick={download}>
          <Download aria-hidden="true" />
          Descargar CSV
        </button>
      </footer>
    </aside>
  );
}

const SOURCE_NOTE = {
  walls: 'Calculados desde los muros y tabiques, a la cara de los muros.',
  drawn: 'Recintos dibujados como áreas en la hoja.',
};

function RoomsTable({ cuadro, onRename, loading }: { cuadro: Cuadro; onRename: (room: CuadroRoom, name: string) => void; loading: boolean }) {
  const highlightId = useRoomsUi((state) => state.highlightId);
  const highlight = useRoomsUi((state) => state.highlight);

  if (cuadro.rooms.length === 0) {
    return (
      <p className="gw-hint gw-rooms__empty">
        {loading
          ? 'Cargando los recintos.'
          : cuadro.scaled
            ? 'No hay recintos cerrados: mide los muros y tabiques de la hoja, o dibuja un área por recinto.'
            : 'Fija la escala para que los recintos se calculen desde los muros.'}
      </p>
    );
  }
  return (
    <table className="gw-rooms__table">
      <thead>
        <tr>
          <th scope="col">Nombre</th>
          <th scope="col" className="gw-rooms__num">
            m²
          </th>
          <th scope="col" className="gw-rooms__num">
            Perímetro (m)
          </th>
        </tr>
      </thead>
      <tbody>
        {cuadro.rooms.map((room, index) => (
          <tr key={room.id} data-selected={room.id === highlightId ? '' : undefined} onClick={() => highlight(room.id)}>
            <td>
              <NameField room={room} index={index} onCommit={onRename} onPoint={() => useRoomsUi.setState({ highlightId: room.id })} />
            </td>
            <td className="gw-rooms__num">{formatSquare(room.areaM2)}</td>
            <td className="gw-rooms__num">{formatMetres(room.perimeterM)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          <td className="gw-rooms__num">{formatSquare(cuadro.totalAreaM2)}</td>
          <td className="gw-rooms__num">{formatMetres(cuadro.totalPerimeterM)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

type NameFieldProps = { room: CuadroRoom; index: number; onCommit: (room: CuadroRoom, name: string) => void; onPoint: () => void };

/** The name of a room: typed freely and kept when the field loses focus or Enter is pressed; Esc gives it back. */
function NameField({ room, index, onCommit, onPoint }: NameFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  // Esc gives the edit back: the blur that follows must not keep it.
  const cancelled = useRef(false);
  const shown = draft ?? room.name ?? '';

  function commit() {
    const cancel = cancelled.current;
    cancelled.current = false;
    if (!cancel && draft !== null && draft !== (room.name ?? '')) onCommit(room, draft);
    setDraft(null);
  }

  return (
    <input
      className="gw-input gw-input--sm gw-rooms__name"
      type="text"
      value={shown}
      maxLength={NAME_MAX}
      placeholder={roomTitle(room)}
      aria-label={`Nombre del recinto ${index + 1}`}
      onFocus={onPoint}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
        else if (event.key === 'Escape') {
          cancelled.current = true;
          setDraft(null);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function OpeningsTable({ cuadro, loading }: { cuadro: Cuadro; loading: boolean }) {
  const groups: { kind: 'door' | 'window'; rows: OpeningRow[]; total: number }[] = [
    { kind: 'door', rows: cuadro.doors, total: cuadro.doorCount },
    { kind: 'window', rows: cuadro.windows, total: cuadro.windowCount },
  ];
  return (
    <table className="gw-rooms__table">
      <thead>
        <tr>
          <th scope="col">Partida</th>
          <th scope="col">Tamaño</th>
          <th scope="col" className="gw-rooms__num">
            Cant.
          </th>
        </tr>
      </thead>
      {groups.map(({ kind, rows, total }) => (
        <tbody key={kind}>
          <tr className="gw-rooms__group">
            <th scope="rowgroup" colSpan={2}>
              {OPENING_LABEL[kind]}
            </th>
            <td className="gw-rooms__num">{total}</td>
          </tr>
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="gw-hint">
                {loading ? 'Cargando.' : `Ninguna ${kind === 'door' ? 'puerta' : 'ventana'} marcada en esta hoja.`}
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr key={row.conditionId}>
              <td>
                <span className="gw-rooms__partida">
                  <span className="gw-swatch" style={{ '--swatch': row.color } as CSSProperties} aria-hidden="true" />
                  {row.name}
                </span>
              </td>
              <td>{[row.size, row.lengthM !== null ? `${formatMetres(row.lengthM)} m en total` : null].filter(Boolean).join(', ') || NOT_MEASURED}</td>
              <td className="gw-rooms__num">{row.count}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

/** The slabs, rafts, floors and roofs: their surface in one line of its own, apart from the rooms and not added to them. */
function SlabLines({ cuadro }: { cuadro: Cuadro }) {
  if (cuadro.slabs.length === 0) return null;
  return (
    <table className="gw-rooms__table gw-rooms__slabs">
      <tbody>
        <tr>
          <th scope="row" title={slabNames(cuadro)}>
            Superficie de losa
          </th>
          <td className="gw-rooms__num">{formatSquare(cuadro.slabAreaM2)}</td>
          <td className="gw-rooms__num">{formatMetres(cuadro.slabPerimeterM)}</td>
        </tr>
      </tbody>
    </table>
  );
}
