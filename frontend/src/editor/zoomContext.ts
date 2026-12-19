import { createContext } from 'react';

/** What PlanCanvas offers to the zoom buttons of the toolbar. */
export type PlanZoom = {
  zoom: number;
  zoomIn: () => void;
  zoomOut: () => void;
  /** «Ajustar»: frames the content of the sheet (its measurements or its ink), or the whole sheet. */
  fit: () => void;
  /** «Ver hoja completa»: the whole sheet, zoom 1. */
  fitSheet: () => void;
  /** Centers the view on a point of the sheet (normalized), zoomed in on its surroundings. */
  centerOn: (point: { x: number; y: number }) => void;
};

/** Provided by PlanCanvas; null while the image loads or failed, when there is nothing to zoom. */
export const PlanZoomContext = createContext<PlanZoom | null>(null);
