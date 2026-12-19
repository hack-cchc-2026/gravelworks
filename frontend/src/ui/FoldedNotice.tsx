import { ChevronDown, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * A notice with several items folded into one line (gw-disclosure): the count and the first item, cut to the line.
 * Open, the full list goes under it. `danger` when one of them is urgent; otherwise it is a warning.
 */
export function FoldedNotice({ count, first, danger, children }: { count: string; first: string; danger: boolean; children: ReactNode }) {
  return (
    <details className={danger ? 'gw-alert gw-disclosure' : 'gw-alert gw-alert--warning gw-disclosure'}>
      <summary className="gw-disclosure__summary">
        <TriangleAlert aria-hidden="true" />
        <strong className="gw-disclosure__count">{count}</strong>
        <span className="gw-disclosure__first">{first}</span>
        <ChevronDown className="gw-disclosure__chevron" aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}
