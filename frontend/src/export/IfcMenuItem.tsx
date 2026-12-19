import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Box } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { downloadText, ifcOfSheet, prepareIfc } from '../vista3d/ifc/exportIfc';
import { ifcFileName } from './filenames';
import './ifc-item.css';

export type IfcMenuItemProps = {
  projectId: string;
  pageId: string;
  projectName: string | undefined;
  /** Called once the file was handed to the browser, so the menu can close. */
  onDone: () => void;
};

const IFC_MIME = 'application/x-step';

/**
 * "Modelo 3D (IFC)" option of the export menu, in the editor. The file is built here from the takeoff of the sheet
 * (there is no endpoint for it): what was measured is lifted with the height or thickness of its partida.
 */
export function IfcMenuItem({ projectId, pageId, projectName, onDone }: IfcMenuItemProps) {
  const api = useApi();
  const queryClient = useQueryClient();
  const takeoff = useQuery({ queryKey: queryKeys.takeoff(pageId), queryFn: () => api.getTakeoff(pageId) });
  const conditions = useQuery({ queryKey: queryKeys.conditions(projectId), queryFn: () => api.listConditions(projectId) });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const reason = useMemo(() => {
    if (takeoff.isError || conditions.isError) return 'No se pudo leer la hoja. Intenta de nuevo.';
    if (!takeoff.data || !conditions.data) return 'Leyendo la hoja.';
    return prepareIfc(takeoff.data.page, takeoff.data.shapes, conditions.data).reason;
  }, [takeoff.data, takeoff.isError, conditions.data, conditions.isError]);

  async function download() {
    if (reason !== null || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      // Ask again: what was measured a moment ago must be in the file.
      const [fresh, partidas] = await Promise.all([
        queryClient.fetchQuery({ queryKey: queryKeys.takeoff(pageId), queryFn: () => api.getTakeoff(pageId), staleTime: 0 }),
        queryClient.fetchQuery({ queryKey: queryKeys.conditions(projectId), queryFn: () => api.listConditions(projectId), staleTime: 0 }),
      ]);
      const text = ifcOfSheet(fresh.page, fresh.shapes, partidas, projectName ?? 'Proyecto', new Date());
      downloadText(text, ifcFileName(projectName, fresh.page.name), IFC_MIME);
      onDone();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        role="menuitem"
        className="gw-export__item gw-export__item--button"
        aria-disabled={reason !== null || busy}
        title={reason ?? 'Descarga lo medido en esta hoja como modelo 3D, para abrirlo en Revit o en un visor BIM'}
        onClick={() => void download()}
      >
        <Box aria-hidden="true" />
        Modelo 3D (IFC)
      </button>
      {failed && (
        <p className="gw-export__note" role="alert">
          No se pudo armar el modelo. Intenta de nuevo.
        </p>
      )}
    </>
  );
}
