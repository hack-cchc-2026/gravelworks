import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, networkError } from '../api/errors';
import { createMockClient, MOCK_SEED, type MockOptions } from '../api/mock';
import { chooseFromMenu, openMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { makeZip } from '../test/zip';

const pdf = (name = 'estructura.pdf') => new File([new Uint8Array(2048)], name, { type: 'application/pdf' });

/** The seeded project has two ready sheets: «A-101 Planta general» and a second one without scale. */
async function openSeededProject(mock: MockOptions = {}) {
  const client = createMockClient({ seed: true, pdfPages: 2, ...mock });
  const project = await client.getProject(MOCK_SEED.projectId);
  const view = renderApp(`/projects/${project.id}`, { client });
  await screen.findByRole('list', { name: 'Hojas' });
  return { ...view, client, project };
}

async function openEmptyProject() {
  const client = createMockClient({ pdfPages: 2 });
  const project = await client.createProject('Liceo Maipú');
  const view = renderApp(`/projects/${project.id}`, { client });
  await screen.findByText(/^Este proyecto no tiene planos/);
  return { ...view, client, project };
}

/** Fake clock for the 1 s poll; real time still moves it, so `findBy` keeps working. */
function userWithFakeClock(options: Parameters<typeof userEvent.setup>[0] = {}) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime, ...options });
}

const oneSecond = () => act(() => vi.advanceTimersByTimeAsync(1000));

const fileInput = () => screen.getByTestId('upload-input') as HTMLInputElement;

afterEach(() => {
  vi.useRealTimers();
});

