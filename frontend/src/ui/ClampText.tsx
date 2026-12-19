import type { ReactNode } from 'react';
import './clamp.css';

type Props = {
  /** The whole text: it stays in the tooltip, so a clipped text can still be read. */
  text: string;
  /** Lines shown before the text is cut with an ellipsis. */
  lines?: 2 | 3;
  className?: string;
  children?: ReactNode;
};

/**
 * A text that wraps up to `lines` lines (2 by default) instead of running over or cutting at one line. When it is
 * longer, it ends in an ellipsis and the full text is in the tooltip (`title`).
 */
export function ClampText({ text, lines = 2, className, children }: Props) {
  return (
    <span className={className ? `gw-clamp gw-clamp--${lines} ${className}` : `gw-clamp gw-clamp--${lines}`} title={text}>
      {children ?? text}
    </span>
  );
}
