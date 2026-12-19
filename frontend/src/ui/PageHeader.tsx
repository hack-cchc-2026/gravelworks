import type { ReactNode, Ref } from 'react';
import { BackNav } from '../app/BackNav';
import './page-header.css';

type Part = 'title' | 'summary' | 'aside' | 'actions' | 'nav';

type PageHeaderProps = {
  /** The text of the h1: the name of the page or of the project. It wraps, it is never cut. */
  title: ReactNode;
  /** The tooltip of the h1, for a title that comes from data (a project name). */
  titleTip?: string;
  /** The round back button on the line of the title. */
  back?: { to: string; label: string };
  /** One line about the page, beside the actions; it wraps instead of ending in «…». */
  summary?: ReactNode;
  /** The buttons of the page, at the right end of the title row. Below 720 px, two or more go on a row of their own. */
  actions?: ReactNode;
  /** The second row: the tabs or the stages of the page, with its filters at the right end. */
  nav?: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
  /** A layout whose child routes fill the head through portals: the empty elements they render into. */
  summarySlot?: Ref<HTMLDivElement>;
  actionsSlot?: Ref<HTMLDivElement>;
  /** A slot between the summary and the actions, on the first row: what does not fit in the navigation row (filters). */
  asideSlot?: Ref<HTMLDivElement>;
  navRef?: Ref<HTMLDivElement>;
  /** Extra class names and test ids of the parts, for a layout that styles or finds them by its own names. */
  parts?: Partial<Record<Part, { className?: string; testId?: string }>>;
};

const join = (...names: (string | undefined)[]) => names.filter(Boolean).join(' ');

/**
 * The head of every page: the title (with its back button) and the actions in the first row, and the navigation in the
 * second. The same grid for a project and for the sections outside one, so they line up and nothing jumps between them.
 *
 * It adds no wrapper: its parts are its direct children, so a layout can reach them (`:has`, `:empty`, observers).
 * A part shows only when it is given, as content or as a slot.
 */
export function PageHeader({ title, titleTip, back, summary, actions, nav, className, ref, summarySlot, actionsSlot, asideSlot, navRef, parts = {} }: PageHeaderProps) {
  const heading = (
    <h1 className={back ? undefined : join('gw-page-header__title', parts.title?.className)} title={titleTip} data-testid={back ? undefined : parts.title?.testId}>
      {title}
    </h1>
  );
  return (
    <div ref={ref} className={join('gw-page-header', className)}>
      {back ? (
        <BackNav back={back} className={join('gw-page-header__title', parts.title?.className)}>
          {heading}
        </BackNav>
      ) : (
        heading
      )}
      {(nav !== undefined || navRef) && (
        <div ref={navRef} className={join('gw-page-header__nav', parts.nav?.className)} data-testid={parts.nav?.testId}>
          {nav}
        </div>
      )}
      {(summary !== undefined || summarySlot) && (
        <div
          ref={summarySlot}
          className={join('gw-page-header__summary gw-muted', parts.summary?.className)}
          aria-live={summarySlot ? 'polite' : undefined}
          data-testid={parts.summary?.testId}
        >
          {summary}
        </div>
      )}
      {asideSlot && <div ref={asideSlot} className={join('gw-page-header__aside', parts.aside?.className)} data-testid={parts.aside?.testId} />}
      {(actions !== undefined || actionsSlot) && (
        <div ref={actionsSlot} className={join('gw-page-header__actions', parts.actions?.className)} data-testid={parts.actions?.testId}>
          {actions}
        </div>
      )}
    </div>
  );
}
