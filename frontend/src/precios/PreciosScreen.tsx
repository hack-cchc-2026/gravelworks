import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Database, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApi } from '../api/context';
import { errorMessage } from '../api/errors';
import type { AssignSummary } from '../api/propuesta';
import { queryKeys } from '../api/queries';
import { paths } from '../app/paths';
import { usePropuestaView } from '../assistant/views/propuesta';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { plural } from '../lib/format';
import { formatUnitPrice } from '../propuesta/format';
import { budgetKey, pricesKey, usePrices } from '../propuesta/queries';
import { ErrorAlert } from '../ui/ErrorAlert';
import { itemizadoOf, parsePriceCsv, savedPrices, toDefinitions, type ListedPrice, type ParsedCsv } from './csv';
import './precios.css';

/** Records per `unit-prices:import` call, so a long CSV does not become one huge request. */
const BATCH = 500;
const SHOWN_ERRORS = 8;
const TEMPLATE = '\uFEFFcodigo;descripcion;unidad;pu;moneda\n1.1;Instalación de faenas;gl;650;UF\n1.2;Cierro provisorio;ml;1,6;UF\n';

type Loaded = { count: number; assign: AssignSummary | null };

/** The prices as a table whose own box scrolls, with a fixed header. `source` adds the file each price came from. */
function PriceTable({ label, rows, source = false }: { label: string; rows: ListedPrice[]; source?: boolean }) {
  return (
    <div className="gw-precios__preview">
      <table className="gw-precios__table" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Código</th>
            <th scope="col">Partida</th>
            <th scope="col">Unidad</th>
            <th scope="col" className="gw-precios__num">
              Precio unitario
            </th>
            {source && <th scope="col">Origen</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td className="gw-num">{row.code}</td>
              <td>{row.description}</td>
              <td>{row.unit}</td>
              <td className="gw-num gw-precios__num">{formatUnitPrice(row.amount, row.currency)}</td>
              {source && <td className="gw-muted">{row.source}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'plantilla-precios-unitarios.csv' });
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Unit prices of the project from a CSV: it is read and checked here, imported into the price catalog tied to the
 * tender's itemizado, and then the backend gives each partida the price of its same code and unit. A partida still
 * without quantity takes its price when the cubicación finishes.
 */
export function PreciosScreen() {
  const { projectId = '' } = useParams();
  const api = useApi();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const archives = useQuery({
    queryKey: queryKeys.expedienteArchives(projectId),
    queryFn: () => api.expediente.listArchives(projectId),
  });
  const [file, setFile] = useState<{ name: string; parsed: ParsedCsv } | null>(null);
  const [done, setDone] = useState<Loaded | null>(null);
  const [dragging, setDragging] = useState(false);
  const itemizado = archives.data ? itemizadoOf(archives.data) : null;
  const catalog = usePrices();
  const saved = itemizado && catalog.data ? savedPrices(catalog.data, itemizado) : [];
  // The agent of this tab is the one of the budget: these prices are what it values.
  useViewAgent(usePropuestaView(projectId));

  const load = useMutation({
    mutationFn: async (): Promise<Loaded> => {
      if (!file || !itemizado) throw new Error('nothing to load');
      const records = toDefinitions(file.parsed.rows, itemizado, file.name);
      let count = 0;
      for (let i = 0; i < records.length; i += BATCH) count += (await api.propuesta.importPrices(records.slice(i, i + BATCH))).length;
      return { count, assign: await api.propuesta.assignPrices(projectId) };
    },
    onSuccess: (result) => {
      setDone(result);
      void queryClient.invalidateQueries({ queryKey: pricesKey });
      void queryClient.invalidateQueries({ queryKey: budgetKey(projectId) });
    },
    onError: (cause) => console.error(cause),
  });

  async function read(picked: File | undefined) {
    if (!picked) return;
    setDone(null);
    load.reset();
    setFile({ name: picked.name, parsed: parsePriceCsv(await picked.text()) });
  }

  if (archives.isError) return <ErrorAlert onRetry={() => void archives.refetch()}>{errorMessage(archives.error)}</ErrorAlert>;
  if (archives.isPending) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando la licitación">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '40%' }} />
      </div>
    );
  }

  const parsed = file?.parsed;
  const ready = parsed && parsed.missingColumns.length === 0 ? parsed : null;
  const blocked = !itemizado || load.isPending;

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!blocked) void read(event.dataTransfer.files[0]);
  }

  return (
    <div className="gw-precios">
      <section className="gw-card" aria-label="Cargar precios unitarios">
        <div className="gw-card__head">
          <h2>Precios unitarios</h2>
          {itemizado && (
            <span className="gw-badge gw-badge--outline gw-precios__itemizado" title={`Itemizado de la licitación: ${itemizado}`}>
              <FileSpreadsheet aria-hidden="true" />
              {itemizado}
            </span>
          )}
        </div>
        <div className="gw-card__body gw-precios__body">
          {!itemizado && (
            <div className="gw-alert gw-alert--warning" role="alert">
              <span>
                El proyecto no tiene un único itemizado (.xlsx) confirmado en su licitación. Súbelo primero en la{' '}
                <Link to={paths.cubicacion(projectId)}>cubicación</Link>.
              </span>
            </div>
          )}
          <div
            className={['gw-precios__zone', dragging && 'gw-precios__zone--over', !itemizado && 'gw-precios__zone--off'].filter(Boolean).join(' ')}
            onDragEnter={(event) => {
              event.preventDefault();
              if (!blocked) setDragging(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
            }}
            onDrop={onDrop}
          >
            <Upload aria-hidden="true" />
            <p className="gw-precios__zone-title">Arrastra el CSV de precios hasta aquí</p>
            <p className="gw-muted">
              Columnas <code>codigo</code>, <code>descripcion</code>, <code>unidad</code>, <code>pu</code> y, si quieres, <code>moneda</code> (UF o CLP).
            </p>
            <div className="gw-precios__zone-actions">
              <button type="button" className="gw-btn gw-btn--text" onClick={downloadTemplate}>
                Descargar plantilla
              </button>
              <button type="button" className="gw-btn" disabled={blocked} onClick={() => inputRef.current?.click()}>
                Elegir CSV
              </button>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              aria-label="Elegir CSV"
              disabled={blocked}
              onChange={(event) => {
                const picked = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                void read(picked);
              }}
            />
          </div>
        </div>
      </section>

      {file && parsed && (
        <section className="gw-card" aria-label="Revisión del CSV">
          <div className="gw-card__head">
            <h2 className="gw-precios__file">
              <FileText aria-hidden="true" />
              <span title={file.name}>{file.name}</span>
            </h2>
            {ready && (
              <div className="gw-precios__counts">
                <span className="gw-badge gw-badge--success gw-badge--dot">{plural(ready.rows.length, 'precio listo', 'precios listos')}</span>
                {ready.errors.length > 0 && (
                  <span className="gw-badge gw-badge--warning gw-badge--dot">{plural(ready.errors.length, 'línea con problemas', 'líneas con problemas')}</span>
                )}
              </div>
            )}
          </div>
          <div className="gw-card__body gw-precios__body">
            {!ready && <ErrorAlert small>Al encabezado le falta: {parsed.missingColumns.join(', ')}.</ErrorAlert>}
            {ready && ready.errors.length > 0 && (
              <div className="gw-alert gw-alert--warning" role="status">
                <div>
                  <p>Estas líneas no se cargan:</p>
                  <ul className="gw-precios__errors" aria-label="Líneas con problemas">
                    {ready.errors.slice(0, SHOWN_ERRORS).map((error) => (
                      <li key={error.line}>
                        Línea {error.line}: {error.reason}
                      </li>
                    ))}
                    {ready.errors.length > SHOWN_ERRORS && <li>Y {plural(ready.errors.length - SHOWN_ERRORS, 'línea más', 'líneas más')}.</li>}
                  </ul>
                </div>
              </div>
            )}
            {ready && ready.rows.length > 0 && (
              <PriceTable
                label="Precios del CSV"
                rows={ready.rows.map((row) => ({ key: String(row.line), code: row.code, description: row.description, unit: row.unit, amount: row.amount, currency: row.currency }))}
              />
            )}
            {load.isError && <ErrorAlert small>{errorMessage(load.error)}</ErrorAlert>}
          </div>
          {ready && ready.rows.length > 0 && !done && (
            <div className="gw-card__foot gw-precios__foot">
              <button type="button" className="gw-btn gw-btn--text" disabled={load.isPending} onClick={() => setFile(null)}>
                Descartar
              </button>
              <button
                type="button"
                className="gw-btn gw-btn--primary"
                disabled={blocked}
                aria-busy={load.isPending || undefined}
                onClick={() => load.mutate()}
              >
                {load.isPending && <span className="gw-spinner" aria-hidden="true" />}
                {load.isPending ? 'Cargando precios' : `Cargar ${plural(ready.rows.length, 'precio', 'precios')}`}
              </button>
            </div>
          )}
        </section>
      )}

      {done && <Result projectId={projectId} done={done} />}

      {!file && saved.length > 0 && (
        <section className="gw-card" aria-label="Precios cargados">
          <div className="gw-card__head">
            <h2 className="gw-precios__file">
              <Database aria-hidden="true" />
              Precios cargados
            </h2>
            <span className="gw-badge gw-badge--success gw-badge--dot">{plural(saved.length, 'precio', 'precios')}</span>
          </div>
          <div className="gw-card__body gw-precios__body">
            <PriceTable label="Precios cargados de la licitación" rows={saved} source />
          </div>
        </section>
      )}
      {catalog.isError && <ErrorAlert small>{errorMessage(catalog.error)}</ErrorAlert>}
    </div>
  );
}