describe('project detail: upload', () => {
  it('uploads a PDF from the dialog and its sheets go from pending to ready without reloading', async () => {
    const user = userWithFakeClock();
    const { client } = await openSeededProject();
    const listPages = vi.spyOn(client, 'listPages');

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    const dialog = screen.getByRole('dialog', { name: 'Subir planos' });
    expect(within(dialog).getByRole('button', { name: 'Subir' })).toBeDisabled();

    await user.upload(fileInput(), pdf());
    expect(within(dialog).getByText('1 archivo elegido')).toBeInTheDocument();
    expect(within(dialog).getByText('estructura.pdf')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));

    // The dialog closes and the progress shows above the sheets.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const panel = screen.getByRole('region', { name: 'Subida de planos' });
    expect(within(panel).getByText('estructura.pdf')).toBeInTheDocument();
    expect(await within(panel).findByText('Subiendo y procesando los planos')).toBeInTheDocument();

    const sheets = screen.getByRole('list', { name: 'Hojas' });
    await waitFor(() => expect(within(sheets).getAllByText('Procesando')).toHaveLength(2));
    expect(within(sheets).getAllByRole('link')).toHaveLength(2);
    expect(within(panel).queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument();

    await oneSecond();
    expect(await within(panel).findByText('Procesando · 1 lista · 0 con error · 2 en total')).toBeInTheDocument();
    expect(await within(sheets).findByRole('link', { name: /estructura · 1/ })).toBeInTheDocument();
    expect(within(sheets).getAllByText('Procesando')).toHaveLength(1);

    await oneSecond();
    expect(await within(panel).findByText('Subida completa')).toBeInTheDocument();
    expect(within(panel).getByText('2 listas · 0 con error · 2 en total')).toBeInTheDocument();
    await waitFor(() => expect(within(sheets).getAllByRole('link')).toHaveLength(4));
    expect(listPages.mock.calls.length).toBeGreaterThanOrEqual(3);

    await user.click(within(panel).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('region', { name: 'Subida de planos' })).not.toBeInTheDocument();
  });

  it('lists the files that cannot be uploaded with their reason and uploads only the valid ones', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { client, project } = await openEmptyProject();
    const createUpload = vi.spyOn(client, 'createUpload');

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    const dialog = screen.getByRole('dialog', { name: 'Subir planos' });

    const huge = pdf('enorme.pdf');
    Object.defineProperty(huge, 'size', { value: 200 * 1024 * 1024 + 1 });
    await user.upload(fileInput(), [
      new File(['hola'], 'notas.txt', { type: 'text/plain' }),
      new File([], 'vacio.pdf', { type: 'application/pdf' }),
      huge,
    ]);

    const chosen = within(dialog).getByRole('list', { name: 'Archivos elegidos' });
    const rows = within(chosen).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('notas.txt');
    expect(rows[0]).toHaveTextContent('Ese tipo de archivo no se admite. Sube un PDF, JPG, PNG, DWG o ZIP.');
    expect(rows[1]).toHaveTextContent('vacio.pdf');
    expect(rows[1]).toHaveTextContent('El archivo está vacío.');
    expect(rows[2]).toHaveTextContent('enorme.pdf');
    expect(rows[2]).toHaveTextContent('El archivo supera los 200 MB.');
    // Nothing valid yet: there is nothing to upload.
    expect(within(dialog).getByRole('button', { name: 'Subir' })).toBeDisabled();

    await user.click(within(dialog).getByRole('button', { name: 'Quitar notas.txt' }));
    expect(within(chosen).queryByText('notas.txt')).not.toBeInTheDocument();

    await user.upload(fileInput(), new File([new Uint8Array(512)], 'corte.png', { type: 'image/png' }));
    expect(within(dialog).getByText('3 archivos elegidos · 2 no se subirán')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));

    const panel = await screen.findByRole('region', { name: 'Subida de planos' });
    expect(within(panel).getAllByRole('listitem')).toHaveLength(1);
    expect(within(panel).getByText('corte.png')).toBeInTheDocument();
    expect(createUpload).toHaveBeenCalledTimes(1);
    expect(createUpload).toHaveBeenCalledWith(project.id, { name: 'corte.png', mime: 'image/png', size: 512 });
  });

  it('accepts files dropped on the zone', async () => {
    const user = userEvent.setup();
    await openEmptyProject();
    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    const dialog = screen.getByRole('dialog', { name: 'Subir planos' });
    const zone = within(dialog).getByText('Arrastra tus planos o un paquete ZIP hasta aquí').parentElement as HTMLElement;

    fireEvent.drop(zone, { dataTransfer: { files: [pdf('uno.pdf'), pdf('dos.pdf')] } });

    expect(within(dialog).getByText('2 archivos elegidos')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Subir' })).toBeEnabled();
  });

  it('closes the dialog with Escape or «Cancelar» without uploading, and returns the focus', async () => {
    const user = userEvent.setup();
    const { client } = await openEmptyProject();
    const createUpload = vi.spyOn(client, 'createUpload');
    const trigger = screen.getByRole('button', { name: 'Subir planos' });

    await user.click(trigger);
    expect(screen.getByRole('button', { name: 'Elegir archivos' })).toHaveFocus();
    await user.upload(fileInput(), pdf());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    // A dialog opened again starts empty.
    expect(screen.queryByRole('list', { name: 'Archivos elegidos' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(createUpload).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Subida de planos' })).not.toBeInTheDocument();
  });

  it('ignores a click on the backdrop while there are files chosen, and closes with it when there are none', async () => {
    const user = userEvent.setup();
    await openEmptyProject();
    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    let dialog = screen.getByRole('dialog', { name: 'Subir planos' });

    await user.upload(fileInput(), pdf());
    await user.click(dialog.parentElement as HTMLElement);
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('estructura.pdf')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Quitar estructura.pdf' }));
    await user.click(dialog.parentElement as HTMLElement);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // A click inside the dialog never closes it.
    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    dialog = screen.getByRole('dialog', { name: 'Subir planos' });
    await user.click(within(dialog).getByText('PDF, JPG, PNG, DWG o ZIP con antecedentes, de hasta 200 MB cada uno.'));
    expect(dialog).toBeInTheDocument();
  });

  it('keeps the focus inside the dialog when tabbing', async () => {
    const user = userEvent.setup();
    await openEmptyProject();
    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    const dialog = screen.getByRole('dialog', { name: 'Subir planos' });

    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('keeps Escape and the focus working after removing a file or losing the focus', async () => {
    const user = userEvent.setup();
    await openEmptyProject();
    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    const dialog = screen.getByRole('dialog', { name: 'Subir planos' });

    await user.upload(fileInput(), [pdf('uno.pdf'), pdf('dos.pdf')]);
    await user.click(within(dialog).getByRole('button', { name: 'Quitar uno.pdf' }));
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(dialog);

    // Even with the focus on nothing, Tab comes back in and Escape closes.
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    await user.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    (document.activeElement as HTMLElement).blur();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a server failure in plain words with «Reintentar», and the retry finishes the upload', async () => {
    const user = userWithFakeClock();
    const { client } = await openEmptyProject();
    vi.spyOn(client, 'createUpload').mockRejectedValueOnce(new ApiError(500, 'internal', 'Traceback (most recent call last)'));

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    await user.upload(fileInput(), pdf());
    await user.click(screen.getByRole('button', { name: 'Subir' }));

    const panel = await screen.findByRole('region', { name: 'Subida de planos' });
    expect(await within(panel).findByText('La subida terminó con errores')).toBeInTheDocument();
    expect(within(panel).getByRole('alert')).toHaveTextContent('El servidor tuvo un problema. Inténtalo de nuevo en un momento.');
    expect(panel).not.toHaveTextContent('Traceback');

    await user.click(within(panel).getByRole('button', { name: 'Reintentar estructura.pdf' }));
    expect(await within(panel).findByText('Subiendo y procesando los planos')).toBeInTheDocument();
    await oneSecond();
    await oneSecond();
    expect(await within(panel).findByText('Subida completa')).toBeInTheDocument();
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('uploads a DWG: shows «Convirtiendo DWG», then goes on with the PDF under the same name', async () => {
    const user = userWithFakeClock();
    const { client } = await openEmptyProject();
    const createUpload = vi.spyOn(client, 'createUpload');
    // The simulated conversion is instant; hold it to see the state.
    const realConvert = client.convertDwg.bind(client);
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(client, 'convertDwg').mockImplementation(async (file, signal) => {
      await gate;
      return realConvert(file, signal);
    });

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    await user.upload(fileInput(), new File([new Uint8Array(4096)], 'Planta baja.dwg'));
    const dialog = screen.getByRole('dialog', { name: 'Subir planos' });
    expect(within(dialog).getByText('1 archivo elegido')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));

    const panel = await screen.findByRole('region', { name: 'Subida de planos' });
    expect(await within(panel).findByText('Convirtiendo DWG')).toBeInTheDocument();
    expect(within(panel).getByText('Planta baja.dwg')).toBeInTheDocument();
    expect(createUpload).not.toHaveBeenCalled();
    release();
    expect(await within(panel).findByText('Planta baja.pdf')).toBeInTheDocument();
    expect(createUpload).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ name: 'Planta baja.pdf', mime: 'application/pdf' }));

    await oneSecond();
    await oneSecond();
    expect(await within(panel).findByText('Subida completa')).toBeInTheDocument();
  });

  it('CUB-01: prepares a ZIP from «Subir planos» with no question per file and lists every member, also after a reload', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const user = userEvent.setup();
    const { client, project, unmount } = await openEmptyProject();
    const createUpload = vi.spyOn(client, 'createUpload');
    const prepare = vi.spyOn(client.expediente, 'prepareArchive');
    const zip = new File(
      [makeZip([{ path: 'planos/ARQ-01.pdf' }, { path: 'cad/fundaciones.dxf' }, { path: 'Itemizado oficial.xlsx' }, { path: 'anexos/fotos.rar' }])],
      'Los Aromos.zip',
      { type: 'application/zip' },
    );

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    await user.upload(fileInput(), zip);
    const dialog = screen.getByRole('dialog', { name: 'Subir planos' });
    expect(within(dialog).getByText('Los Aromos.zip')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Subir' }));

    // One call for the whole package; the PDF queue is not used.
    await waitFor(() => expect(prepare).toHaveBeenCalledTimes(1));
    expect(createUpload).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Subida de planos' })).not.toBeInTheDocument();
    const done = await screen.findByText(/Los Aromos\.zip: 4 archivos preparados/);
    const note = done.closest('[role="status"]') as HTMLElement;
    expect(within(note).getByRole('list', { name: 'Sin preparar' })).toHaveTextContent('anexos/fotos.rar: El agente aún no puede leer este formato.');
    expect(within(note).getByRole('link', { name: 'Ir a Cubicación' })).toBeInTheDocument();

    const members = await screen.findByRole('list', { name: 'Documentos de Los Aromos.zip' });
    const row = (name: string) => within(members).getByText(name).closest('li') as HTMLElement;
    expect(within(members).getAllByRole('listitem')).toHaveLength(4);
    // CUB-03: the states are the live manifest's (the plan is being prepared; the rest is decided).
    expect(row('ARQ-01.pdf')).toHaveTextContent('Arquitectura');
    expect(row('ARQ-01.pdf')).toHaveTextContent(/En cola|Preparando|Listo/);
    expect(row('fundaciones.dxf')).toHaveTextContent('Referencia CAD');
    expect(row('fundaciones.dxf')).toHaveTextContent('Listo');
    expect(row('Itemizado oficial.xlsx')).toHaveTextContent('Itemizado');
    expect(row('Itemizado oficial.xlsx')).toHaveTextContent('Listo');
    expect(row('fotos.rar')).toHaveTextContent('Formato no admitido');
    expect(row('fotos.rar')).toHaveTextContent('El agente no admite este formato.');
    expect(row('fotos.rar')).not.toHaveTextContent(/Paquete del/);
    expect(members.closest('section')).toHaveTextContent(/Los Aromos\.zip · Paquete del/);

    // A reload asks the backend again: the members are still there, the note of this visit is not.
    unmount();
    renderApp(`/projects/${project.id}`, { client });
    const again = await screen.findByRole('list', { name: 'Documentos de Los Aromos.zip' });
    expect(within(again).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.queryByText(/archivos preparados/)).not.toBeInTheDocument();
    info.mockRestore();
  });

  it('CUB-01: says in plain words that a package could not be prepared, without the text of the server', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    const { client } = await openEmptyProject();
    vi.spyOn(client.expediente, 'prepareArchive').mockRejectedValue(new ApiError(422, 'invalid_study', 'El ZIP contiene rutas de archivo repetidas.'));

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    await user.upload(fileInput(), new File([new Uint8Array(64)], 'roto.zip', { type: 'application/zip' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Subir planos' })).getByRole('button', { name: 'Subir' }));

    expect(await screen.findByText('El paquete no se pudo preparar. Revisa que sea un ZIP válido, sin contraseña ni rutas repetidas.')).toBeInTheDocument();
    expect(screen.queryByText(/rutas de archivo repetidas/)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Antecedentes' })).not.toBeInTheDocument();
    errorLog.mockRestore();
  });

  it('shows «No se pudo convertir el DWG.» in one line and retries', async () => {
    const user = userWithFakeClock();
    const { client } = await openEmptyProject();
    vi.spyOn(client, 'convertDwg').mockRejectedValueOnce(new ApiError(503, 'dwg_conversion_failed', 'DWG conversion failed'));

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    await user.upload(fileInput(), new File([new Uint8Array(4096)], 'plano.dwg'));
    await user.click(screen.getByRole('button', { name: 'Subir' }));

    const panel = await screen.findByRole('region', { name: 'Subida de planos' });
    expect(await within(panel).findByRole('alert')).toHaveTextContent('No se pudo convertir el DWG.');
    await user.click(within(panel).getByRole('button', { name: 'Reintentar plano.dwg' }));
    await oneSecond();
    await oneSecond();
    expect(await within(panel).findByText('Subida completa')).toBeInTheDocument();
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says that the progress is temporarily unavailable when a poll fails, and goes on', async () => {
    const user = userWithFakeClock();
    const { client } = await openEmptyProject();
    vi.spyOn(client, 'getUpload').mockRejectedValueOnce(networkError());

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    await user.upload(fileInput(), pdf());
    await user.click(screen.getByRole('button', { name: 'Subir' }));
    const panel = await screen.findByRole('region', { name: 'Subida de planos' });
    await within(panel).findByText('Procesando el archivo');

    await oneSecond();
    expect(await within(panel).findByText(/No pudimos consultar el avance por un momento/)).toBeInTheDocument();
    expect(within(panel).getByText('Subiendo y procesando los planos')).toBeInTheDocument();

    await oneSecond();
    await waitFor(() => expect(within(panel).queryByText(/No pudimos consultar el avance/)).not.toBeInTheDocument());
    await oneSecond();
    expect(await within(panel).findByText('Subida completa')).toBeInTheDocument();
  });

  it('ends with errors in plain words when the server cannot process the file, without showing its text', async () => {
    const user = userWithFakeClock();
    const { client } = await openEmptyProject();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(client, 'getUpload').mockResolvedValue({ status: 'failed', page_count: null, pages_ready: 0, error: 'encrypted pdf' });

    await user.click(screen.getByRole('button', { name: 'Subir planos' }));
    await user.upload(fileInput(), pdf());
    await user.click(screen.getByRole('button', { name: 'Subir' }));
    const panel = await screen.findByRole('region', { name: 'Subida de planos' });
    await within(panel).findByText('Procesando el archivo');

    await oneSecond();
    expect(await within(panel).findByText('La subida terminó con errores')).toBeInTheDocument();
    expect(within(panel).getByRole('alert')).toHaveTextContent('No se pudo procesar el archivo.');
    expect(document.body).not.toHaveTextContent('encrypted pdf');
    expect(document.body).not.toHaveTextContent('Detalle del servidor');
    expect(warn).toHaveBeenCalledWith(expect.any(String), 'encrypted pdf');
    expect(within(panel).queryByRole('button', { name: /Reintentar/ })).not.toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Cerrar' })).toBeInTheDocument();
  });
});

describe('project detail: sheets', () => {
  it('opens the ready sheet with the lowest number from «Abrir plano», in the same tab', async () => {
    const user = userEvent.setup();
    const { client, project, router } = await openSeededProject();
    const [first] = await client.listPages(project.id);

    // «Subir planos» is the one visible action of the head; the rest is in its ⋮.
    expect(within(screen.getByTestId('project-actions')).getAllByRole('button').map((button) => button.textContent || button.getAttribute('aria-label'))).toEqual([
      'Subir planos',
      'Más acciones',
    ]);
    const menu = await openMenu(user, 'Más acciones');
    const open = within(menu).getByRole('menuitem', { name: 'Abrir plano' });
    expect(open).toHaveAttribute('href', `/projects/${project.id}/pages/${first.id}`);
    expect(open).not.toHaveAttribute('target');
    await user.click(open);
    expect(router.state.location.pathname).toBe(`/projects/${project.id}/pages/${first.id}`);
  });

  it('opens the viewer from the ⋮ and draws a DXF chosen on this computer', async () => {
    const user = userEvent.setup();
    await openSeededProject();
    const menu = await openMenu(user, 'Más acciones');
    await user.click(within(menu).getByRole('menuitem', { name: 'Ver archivo local' }));
    const dialog = screen.getByRole('dialog', { name: /Ver DXF/ });
    const dxf = new File(
      [['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '4', '21', '3', '0', 'ENDSEC', '0', 'EOF'].join('\n')],
      'planta.dxf',
    );
    await user.upload(dialog.querySelector('input[type="file"]') as HTMLInputElement, dxf);
    expect(await within(dialog).findByRole('img', { name: 'Dibujo DXF' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog', { name: /Ver DXF/ })).not.toBeInTheDocument();
  });

  it('exports the quantities of the project to Excel or CSV from the ⋮ of the head', async () => {
    const user = userEvent.setup();
    const { client, project } = await openSeededProject();
    const menu = await openMenu(user, 'Más acciones');
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Abrir plano', 'Ver archivo local', 'Exportar a Excel', 'Exportar a CSV']);
    const excel = within(menu).getByRole('menuitem', { name: 'Exportar a Excel' });
    expect(excel).toHaveAttribute('href', client.exportXlsxUrl(project.id));
    expect(excel.getAttribute('download')).toMatch(/\.xlsx$/);
    const csv = within(menu).getByRole('menuitem', { name: 'Exportar a CSV' });
    expect(csv).toHaveAttribute('href', client.exportCsvUrl(project.id));
    expect(csv.getAttribute('download')).toMatch(/\.csv$/);
  });

  it('opens the editor of a ready sheet when its row is clicked', async () => {
    const user = userEvent.setup();
    const { client, project, router } = await openSeededProject();
    const pages = await client.listPages(project.id);

    const sheets = screen.getByRole('list', { name: 'Hojas' });
    await user.click(within(sheets).getAllByRole('link')[1]);
    expect(router.state.location.pathname).toBe(`/projects/${project.id}/pages/${pages[1].id}`);
  });

  it('disables «Abrir plano» while the project has no ready sheet', async () => {
    const user = userEvent.setup();
    const { router } = await openEmptyProject();
    const before = router.state.location.pathname;
    const menu = await openMenu(user, 'Más acciones');
    const open = within(menu).getByRole('menuitem', { name: 'Abrir plano' });
    expect(open).toHaveAttribute('aria-disabled', 'true');
    expect(open).not.toHaveAttribute('href');
    await user.click(open);
    expect(router.state.location.pathname).toBe(before);
  });

  it('shows the status of a sheet that is not ready and does not link it', async () => {
    const client = createMockClient({ pdfPages: 2 });
    const project = await client.createProject('Obra');
    const ticket = await client.createUpload(project.id, { name: 'planos.pdf', mime: 'application/pdf', size: 10 });
    await client.putFile(ticket, new Blob([new Uint8Array(10)]));
    await client.completeUpload(ticket.source_file_id);
    await client.getUpload(ticket.source_file_id);
    renderApp(`/projects/${project.id}`, { client });

    const sheets = await screen.findByRole('list', { name: 'Hojas' });
    const rows = within(sheets).getAllByRole('listitem');
    expect(within(rows[0]).getByRole('link', { name: /planos · 1/ })).toHaveTextContent('Sin escala');
    expect(rows[1]).toHaveTextContent('planos · 2');
    expect(rows[1]).toHaveTextContent('Procesando');
    expect(within(rows[1]).queryByRole('link')).not.toBeInTheDocument();
  });

  it('refreshes the sheets every 2 s while one is pending, with no upload running, and stops when none is', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const twoSeconds = () => act(() => vi.advanceTimersByTimeAsync(2000));
    const client = createMockClient({ pdfPages: 2 });
    const project = await client.createProject('Obra');
    // An upload of an earlier visit: its file is complete and the server is still processing it.
    const ticket = await client.createUpload(project.id, { name: 'planos.pdf', mime: 'application/pdf', size: 10 });
    await client.putFile(ticket, new Blob([new Uint8Array(10)]));
    await client.completeUpload(ticket.source_file_id);
    const listPages = vi.spyOn(client, 'listPages');
    renderApp(`/projects/${project.id}`, { client });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const openPlan = async () => {
      const menu = await openMenu(user, 'Más acciones');
      const item = within(menu).getByRole('menuitem', { name: 'Abrir plano' });
      await user.keyboard('{Escape}');
      return item;
    };

    const sheets = await screen.findByRole('list', { name: 'Hojas' });
    expect(within(sheets).getAllByText('Procesando')).toHaveLength(2);
    expect(await openPlan()).toHaveAttribute('aria-disabled', 'true');
    const before = listPages.mock.calls.length;

    await twoSeconds();
    await waitFor(() => expect(listPages.mock.calls.length).toBe(before + 1));
    expect(within(sheets).getAllByText('Procesando')).toHaveLength(2);

    // The server finishes the first sheet; the screen learns it on its next refresh.
    await client.getUpload(ticket.source_file_id);
    await twoSeconds();
    expect(await within(sheets).findByRole('link', { name: /planos · 1/ })).toBeInTheDocument();
    expect(within(sheets).getAllByText('Procesando')).toHaveLength(1);
    expect(await openPlan()).toHaveAttribute('href', expect.stringContaining(`/projects/${project.id}/pages/`));

    await client.getUpload(ticket.source_file_id);
    await twoSeconds();
    await waitFor(() => expect(within(sheets).getAllByRole('link')).toHaveLength(2));
    expect(within(sheets).queryByText('Procesando')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Subida de planos' })).not.toBeInTheDocument();

    // Nothing pending: no more requests.
    const settled = listPages.mock.calls.length;
    await twoSeconds();
    await twoSeconds();
    await twoSeconds();
    expect(listPages).toHaveBeenCalledTimes(settled);
  });

  it('does not refresh the sheets on a timer when none is pending', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { client } = await openSeededProject();
    const listPages = vi.spyOn(client, 'listPages');
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(listPages).not.toHaveBeenCalled();
  });

  it('renames a sheet in place: Enter saves the trimmed name and the list shows it', async () => {
    const user = userEvent.setup();
    const { client, project } = await openSeededProject();
    const renamePage = vi.spyOn(client, 'renamePage');
    const [first] = await client.listPages(project.id);

    await chooseFromMenu(user, 'Más acciones de A-101 Planta general', 'Renombrar');
    const input = screen.getByRole('textbox', { name: 'Nombre de la hoja' });
    expect(input).toHaveFocus();
    expect(input).toHaveValue('A-101 Planta general');

    await user.clear(input);
    await user.type(input, '  A-101 Planta piso 1  {Enter}');

    const sheets = screen.getByRole('list', { name: 'Hojas' });
    expect(await within(sheets).findByRole('link', { name: /A-101 Planta piso 1/ })).toBeInTheDocument();
    expect(renamePage).toHaveBeenCalledWith(first.id, 'A-101 Planta piso 1');
    expect(screen.queryByRole('textbox', { name: 'Nombre de la hoja' })).not.toBeInTheDocument();
    expect(screen.queryByText('A-101 Planta general')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Más acciones de A-101 Planta piso 1' })).toHaveFocus());
    expect((await client.getPage(first.id)).name).toBe('A-101 Planta piso 1');
  });

  it('does not save an empty name, and Escape cancels the rename', async () => {
    const user = userEvent.setup();
    const { client } = await openSeededProject();
    const renamePage = vi.spyOn(client, 'renamePage');

    await chooseFromMenu(user, 'Más acciones de A-101 Planta general', 'Renombrar');
    const input = screen.getByRole('textbox', { name: 'Nombre de la hoja' });
    await user.clear(input);
    await user.type(input, '   {Enter}');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    expect(input).toBeInTheDocument();
    expect(renamePage).not.toHaveBeenCalled();

    await user.type(input, 'Otro nombre{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Nombre de la hoja' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /A-101 Planta general/ })).toBeInTheDocument();
    expect(renamePage).not.toHaveBeenCalled();
  });

  it('cancels the rename when the focus leaves the field, without saving', async () => {
    const user = userEvent.setup();
    const { client } = await openSeededProject();
    const renamePage = vi.spyOn(client, 'renamePage');

    await chooseFromMenu(user, 'Más acciones de A-101 Planta general', 'Renombrar');
    const input = screen.getByRole('textbox', { name: 'Nombre de la hoja' });
    await user.clear(input);
    await user.type(input, 'Otro nombre');
    await user.click(screen.getByRole('heading', { level: 1 }));

    expect(screen.queryByRole('textbox', { name: 'Nombre de la hoja' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /A-101 Planta general/ })).toBeInTheDocument();
    expect(renamePage).not.toHaveBeenCalled();
    // The focus went where the person clicked; it is not pulled back to the row.
    expect(screen.getByRole('button', { name: 'Más acciones de A-101 Planta general' })).not.toHaveFocus();
  });

  it('keeps the rename open when the focus moves to «Guardar», with the keyboard or the mouse', async () => {
    const user = userEvent.setup();
    const { client } = await openSeededProject();
    const renamePage = vi.spyOn(client, 'renamePage');
    const [first, second] = await client.listPages(MOCK_SEED.projectId);

    await chooseFromMenu(user, `Más acciones de ${first.name}`, 'Renombrar');
    let input = screen.getByRole('textbox', { name: 'Nombre de la hoja' });
    await user.clear(input);
    await user.type(input, 'Con teclado');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Guardar' })).toHaveFocus();
    expect(input).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('link', { name: /Con teclado/ })).toBeInTheDocument();
    expect(renamePage).toHaveBeenLastCalledWith(first.id, 'Con teclado');

    await chooseFromMenu(user, `Más acciones de ${second.name}`, 'Renombrar');
    input = screen.getByRole('textbox', { name: 'Nombre de la hoja' });
    await user.clear(input);
    await user.type(input, 'Con mouse');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('link', { name: /Con mouse/ })).toBeInTheDocument();
    expect(renamePage).toHaveBeenLastCalledWith(second.id, 'Con mouse');
  });

  it('keeps the rename open and explains when the server rejects it', async () => {
    const user = userEvent.setup();
    const { client } = await openSeededProject();
    vi.spyOn(client, 'renamePage').mockRejectedValueOnce(new ApiError(0, 'network_error', 'offline'));

    await chooseFromMenu(user, 'Más acciones de A-101 Planta general', 'Renombrar');
    const input = screen.getByRole('textbox', { name: 'Nombre de la hoja' });
    await user.clear(input);
    await user.type(input, 'Planta nueva{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor');
    expect(input).toHaveValue('Planta nueva');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('link', { name: /Planta nueva/ })).toBeInTheDocument();
  });
});

describe('back buttons', () => {
  it('are icon-only links with a name, and take you one level up', async () => {
    const user = userEvent.setup();
    const { router, project } = await openSeededProject();

    const toProjects = screen.getByRole('link', { name: 'Volver a proyectos' });
    expect(toProjects).toHaveAttribute('href', '/projects');
    expect(toProjects).toHaveTextContent('');
    // On the same line as the project's title, not on a row of its own.
    expect(toProjects.parentElement).toContainElement(screen.getByRole('heading', { level: 1, name: project.name }));

    await user.click(within(screen.getByRole('list', { name: 'Hojas' })).getAllByRole('link')[0]);
    const toSheets = await screen.findByRole('link', { name: 'Volver a las hojas' });
    expect(toSheets).toHaveTextContent('');
    // On the same line as the sheet, in its chip.
    expect(within(toSheets.parentElement!).getByRole('button', { name: 'A-101 Planta general · 1:100' })).toBeInTheDocument();

    await user.click(toSheets);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/projects/${project.id}`));
  });
});

describe('project detail: DXF and ZIP plans without rasterized sheets (INI-108)', () => {
  it('does not say «Este proyecto no tiene planos» when DXF plans are ready and opens them in the visor', async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const project = await client.createProject('Torre DXF');
    const dxfBody = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '10', '21', '5', '0', 'ENDSEC', '0', 'EOF'].join('\n');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(dxfBody, { status: 200 }));

    vi.spyOn(client.expediente, 'listArchives').mockResolvedValue([
      {
        id: 'arch-1',
        filename: 'planos-cad.zip',
        sha256: 'a'.repeat(64),
        byte_size: 1024,
        created_at: '2026-12-20T12:00:00Z',
        documents: [],
      },
    ]);
    vi.spyOn(client.cubicacion, 'getManifest').mockResolvedValue({
      project_id: project.id,
      sha256: 'b'.repeat(64),
      state: 'ready',
      generated_at: '2026-12-20T12:00:00Z',
      documents: [
        {
          document_id: 'doc-dxf-1',
          archive_id: 'arch-1',
          path: 'cad/ARQ-01.dxf',
          format: 'dxf',
          category: 'referencia',
          discipline: 'arquitectura',
          decision: 'confirmado',
          role: 'drawing',
          tool: 'leer_cad',
          size_bytes: 512,
          sha256: 'c'.repeat(64),
          version: 1,
          state: 'ready',
          supported: true,
          reason: null,
          source_file_id: null,
          pages: null,
        },
      ],
      counts: { queued: 0, preparing: 0, ready: 1, failed: 0, unsupported: 0, needs_review: 0, excluded: 0 },
      blockers: [],
      supported_formats: [],
    });

    renderApp(`/projects/${project.id}`, { client });

    expect(await screen.findByText(/1 plano DXF listo en Antecedentes/)).toBeInTheDocument();
    expect(screen.getByText(/se ven en el visor/)).toBeInTheDocument();
    expect(screen.queryByText(/Este proyecto no tiene planos/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver ARQ-01.dxf en el visor' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ver DXF: ARQ-01.dxf' });
    expect(await within(dialog).findByRole('img', { name: 'Dibujo DXF' })).toBeInTheDocument();
    fetchMock.mockRestore();
  });

  it('does not say «Este proyecto no tiene planos» while ZIP plans are preparing and refreshes sheets once ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createMockClient();
    const project = await client.createProject('Obra ZIP');
    let ready = false;

    vi.spyOn(client, 'listPages').mockImplementation(async () =>
      ready
        ? [
            {
              id: 'pg-zip-1',
              project_id: project.id,
              page_number: 1,
              name: 'ARQ-01 · 1',
              status: 'ready',
              width_px: 1000,
              height_px: 800,
              dpi: 100,
              scale: null,
              image_url: '/api/pages/pg-zip-1/image',
            },
          ]
        : [],
    );
    vi.spyOn(client.cubicacion, 'getManifest').mockImplementation(async () => ({
      project_id: project.id,
      sha256: ready ? '2'.repeat(64) : '1'.repeat(64),
      state: ready ? 'ready' : 'preparing',
      generated_at: '2026-12-20T12:00:00Z',
      documents: [
        {
          document_id: 'doc-pdf-1',
          archive_id: 'arch-1',
          path: 'planos/ARQ-01.pdf',
          format: 'pdf',
          category: 'arquitectura',
          discipline: 'arquitectura',
          decision: 'confirmado',
          role: 'drawing',
          tool: 'inspect_page',
          size_bytes: 1024,
          sha256: '3'.repeat(64),
          version: 1,
          state: ready ? 'ready' : 'preparing',
          supported: true,
          reason: null,
          source_file_id: 'sf-1',
          pages: ready ? { total: 1, ready: 1, failed: 0 } : { total: 1, ready: 0, failed: 0 },
        },
      ],
      counts: { queued: 0, preparing: ready ? 0 : 1, ready: ready ? 1 : 0, failed: 0, unsupported: 0, needs_review: 0, excluded: 0 },
      blockers: [],
      supported_formats: [],
    }));

    renderApp(`/projects/${project.id}`, { client });

    expect(await screen.findByText(/Los planos del paquete se están preparando/)).toBeInTheDocument();
    expect(screen.queryByText(/Este proyecto no tiene planos/)).not.toBeInTheDocument();

    ready = true;
    await act(() => vi.advanceTimersByTimeAsync(3500));

    const sheets = await screen.findByRole('list', { name: 'Hojas' });
    expect(within(sheets).getByRole('link', { name: /ARQ-01 · 1/ })).toBeInTheDocument();
  });
});
