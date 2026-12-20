import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { usePropuestaView } from '../assistant/views/propuesta';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useApi } from '../api/context';
import { errorMessage } from '../api/errors';
import type { AssignSummary } from '../api/propuesta';
import { queryKeys } from '../api/queries';
import { paths } from '../app/paths';
import { budgetKey, pricesKey } from '../propuesta/queries';
import { ErrorAlert } from '../ui/ErrorAlert';
import { itemizadoOf, parsePriceCsv, toDefinitions, type ParsedCsv } from './csv';

/** Records per `unit-prices:import` call, so a long CSV does not become one huge request. */
const BATCH = 500;
const SHOWN_ERRORS = 8;

type Loaded = { count: number; assign: AssignSummary | null };

/**
 * Unit prices of the project from a CSV: it is read and checked here, imported into the price catalog tied to the
 * tender's itemizado, and then the backend gives each partida the price of its same code and unit.
 */
export function PreciosScreen() {
  const { projectId = '' } = useParams();
  const api = useApi();
  const queryClient = useQueryClient();
  const archives = useQuery({
    queryKey: queryKeys.expedienteArchives(projectId),
    queryFn: () => api.expediente.listArchives(projectId),
  });
  const [file, setFile] = useState<{ name: string; parsed: ParsedCsv } | null>(null);
  const [done, setDone] = useState<Loaded | null>(null);
  const itemizado = archives.data ? itemizadoOf(archives.data) : null;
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

  async function pickFile(input: HTMLInputElement) {
    const picked = input.files?.[0];
    input.value = '';
    if (!picked) return;
    setDone(null);
    load.reset();
    setFile({ name: picked.name, parsed: parsePriceCsv(await picked.text()) });
  }

  if (archives.isError) return <ErrorAlert onRetry={() => void archives.refetch()}>{errorMessage(archives.error)}</ErrorAlert>;
  if (archives.isPending) return <p className="gw-muted">Cargando la licitación</p>;

  const parsed = file?.parsed;
  return (
    <div className="gw-prop">
      <section className="gw-card" aria-label="Cargar precios unitarios">
        <h2>Precios unitarios</h2>
        {itemizado ? (
          <p className="gw-muted">
            Los precios quedan asociados al itemizado <strong>{itemizado}</strong> y se asignan a cada partida por su código y unidad.
          </p>
        ) : (
          <ErrorAlert small>
            El proyecto no tiene un único itemizado (.xlsx) confirmado en su licitación. Súbelo primero en la cubicación.
          </ErrorAlert>
        )}
        <p className="gw-muted">
          Un CSV con las columnas <code>codigo</code>, <code>descripcion</code>, <code>unidad</code>, <code>pu</code> y, si quieres,{' '}
          <code>moneda</code> (UF o CLP; UF si falta). Sirve el separador «;» o «,», y la coma o el punto decimal.
        </p>
        <label className="gw-btn">
          Elegir CSV
          <input type="file" accept=".csv,text/csv" hidden disabled={!itemizado || load.isPending} onChange={(e) => void pickFile(e.currentTarget)} />
        </label>
      </section>

      {file && parsed && (
        <section className="gw-card" aria-label="Revisión del CSV">
          <h3>{file.name}</h3>
          {parsed.missingColumns.length > 0 ? (
            <ErrorAlert small>Al encabezado le falta: {parsed.missingColumns.join(', ')}.</ErrorAlert>
          ) : (
            <>
              <p>
                {parsed.rows.length} precios listos para cargar
                {parsed.errors.length > 0 && ` · ${parsed.errors.length} líneas con problemas, que no se cargan`}.
              </p>
              {parsed.errors.length > 0 && (
                <ul className="gw-muted" aria-label="Líneas con problemas">
                  {parsed.errors.slice(0, SHOWN_ERRORS).map((error) => (
                    <li key={error.line}>
                      Línea {error.line}: {error.reason}
                    </li>
                  ))}
                  {parsed.errors.length > SHOWN_ERRORS && <li>Y {parsed.errors.length - SHOWN_ERRORS} líneas más.</li>}
                </ul>
              )}
              {parsed.rows.length > 0 && !done && (
                <button type="button" className="gw-btn gw-btn--primary" disabled={!itemizado || load.isPending} onClick={() => load.mutate()}>
                  {load.isPending ? 'Cargando precios' : `Cargar ${parsed.rows.length} precios`}
                </button>
              )}
            </>
          )}
          {load.isError && <ErrorAlert small>{errorMessage(load.error)}</ErrorAlert>}
        </section>
      )}

      {done && (
        <section className="gw-card" aria-label="Resultado de la carga" role="status">
          <p>{done.count} precios cargados en el catálogo.</p>
          {done.assign ? (
            <p>
              {done.assign.asignadas} partidas con precio
              {done.assign.sin_precio.length > 0 && ` · ${done.assign.sin_precio.length} sin precio en el CSV`}
              {done.assign.unidad_distinta.length > 0 && ` · ${done.assign.unidad_distinta.length} con otra unidad`}
              {done.assign.sin_cantidad.length > 0 && ` · ${done.assign.sin_cantidad.length} todavía sin cantidad`}.{' '}
              <Link to={paths.itemizado(projectId)}>Ver el itemizado</Link>
            </p>
          ) : (
            <p className="gw-muted">
              Este servidor todavía no asigna los precios solo: elígelos por partida en la{' '}
              <Link to={paths.propuesta(projectId)}>propuesta</Link>.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
