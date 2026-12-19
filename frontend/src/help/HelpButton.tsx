import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, GraduationCap, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { useCurrentView, type CurrentView } from '../app/currentView';
import { useActiveCondition } from '../conditions/queries';
import { InstallApp } from '../pwa/InstallApp';
import { helpFor, type HelpSection } from './content';
import './help.css';

const TITLE = 'Cómo leer esta vista';

/** Dispatch this on `window` to open the help of the screen on view. */
export const OPEN_HELP_EVENT = 'gw:abrir-ayuda';

/**
 * Round button of the top bar that opens a short help of the screen on view.
 * «Centro de ayuda» only shows when a help URL is configured (`VITE_HELP_URL`).
 */
export function HelpButton({ helpUrl = import.meta.env.VITE_HELP_URL }: { helpUrl?: string }) {
  const view = useCurrentView();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    popover.current?.focus();
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    // Capture: the editor also listens to Escape (back to the select tool) and must not get this one.
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div className="gw-menu-anchor" ref={root}>
      <button
        ref={button}
        type="button"
        className="gw-icon-btn gw-help__toggle"
        aria-label={TITLE}
        title={TITLE}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <GraduationCap aria-hidden="true" />
      </button>
      {open && (
        <div
          id={popoverId}
          ref={popover}
          className="gw-menu gw-menu--end gw-menu--wide gw-help"
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
        >
          <div className="gw-menu__head">
            <h2 id={titleId} className="gw-menu__title">
              {TITLE}
            </h2>
            <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar la ayuda" onClick={close}>
              <X aria-hidden="true" />
            </button>
          </div>
          <ViewHelp view={view} />
          <InstallApp />
          {helpUrl && (
            <a className="gw-btn gw-btn--block gw-help__center" href={helpUrl} target="_blank" rel="noreferrer">
              Centro de ayuda
              <ArrowUpRight aria-hidden="true" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** Mounted only while the popover is open, so a closed help asks nothing. */
function ViewHelp({ view }: { view: CurrentView }) {
  if (view.name === 'editor') return <EditorHelp projectId={view.projectId} pageId={view.pageId} />;
  return <Sections sections={helpFor(view.name)} />;
}

function EditorHelp({ projectId, pageId }: { projectId: string; pageId: string }) {
  const api = useApi();
  // Same cache entry as the editor screen: no new request while the sheet is open.
  const page = useQuery({ queryKey: queryKeys.page(pageId), queryFn: () => api.getPage(pageId) });
  const active = useActiveCondition(projectId);
  const hasScale = page.data ? page.data.scale !== null : null;
  return <Sections sections={helpFor('editor', { hasScale, activeKind: active?.kind ?? null })} />;
}

function Sections({ sections }: { sections: HelpSection[] }) {
  return (
    <div className="gw-help__sections">
      {sections.map((section) => (
        <section key={section.title} className="gw-help__section">
          <h3>{section.title}</h3>
          <p>{section.text}</p>
          {section.code && (
            <pre className="gw-help__code" tabIndex={0} aria-label={`Configuración: ${section.title}`}>
              <code>{section.code}</code>
            </pre>
          )}
        </section>
      ))}
    </div>
  );
}