function Result({ projectId, done }: { projectId: string; done: Loaded }) {
  const { assign } = done;
  const loaded = plural(done.count, 'precio cargado', 'precios cargados');
  if (!assign) {
    return (
      <section className="gw-card gw-card--pad gw-precios__result" aria-label="Resultado de la carga" role="status">
        <p className="gw-precios__result-title">
          <CircleCheck aria-hidden="true" />
          {loaded} en el catálogo.
        </p>
        <p className="gw-muted">
          Este servidor todavía no asigna los precios solo: elígelos por partida en la <Link to={paths.propuesta(projectId)}>propuesta</Link>.
        </p>
      </section>
    );
  }
  const total = assign.asignadas + assign.sin_precio.length + assign.sin_cantidad.length + assign.unidad_distinta.length;
  const share = total > 0 ? Math.round((assign.asignadas / total) * 100) : 0;
  return (
    <section className="gw-card gw-card--pad gw-precios__result" aria-label="Resultado de la carga" role="status">
      <div className="gw-precios__result-head">
        <p className="gw-precios__result-title">
          <CircleCheck aria-hidden="true" />
          {loaded}
        </p>
        <Link className="gw-btn gw-btn--primary" to={paths.itemizado(projectId)}>
          Ver el itemizado
        </Link>
      </div>
      <p className="gw-num">
        {assign.asignadas} de {plural(total, 'partida', 'partidas')} con precio
      </p>
      <div
        className="gw-meter"
        role="progressbar"
        aria-label="Partidas con precio"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share}
        style={{ '--share': `${share}%` } as CSSProperties}
      />
      <div className="gw-precios__counts">
        {assign.sin_cantidad.length > 0 && <span className="gw-badge gw-badge--info">{assign.sin_cantidad.length} sin cantidad todavía</span>}
        {assign.sin_precio.length > 0 && <span className="gw-badge gw-badge--warning">{assign.sin_precio.length} sin precio en el CSV</span>}
        {assign.unidad_distinta.length > 0 && <span className="gw-badge gw-badge--warning">{assign.unidad_distinta.length} con otra unidad</span>}
      </div>
      {assign.sin_cantidad.length > 0 && <p className="gw-muted">Las partidas sin cantidad toman su precio solas cuando termine la cubicación.</p>}
    </section>
  );
}
