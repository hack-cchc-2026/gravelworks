import { useApi } from '../api/context';
import type { Page } from '../api/types';
import './editor.css';

/**
 * The plan of one sheet. For now it only shows the image fitted to the area;
 * FE-04 replaces the body with the Konva viewer (zoom, pan) and FE-05, FE-07
 * and FE-08 add the scale and the measuring tools on top.
 */
export function PlanViewer({ page }: { page: Page }) {
  const api = useApi();
  return <img className="gw-plan-preview" src={api.pageImageUrl(page)} alt={`Plano ${page.name}`} />;
}
