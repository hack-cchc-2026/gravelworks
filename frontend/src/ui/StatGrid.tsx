import type { ReactNode } from 'react';
import './stat.css';

type StatGridProps = {
  /** What the figures are about, for a screen reader: «Cifras del día». */
  label: string;
  children: ReactNode;
};

/** A row of figures, one card each, as wide as the page: four across on a computer, two on a phone. */
export function StatGrid({ label, children }: StatGridProps) {
  return (
    <ul className="gw-stats" aria-label={label}>
      {children}
    </ul>
  );
}

type StatCardProps = {
  /** What the figure counts, beside it on the same line: «por aprobar». */
  label: string;
  value: ReactNode;
  /** «danger»: the figure asks for action now (urgent items); only when it is not zero. */
  tone?: 'danger';
  /** A figure that filters the list to what it counts: a toggle button, pressed while its filter is on. */
  onClick?: () => void;
  pressed?: boolean;
};

/** One figure: the number and what it counts, on one line; a long label wraps beside the number, never under it. */
export function StatCard({ label, value, tone, onClick, pressed }: StatCardProps) {
  const className = tone ? `gw-card gw-stat gw-stat--${tone}` : 'gw-card gw-stat';
  const body = (
    <>
      <span className="gw-num gw-stat__value">{value}</span>
      <span className="gw-muted gw-stat__label">{label}</span>
    </>
  );
  if (onClick) {
    return (
      <li>
        <button type="button" className={`${className} gw-stat--button`} aria-pressed={pressed ?? false} onClick={onClick}>
          {body}
        </button>
      </li>
    );
  }
  return <li className={className}>{body}</li>;
}
