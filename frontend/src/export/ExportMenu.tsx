import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useApi } from '../api/context';
import { queryKeys, useProject } from '../api/queries';
import { DxfMenuItem } from './DxfMenuItem';
import { quantitiesFileName, sheetFileName } from './filenames';
import { IfcMenuItem } from './IfcMenuItem';
import './export.css';

export type ExportMenuProps = {
  projectId: string;
  /** In the editor: also offers the PDF and the DXF of this sheet. */
  pageId?: string;
};

/**
 * "Exportar" button with a short menu. The options the backend builds are plain links with
 * `download`: behind IAP, the cookies travel on their own. The DXF is built in the browser.
 */
export function ExportMenu({ projectId, pageId }: ExportMenuProps) {
  const api = useApi();
  const project = useProject(projectId);
  const page = useQuery({
    queryKey: queryKeys.page(pageId ?? ''),
    queryFn: () => api.getPage(pageId ?? ''),
    enabled: Boolean(pageId),
  });
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  // Where focus lands once the menu is shown: the first or the last option.
  const focusTarget = useRef<'first' | 'last'>('first');

  const items = () => Array.from(menu.current?.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    const list = items();
    (focusTarget.current === 'last' ? list[list.length - 1] : list[0])?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function closeAndFocusButton() {
    setOpen(false);
    button.current?.focus();
  }

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    focusTarget.current = event.key === 'ArrowUp' ? 'last' : 'first';
    if (open) {
      const list = items();
      (event.key === 'ArrowUp' ? list[list.length - 1] : list[0])?.focus();
    } else {
      setOpen(true);
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const index = list.findIndex((item) => item === document.activeElement);
    const move = (to: number) => {
      event.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(list.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        closeAndFocusButton();
        break;
      case 'Tab':
        setOpen(false);
        break;
    }
  }

  // Closing right away could remove the link before the browser starts the download.
  function closeAfterClick() {
    setTimeout(() => setOpen(false), 0);
  }

  const projectName = project.data?.name;

  return (
    <div className="gw-export" ref={root}>
      <button
        ref={button}
        type="button"
        className="gw-btn"
        title="Exportar"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          focusTarget.current = 'first';
          setOpen((current) => !current);
        }}
        onKeyDown={onButtonKeyDown}
      >
        <Download aria-hidden="true" />
        <span className="gw-export__label">Exportar</span>
      </button>
      {open && (
        <div id={menuId} ref={menu} className="gw-export__menu" role="menu" aria-label="Exportar" onKeyDown={onMenuKeyDown}>
          <a
            role="menuitem"
            className="gw-export__item"
            href={api.exportXlsxUrl(projectId)}
            download={quantitiesFileName(projectName, 'xlsx')}
            title="Cantidades del proyecto (Excel)"
            onClick={closeAfterClick}
          >
            <FileSpreadsheet aria-hidden="true" />
            Excel
          </a>
          <a
            role="menuitem"
            className="gw-export__item"
            href={api.exportCsvUrl(projectId)}
            download={quantitiesFileName(projectName, 'csv')}
            title="Cantidades del proyecto (CSV)"
            onClick={closeAfterClick}
          >
            <FileText aria-hidden="true" />
            CSV
          </a>
          {pageId && (
            <a
              role="menuitem"
              className="gw-export__item"
              href={api.exportPdfUrl(pageId)}
              download={sheetFileName(projectName, page.data?.name)}
              title="Esta hoja con sus mediciones (PDF)"
              onClick={closeAfterClick}
            >
              <FileText aria-hidden="true" />
              PDF de la hoja
            </a>
          )}
          {pageId && (
            <DxfMenuItem
              projectId={projectId}
              pageId={pageId}
              page={page.data}
              projectName={projectName}
              onDone={() => setOpen(false)}
            />
          )}
          {pageId && <IfcMenuItem projectId={projectId} pageId={pageId} projectName={projectName} onDone={closeAfterClick} />}
        </div>
      )}
    </div>
  );
}
