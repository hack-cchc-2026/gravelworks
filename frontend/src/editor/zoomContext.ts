import { createContext } from 'react';

/** What PlanCanvas offers to the zoom buttons of the toolbar. */
export type PlanZoom = { zoom: number; zoomIn: () => void; zoomOut: () => void; fit: () => void };

/** Provided by PlanCanvas; null while the image loads or failed, when there is nothing to zoom. */
export const PlanZoomContext = createContext<PlanZoom | null>(null);
