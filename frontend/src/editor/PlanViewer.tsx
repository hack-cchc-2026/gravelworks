import { useRef, type ReactNode } from 'react';
import { useApi } from '../api/context';
import type { Page } from '../api/types';
import { PlanCanvas } from './PlanCanvas';
import { HistoryButtons } from './tools/HistoryButtons';
import { ShapesLayer } from './tools/ShapesLayer';
import { TakeoffNotice } from './tools/TakeoffNotice';
import { TakeoffTools } from './tools/TakeoffTools';
import { Toolbar } from './Toolbar';
import { useImage } from './useImage';
import './editor.css';

type Props = {
  page: Page;
  /** Konva nodes drawn over the sheet: the extension point described in viewContext.ts. */
  children?: ReactNode;
};

/**
 * The plan of one sheet: the image on a Konva canvas with zoom and pan, the floating
 * toolbar and the zoom control. FE-05 adds the scale to the toolbar; FE-07 and FE-08
 * draw their measuring tools over the image.
 */
export function PlanViewer({ page, children }: Props) {
  // Another sheet is another viewer: zoom and scroll start over.
  return (
    <PlanViewerFrame key={page.id} page={page}>
      {children}
    </PlanViewerFrame>
  );
}

function PlanViewerFrame({ page, children }: Props) {
  const api = useApi();
  const { state, retry } = useImage(api.pageImageUrl(page));
  const frameRef = useRef<HTMLDivElement>(null);
  // Inside the canvas when there is one, so the toolbar and what it opens can use usePlanView.
  const toolbar = (
    <Toolbar>
      <HistoryButtons page={page} />
    </Toolbar>
  );

  return (
    <div className="gw-viewer" ref={frameRef}>
      {state.status === 'ready' && (
        <PlanCanvas
          image={state.image}
          imageWidth={page.width_px ?? state.image.naturalWidth}
          imageHeight={page.height_px ?? state.image.naturalHeight}
          label={`Plano ${page.name}`}
          wheelArea={frameRef}
          overlay={toolbar}
        >
          <ShapesLayer page={page} />
          <TakeoffTools page={page} />
          {children}
        </PlanCanvas>
      )}
      {state.status === 'loading' && (
        <div className="gw-viewer__message">
          <p className="gw-muted" role="status">
            Cargando el plano…
          </p>
        </div>
      )}
      {state.status === 'error' && (
        <div className="gw-viewer__message">
          <div className="gw-alert" role="alert">
            No se pudo cargar la imagen del plano.
            <button type="button" className="gw-btn" onClick={retry}>
              Reintentar
            </button>
          </div>
        </div>
      )}
      {state.status !== 'ready' && toolbar}
      <TakeoffNotice />
    </div>
  );
}
