import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { GRAVEDAD_LABEL, type Gravedad } from './types';

const ICON: Record<Gravedad, typeof Info> = { alta: CircleAlert, media: TriangleAlert, baja: Info };
const TONE: Record<Gravedad, string> = { alta: 'gw-badge--danger', media: 'gw-badge--warning', baja: 'gw-badge--info' };

/** The badge of a severity: an icon and the word, so the color is never the only sign. */
export function GravedadBadge({ gravedad }: { gravedad: Gravedad }) {
  const Icon = ICON[gravedad];
  return (
    <span className={`gw-badge ${TONE[gravedad]} gw-rev__sev`}>
      <Icon aria-hidden="true" />
      Gravedad {GRAVEDAD_LABEL[gravedad].toLowerCase()}
    </span>
  );
}
