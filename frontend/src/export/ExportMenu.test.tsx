import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
afterEach(() => {
  vi.restoreAllMocks();
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

function readText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

/** Catches the file the browser would download: its blob and its name. */
function catchDownload() {
  const caught: { blob?: Blob; fileName?: string } = {};
  URL.createObjectURL = vi.fn((made: Blob) => {
    caught.blob = made;
    return 'blob:dxf';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    caught.fileName = this.download;
  });
  return caught;
}

/** The mock serves data: URLs; the real client serves these same-origin routes. */
function clientWithRealUrls(): ApiClient {
  return {
    ...createMockClient({ seed: true }),
    exportCsvUrl: (id) => `/api/projects/${id}/export.csv`,
    exportXlsxUrl: (id) => `/api/projects/${id}/export.xlsx`,
    exportPdfUrl: (id) => `/api/pages/${id}/export.pdf`,
  };
}

async function openProject() {
  const client = clientWithRealUrls();
  const project = await client.getProject(MOCK_SEED.projectId);
  const view = renderApp(paths.project(project.id), { client });
  await screen.findByRole('list', { name: 'Hojas' });
  await screen.findByRole('heading', { name: project.name });
  return { ...view, client, project };
}

async function openEditor(overrides: Partial<ApiClient> = {}) {
  const client = { ...clientWithRealUrls(), ...overrides };
  const project = await client.getProject(MOCK_SEED.projectId);
  const [page] = await client.listPages(project.id);
  const view = renderApp(paths.page(project.id, page.id), { client });
  await screen.findByRole('button', { name: (name) => name.startsWith(page.name) });
  return { ...view, client, project, page };
}

const exportButton = () => screen.getByRole('button', { name: 'Exportar' });

/** In the sheets of a project, the exports live in the ⋮ of the head («Más acciones»), not in an «Exportar» button. */
describe('exports in the project head', () => {
  const moreButton = () => within(screen.getByTestId('project-actions')).getByRole('button', { name: 'Más acciones' });

  it('offers no «Exportar» button, only the ⋮, and tells its state', async () => {
    const user = userEvent.setup();
    await openProject();
    expect(screen.queryByRole('button', { name: 'Exportar' })).not.toBeInTheDocument();
    expect(moreButton()).toHaveAttribute('aria-haspopup', 'menu');
    expect(moreButton()).toHaveAttribute('aria-expanded', 'false');

    await user.click(moreButton());
    expect(screen.getByRole('menu', { name: 'Más acciones' })).toBeInTheDocument();
    expect(moreButton()).toHaveAttribute('aria-expanded', 'true');

    await user.click(moreButton());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('links the Excel and the CSV with a clear file name, and offers no PDF, DXF or IFC', async () => {
    const user = userEvent.setup();
    const { project } = await openProject();
    await user.click(moreButton());

    const excel = screen.getByRole('menuitem', { name: 'Exportar a Excel' });
    expect(excel).toHaveAttribute('title', 'Cantidades del proyecto (Excel)');
    expect(excel).toHaveAttribute('href', `/api/projects/${project.id}/export.xlsx`);
    expect(excel).toHaveAttribute('download', 'sede-vecinal-pudahuel-cantidades.xlsx');
    const csv = screen.getByRole('menuitem', { name: 'Exportar a CSV' });
    expect(csv).toHaveAttribute('title', 'Cantidades del proyecto (CSV)');
    expect(csv).toHaveAttribute('href', `/api/projects/${project.id}/export.csv`);
    expect(csv).toHaveAttribute('download', 'sede-vecinal-pudahuel-cantidades.csv');
    expect(screen.queryByRole('menuitem', { name: /PDF|DXF|IFC/ })).not.toBeInTheDocument();
  });

  it('Escape closes the menu and gives the focus back to the ⋮; a click outside closes it', async () => {
    const user = userEvent.setup();
    await openProject();
    await user.click(moreButton());
    expect(screen.getByRole('menuitem', { name: 'Abrir plano' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(moreButton()).toHaveFocus();

    await user.click(moreButton());
    await user.click(screen.getByRole('list', { name: 'Hojas' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes after choosing an export', async () => {
    const user = userEvent.setup();
    await openProject();
    await user.click(moreButton());
    const csv = screen.getByRole('menuitem', { name: 'Exportar a CSV' });
    // jsdom does not download; keep it from trying to navigate.
    csv.addEventListener('click', (event) => event.preventDefault());
    await user.click(csv);
    await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });
});

describe('ExportMenu in the editor', () => {
  it('adds the PDF of the sheet with its own file name', async () => {
    const user = userEvent.setup();
    const { page, project } = await openEditor();
    await user.click(exportButton());

    expect(screen.getAllByRole('menuitem')).toHaveLength(5);
    const pdf = screen.getByRole('menuitem', { name: 'PDF de la hoja' });
    expect(pdf).toHaveAttribute('title', 'Esta hoja con sus mediciones (PDF)');
    expect(pdf).toHaveAttribute('href', `/api/pages/${page.id}/export.pdf`);
    expect(pdf).toHaveAttribute('download', 'sede-vecinal-pudahuel-a-101-planta-general.pdf');
    expect(screen.getByRole('menuitem', { name: /Excel/ })).toHaveAttribute('href', `/api/projects/${project.id}/export.xlsx`);
  });

  it('builds the DXF of the sheet in metres and downloads it with its own file name', async () => {
    const user = userEvent.setup();
    await openEditor();
    const caught = catchDownload();
    await user.click(exportButton());

    const dxf = screen.getByRole('menuitem', { name: 'DXF para AutoCAD' });
    expect(dxf).not.toHaveAttribute('aria-disabled');
    expect(dxf).toHaveAttribute('title', 'Las mediciones de esta hoja en metros, una capa por partida (DXF)');
    await user.click(dxf);

    await vi.waitFor(() => expect(caught.fileName).toBe('sede-vecinal-pudahuel-a-101-planta-general.dxf'));
    const text = await readText(caught.blob as Blob);
    expect(text).toContain('$ACADVER\r\n  1\r\nAC1009');
    expect(text).toContain('unidades: metros, escala 1:100');
    expect(text).toMatch(/\r\n  0\r\nPOLYLINE\r\n/);
    expect(text.endsWith('  0\r\nEOF\r\n')).toBe(true);
    await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(exportButton()).toHaveFocus();
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:dxf'));
  });

  it('says it failed with a message of its own when the shapes cannot be read, and logs the raw error', async () => {
    const user = userEvent.setup();
    const raw = new Error('raw server text');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await openEditor({ getTakeoff: async () => Promise.reject(raw) });
    const caught = catchDownload();
    await user.click(exportButton());
    await user.click(screen.getByRole('menuitem', { name: 'DXF para AutoCAD' }));

    const menu = screen.getByRole('menu', { name: 'Exportar' });
    expect(await within(menu).findByRole('alert')).toHaveTextContent('Algo salió mal. Inténtalo de nuevo.');
    expect(screen.queryByText(/raw server text/)).not.toBeInTheDocument();
    expect(logged).toHaveBeenCalledWith(raw);
    expect(caught.fileName).toBeUndefined();
    // The menu stays open so the message can be read.
    expect(menu).toBeInTheDocument();
  });

  it('keeps the DXF disabled, with the reason, when the sheet has no scale', async () => {
    const user = userEvent.setup();
    const seeded = createMockClient({ seed: true });
    await openEditor({ getPage: async (id) => ({ ...(await seeded.getPage(id)), scale: null }) });
    const caught = catchDownload();
    await user.click(exportButton());

    const dxf = screen.getByRole('menuitem', { name: 'DXF para AutoCAD' });
    await vi.waitFor(() => expect(dxf).toHaveAttribute('aria-disabled', 'true'));
    expect(dxf).toHaveAttribute('title', 'La hoja no tiene escala. Fíjala para exportar en metros.');
    await user.click(dxf);
    expect(caught.fileName).toBeUndefined();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    // The arrows still reach it (End goes to the IFC option, the last one).
    await user.keyboard('{End}{ArrowUp}');
    expect(dxf).toHaveFocus();
  });

  it('the arrows move the focus between the options and wrap around', async () => {
    const user = userEvent.setup();
    await openEditor();
    await user.click(exportButton());
    const excel = screen.getByRole('menuitem', { name: /Excel/ });
    const csv = screen.getByRole('menuitem', { name: /CSV/ });
    const last = screen.getAllByRole('menuitem').at(-1);
    expect(excel).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(csv).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(last).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(excel).toHaveFocus();
    await user.keyboard('{End}');
    expect(last).toHaveFocus();
    await user.keyboard('{Home}');
    expect(excel).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(exportButton()).toHaveFocus();
  });

  it('ArrowDown on the button opens the menu on the first option, ArrowUp on the last', async () => {
    const user = userEvent.setup();
    await openEditor();
    exportButton().focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: /Excel/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    await user.keyboard('{ArrowUp}');
    expect(screen.getAllByRole('menuitem').at(-1)).toHaveFocus();
  });

  it('floats at the top-right corner of the canvas', async () => {
    await openEditor();
    expect(exportButton().closest('.gw-float--top-right')?.parentElement).toHaveClass('gw-editor__canvas');
  });
});
