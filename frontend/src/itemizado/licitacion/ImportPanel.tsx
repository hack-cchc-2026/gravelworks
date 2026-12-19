import { FileUp, FlaskConical } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { COLUMN_FIELDS, COLUMN_LABEL, guessColumns, type ColumnField, type ColumnMap } from './columns';
import type { TenderState } from './compute';
import { buildState, isComplete, readDraft, type Draft } from './importer';
import type { Candidate } from './match';
import { decodeCsvBytes } from './parse';

const PREVIEW_ROWS = 8;

type ImportPanelProps = {
  /** Quantities of the project the rows can be linked to. */
  candidates: readonly Candidate[];
  /** The quantities of the project are still being read: a proposal made now would miss them. */
  loading: boolean;
  /** The example itemizado, offered only where the app runs on made-up data. */
  example?: string;
  onLoad: (state: TenderState) => void;
  /** Present when there is already a licitación to go back to. */
  onCancel?: () => void;
};

function readBytes(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/** The column of each field to the field of each column, for the selects of the preview. */
function fieldOfColumn(map: ColumnMap, column: number): ColumnField | '' {
  return COLUMN_FIELDS.find((field) => map[field] === column) ?? '';
}

/**
 * Step one: paste cells copied from Excel or choose a CSV. Step two: say which column is which, with a look at the
 * first rows. Loading it proposes a link for every row that is close to a measured quantity.
 */
export function ImportPanel({ candidates, loading, example, onLoad, onCancel }: ImportPanelProps) {
  const pasteId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function preview(source: string) {
    const read = readDraft(source);
    if (!read) {
      setProblem('No encontré celdas en el texto. Copia las filas desde Excel y pégalas aquí.');
      return;
    }
    setProblem(null);
    setDraft(read);
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      preview(decodeCsvBytes(await readBytes(file)));
    } catch {
      setProblem('No pude leer el archivo. Prueba con otro CSV.');
    }
  }

  function setHeader(hasHeader: boolean) {
    if (draft) setDraft({ ...draft, hasHeader, map: guessColumns(draft.table, hasHeader) });
  }

  function setField(column: number, value: string) {
    if (!draft) return;
    const map: ColumnMap = { ...draft.map };
    for (const field of COLUMN_FIELDS) if (map[field] === column) map[field] = null;
    if (value !== '') map[value as ColumnField] = column;
    setDraft({ ...draft, map });
  }

  function loadExample() {
    if (!example) return;
    const read = readDraft(example);
    if (read) onLoad(buildState(read, candidates));
  }

  if (!draft) {
    return (
      <section className="gw-card gw-card--pad gw-licitacion__import" aria-label="Cargar itemizado">
        <div className="gw-field">
          <label className="gw-label" htmlFor={pasteId}>
            Pega las celdas desde Excel
          </label>
          <textarea
            id={pasteId}
            className="gw-textarea gw-licitacion__paste"
            value={text}
            placeholder="Selecciona las filas en Excel, cópialas y pégalas aquí."
            onChange={(event) => setText(event.target.value)}
          />
          <p className="gw-hint">Con ítem, descripción y unidad como mínimo. La cantidad referencial es opcional.</p>
        </div>
        {problem && (
          <p className="gw-field-error" role="alert">
            {problem}
          </p>
        )}
        <div className="gw-licitacion__row">
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => preview(text)} disabled={text.trim() === ''}>
            Ver vista previa
          </button>
          <button type="button" className="gw-btn" onClick={() => fileInput.current?.click()}>
            <FileUp aria-hidden="true" />
            Subir CSV
          </button>
          <input ref={fileInput} type="file" accept=".csv,text/csv" hidden aria-label="Archivo CSV" onChange={onFile} />
          {example && (
            <button type="button" className="gw-btn" onClick={loadExample} disabled={loading}>
              <FlaskConical aria-hidden="true" />
              Cargar ejemplo
            </button>
          )}
          {onCancel && (
            <button type="button" className="gw-btn gw-btn--text" onClick={onCancel}>
              Cancelar
            </button>
          )}
        </div>
      </section>
    );
  }

  const body = draft.hasHeader ? draft.table.slice(1) : draft.table;
  const shown = draft.table.slice(0, PREVIEW_ROWS + (draft.hasHeader ? 1 : 0));
  const complete = isComplete(draft.map);

  return (
    <section className="gw-card gw-licitacion__import" aria-label="Vista previa">
      <div className="gw-licitacion__preview-head">
        <div>
          <h2>Elige las columnas</h2>
          <p className="gw-muted">
            Marca cuál es el ítem, la descripción, la unidad y, si la hay, la cantidad referencial. Las filas sin unidad quedan como títulos.
          </p>
        </div>
        <label className="gw-licitacion__check">
          <input type="checkbox" checked={draft.hasHeader} onChange={(event) => setHeader(event.target.checked)} />
          La primera fila es encabezado
        </label>
      </div>

      <div className="gw-licitacion__scroll" role="region" aria-label="Vista previa de las filas" tabIndex={0}>
        <table className="gw-licitacion__table gw-licitacion__table--preview">
          <thead>
            <tr>
              {draft.table[0]?.map((_, column) => (
                <th key={column} scope="col">
                  <select
                    className="gw-select gw-input--sm"
                    aria-label={`Columna ${column + 1}`}
                    value={fieldOfColumn(draft.map, column)}
                    onChange={(event) => setField(column, event.target.value)}
                  >
                    <option value="">Otra columna</option>
                    {COLUMN_FIELDS.map((field) => (
                      <option key={field} value={field}>
                        {COLUMN_LABEL[field]}
                      </option>
                    ))}
                  </select>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((cells, index) => (
              <tr key={index} className={draft.hasHeader && index === 0 ? 'is-header' : undefined}>
                {cells.map((cell, column) => (
                  <td key={column} title={cell}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="gw-licitacion__foot">
        <p className="gw-muted" aria-live="polite">
          {complete
            ? `${body.length === 1 ? '1 fila' : `${body.length} filas`} para cargar.`
            : 'Falta elegir la descripción y la unidad.'}
        </p>
        <div className="gw-licitacion__row">
          <button type="button" className="gw-btn" onClick={() => setDraft(null)}>
            Volver
          </button>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => onLoad(buildState(draft, candidates))} disabled={!complete || loading}>
            Cargar itemizado
          </button>
        </div>
      </div>
    </section>
  );
}
