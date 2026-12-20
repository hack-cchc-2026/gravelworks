import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useApi } from '../api/context';
import type { Page } from '../api/types';
import { contentBox, imageInkBox } from './contentBox';
import { PlanCanvas } from './PlanCanvas';
import { planSize } from './planSize';
import { RoomLabelsLayer } from './recintos/RoomLabelsLayer';
import { RoomsButtons } from './recintos/RoomsButtons';
import { RoomsPanel } from './recintos/RoomsPanel';
import { CalibrationLayer } from './scale/CalibrationLayer';
import { ScaleControl } from './scale/ScaleControl';
import { LayersControl } from '../capas/LayersControl';
import { LayersLayer, MarksLayer } from '../capas/LayersLayer';
import { CanvasContextMenu } from './tools/CanvasContextMenu';
import { HistoryButtons } from './tools/HistoryButtons';
import { usePageShapes } from './tools/queries';
import { MeasureButton } from './tools/MeasureButton';
import { ShapesLayer } from './tools/ShapesLayer';
import { TakeoffNotice } from './tools/TakeoffNotice';
import { TakeoffTools } from './tools/TakeoffTools';
import { DEFAULT_TOOL, useToolStore } from './toolStore';
import { Toolbar } from './Toolbar';
import { useImage } from './useImage';
import { ToolbarZoom } from './ZoomControl';
import './editor.css';

type Props = {
  page: Page;
  /** A cubicación draft edits shapes only; the scale belongs to the whole sheet. */
  editScale?: boolean;
  /**
   * Only to look (a closed cubicación revision): the shapes, the layers, the rooms and the zoom, without measuring,
   * undo, scale, selection or the right-click menu.
   */
  readOnly?: boolean;
  /** Konva nodes drawn over the sheet: the extension point described in viewContext.ts. */
  children?: ReactNode;
};

/**
 * The plan of one sheet: the image on a Konva canvas with zoom and pan, and the toolbar: a
 * rail on the right edge that ends with the zoom once the image is loaded. FE-05 adds the
 * scale to the toolbar; FE-07 and FE-08 draw their measuring tools over the image.
 */
export function PlanViewer({ page, editScale = true, readOnly = false, children }: Props) {
  // Another sheet is another viewer: zoom and scroll start over.
  return (
    <PlanViewerFrame key={page.id} page={page} editScale={editScale && !readOnly} readOnly={readOnly}>
      {children}
    </PlanViewerFrame>
  );
}

function PlanViewerFrame({ page, editScale = true, readOnly = false, children }: Props) {
  const api = useApi();
  const { state, retry } = useImage(api.pageImageUrl(page));
  const frameRef = useRef<HTMLDivElement>(null);
  // An image that loads but has no size cannot be fitted: that is an error too, not a blank canvas.
  const size = state.status === 'ready' ? planSize(page, state.image) : null;
  const status = state.status === 'ready' && !size ? 'empty' : state.status;
  // What «Ajustar» and the first view frame: the measurements, or the ink of the image. Unknown
  // (undefined) while the measurements load; when they fail, the ink.
  const shapes = usePageShapes(page.id);
  const image = state.status === 'ready' ? state.image : null;
  const content = useMemo(() => {
    if (!image || shapes.isPending) return undefined;
    return contentBox(shapes.data ?? [], () => imageInkBox(image));
  }, [image, shapes.isPending, shapes.data]);
  // Nothing is armed while only looking: a tool left from another sheet would not do anything here.
  useEffect(() => {
    if (readOnly) useToolStore.getState().setTool(DEFAULT_TOOL);
  }, [readOnly]);
  // Inside the canvas when there is one, so the toolbar and what it opens can use usePlanView.
  const toolbar = (
    <Toolbar tools={readOnly ? undefined : <MeasureButton page={page} />} after={<ToolbarZoom />}>
      {!readOnly && (
        <>
          <HistoryButtons page={page} />
          <span className="gw-viewer__sep" aria-hidden="true" />
        </>
      )}
      <RoomsButtons />
      <span className="gw-viewer__sep" aria-hidden="true" />
      {editScale && <ScaleControl page={page} />}
      <LayersControl page={page} />
    </Toolbar>
  );

  return (
    <div className="gw-viewer" ref={frameRef}>
      {state.status === 'ready' && size && (
        <PlanCanvas
          image={state.image}
          imageWidth={size.width}
          imageHeight={size.height}
          label={`Plano ${page.name}`}
          wheelArea={frameRef}
          overlay={
            <>
              {toolbar}
              {/* The right-click menu: in the overlay, where it reaches the plan view and its zoom. */}
              {!readOnly && <CanvasContextMenu page={page} frame={frameRef} />}
            </>
          }
          contentBox={content}
        >
          <LayersLayer page={page} />
          <ShapesLayer page={page} />
          <RoomLabelsLayer page={page} />
          {!readOnly && <TakeoffTools page={page} />}
          {children}
          <MarksLayer page={page} />
          {editScale && <CalibrationLayer />}
        </PlanCanvas>
      )}
      {status === 'loading' && (
        <div className="gw-viewer__message">
          <p className="gw-muted" role="status">
            Cargando el plano
          </p>
        </div>
      )}
      {(status === 'error' || status === 'empty') && (
        <div className="gw-viewer__message">
          <div className="gw-alert" role="alert">
            {status === 'empty'
              ? 'La imagen del plano llegó sin tamaño y no se puede mostrar.'
              : 'No se pudo cargar la imagen del plano.'}
            <button type="button" className="gw-btn" onClick={retry}>
              Reintentar
            </button>
          </div>
        </div>
      )}
      {status !== 'ready' && toolbar}
      <TakeoffNotice />
      <RoomsPanel page={page} />
    </div>
  );
}
