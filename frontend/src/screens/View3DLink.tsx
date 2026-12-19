import { Box } from 'lucide-react';
import { Link } from 'react-router-dom';
import { paths } from '../app/paths';

/**
 * «Ver en 3D»: opens the 3D view on the sheet of the editor. It sits beside «Exportar» over the top-right corner of
 * the canvas; on a phone it keeps the icon only and the name stays for screen readers.
 */
export function View3DLink({ projectId, pageId }: { projectId: string; pageId: string }) {
  return (
    <Link to={paths.vista3d(projectId, pageId)} className="gw-btn gw-view3d" title="Ver lo medido en esta hoja en 3D">
      <Box aria-hidden="true" />
      <span className="gw-view3d__label">Ver en 3D</span>
    </Link>
  );
}
