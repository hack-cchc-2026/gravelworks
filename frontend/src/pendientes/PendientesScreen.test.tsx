import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { PAGES, fixtureClient } from '../itemizado/testData';
import { chooseFromMenu, openMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { setPendientesStore } from './store';
import { PROJECT_ID, pendientesClient } from './testData';

beforeEach(() => {
  localStorage.clear();
  setPendientesStore(null);
});
afterEach(() => vi.restoreAllMocks());

async function open(client = pendientesClient()) {
  const view = renderApp(paths.pendientes(PROJECT_ID), { client });
  await screen.findByRole('list', { name: 'Pendientes' });
  return { ...view, user: userEvent.setup() };
}

const itemOf = (title: string | RegExp) => {
  const found = screen.getAllByRole('listitem').find((item) => within(item).queryByRole('heading', { name: title }));
  if (!found) throw new Error(`no item ${String(title)}`);
  return found;
};
/** The question as the card shows it, in plain text. */
const shownQuestion = (item: HTMLElement) => within(item).getByRole('button', { name: 'Editar pregunta' }).previousElementSibling?.textContent ?? '';
/** Opens the dialog that edits the question of a card and returns its field. */
async function editQuestion(user: ReturnType<typeof userEvent.setup>, item: HTMLElement) {
  await user.click(within(item).getByRole('button', { name: 'Editar pregunta' }));
  return within(screen.getByRole('dialog', { name: 'Pregunta para el mandante' })).getByRole('textbox', { name: 'Pregunta para el mandante' }) as HTMLTextAreaElement;
}
const closeEdit = (user: ReturnType<typeof userEvent.setup>) => user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Listo' }));

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe('PendientesScreen', () => {
  it('keeps the project name as title and shows the tabs of its stage with Pendientes current', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Secciones del proyecto' });
    expect(within(tabs).getByRole('link', { name: 'Pendientes' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getAllByRole('link').map((link) => link.textContent)).toEqual(['Gestión', 'Entregables', 'Norma', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']);
  });

  it('shows each pending with its reason and its proposed question', async () => {
    await open();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('5 pendientes')).toBeInTheDocument();

    const sheet = itemOf('Hoja A-102');
    expect(within(sheet).getByText('Hoja sin escala')).toBeInTheDocument();
    expect(within(sheet).getByText('Falta fijar la escala')).toBeInTheDocument();
    expect(shownQuestion(sheet)).toBe('¿Pueden confirmar la escala de la lámina A-102, con el tamaño de papel en que se imprime, o indicar una cota de referencia?');

    const muro = itemOf('Muro perimetral');
    expect(within(muro).getByText('Falta el alto')).toBeInTheDocument();
    expect(within(muro).getByText('Superficie (una cara) en A-101')).toBeInTheDocument();
    expect(within(itemOf('Losa de cielo')).getByText('Falta el espesor')).toBeInTheDocument();
    expect(within(itemOf('Pilar')).getByText('Sin ninguna medición')).toBeInTheDocument();
    expect(within(itemOf('Hoja A-103')).getByText('Hoja con error')).toBeInTheDocument();
  });

  it('links each pending to where it is fixed', async () => {
    await open();
    const open102 = within(itemOf('Hoja A-102')).getByRole('link', { name: 'Abrir A-102' });
    expect(open102).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-102'));
    // The text is short; the sheet is named in the accessible name and the tooltip.
    expect(open102).toHaveTextContent('Abrir hoja');
    expect(open102).toHaveAttribute('title', 'Abrir A-102');
    expect(within(itemOf('Muro perimetral')).getByRole('link', { name: 'Abrir A-101 con la partida Muro perimetral' })).toHaveAttribute(
      'href',
      paths.pageEvidence(PROJECT_ID, 'pg-101', 'c-muro'),
    );
    expect(within(itemOf('Pilar')).getByRole('link', { name: 'Abrir A-101 con la partida Pilar' })).toHaveAttribute(
      'href',
      paths.pageEvidence(PROJECT_ID, 'pg-101', 'c-pilar'),
    );
    expect(within(itemOf('Hoja A-103')).getByRole('link', { name: 'Ver hojas' })).toHaveAttribute('href', paths.project(PROJECT_ID));
  });

  it('edits a question, saves it in the browser and brings back the proposed one', async () => {
    const { user } = await open();
    const sheet = itemOf('Hoja A-102');
    const field = await editQuestion(user, sheet);
    await user.clear(field);
    await user.type(field, 'Necesitamos la escala de A-102.');
    expect(field.value).toBe('Necesitamos la escala de A-102.');
    // It saves while typing: the card shows it behind the dialog.
    expect(shownQuestion(sheet)).toBe('Necesitamos la escala de A-102.');
    expect(JSON.parse(localStorage.getItem(`gw:pendientes:${PROJECT_ID}`) ?? '{}').edits).toEqual({ 'escala:pg-102': 'Necesitamos la escala de A-102.' });
    await closeEdit(user);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Editar pregunta' })).toHaveFocus();

    // Dropping a saved edit asks first; cancelling keeps it.
    await chooseFromMenu(user, 'Más acciones de Hoja A-102', 'Restaurar pregunta', sheet);
    const ask = screen.getByRole('alertdialog', { name: 'Restaurar pregunta' });
    expect(ask).toHaveTextContent('¿Volver a la pregunta original? Se pierde lo que editaste.');
    await user.click(within(ask).getByRole('button', { name: 'Cancelar' }));
    expect(shownQuestion(sheet)).toBe('Necesitamos la escala de A-102.');
    expect(within(sheet).getByRole('button', { name: 'Más acciones de Hoja A-102' })).toHaveFocus();

    await chooseFromMenu(user, 'Más acciones de Hoja A-102', 'Restaurar pregunta', sheet);
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar pregunta' }));
    expect(shownQuestion(sheet)).toContain('¿Pueden confirmar la escala de la lámina A-102');
    expect(JSON.parse(localStorage.getItem(`gw:pendientes:${PROJECT_ID}`) ?? '{}').edits).toEqual({});
  });

  it('keeps the edit when the screen is opened again', async () => {
    const first = await open();
    await first.user.type(await editQuestion(first.user, itemOf('Hoja A-103')), ' Gracias.');
    await closeEdit(first.user);
    first.unmount();
    setPendientesStore(null);

    await open();
    expect(shownQuestion(itemOf('Hoja A-103'))).toMatch(/Gracias\.$/);
  });

  it('marks a pending as resolved: it leaves the list and shows under Resueltos', async () => {
    const { user } = await open();
    await user.click(within(itemOf('Hoja A-103')).getByRole('button', { name: 'Resolver' }));

    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByText('4 pendientes')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:pendientes:${PROJECT_ID}`) ?? '{}').resolved).toEqual(['error:pg-103']);

    await user.click(screen.getByRole('button', { name: 'Resueltos 1' }));
    const resolved = within(screen.getByRole('list', { name: 'Pendientes resueltos' }));
    expect(resolved.getByText('Resuelto')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resueltos 1' })).toHaveAttribute('aria-expanded', 'true');

    await user.click(resolved.getByRole('button', { name: 'Reabrir' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /resueltos/ })).not.toBeInTheDocument();
  });

  it('drops a pending by itself when it is fixed in the editor', async () => {
    let scaled = false;
    const client = pendientesClient({
      listPages: async () =>
        structuredClone([PAGES[0], { ...PAGES[1], scale: scaled ? { value: 0.12, custom_value: null, source: 'preset' as const } : null }]),
    });
    const { queryClient } = await open(client);
    expect(screen.getByRole('heading', { name: 'Hoja A-102' })).toBeInTheDocument();

    scaled = true;
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Hoja A-102' })).not.toBeInTheDocument());
  });

  it('adds an own query, writes it to the browser and lists it', async () => {
    const { user } = await open();
    const add = screen.getByRole('button', { name: 'Agregar consulta' });
    expect(add).toBeDisabled();

    await user.type(screen.getByRole('textbox', { name: 'Agregar una consulta propia' }), '¿Hay planos de estructura?');
    await user.click(add);

    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    const own = screen.getAllByRole('listitem').at(-1) as HTMLElement;
    expect(within(own).getByText('Consulta propia', { selector: '.gw-badge' })).toBeInTheDocument();
    expect(shownQuestion(own)).toBe('¿Hay planos de estructura?');
    expect(screen.getByRole('textbox', { name: 'Agregar una consulta propia' })).toHaveValue('');
    expect(JSON.parse(localStorage.getItem(`gw:pendientes:${PROJECT_ID}`) ?? '{}').custom).toHaveLength(1);
  });

  describe('deleting an own query', () => {
    async function withOwn() {
      const view = await open();
      await view.user.type(screen.getByRole('textbox', { name: 'Agregar una consulta propia' }), '¿Hay cortes?');
      await view.user.click(screen.getByRole('button', { name: 'Agregar consulta' }));
      const own = screen.getAllByRole('listitem').at(-1) as HTMLElement;
      const menu = await openMenu(view.user, 'Más acciones de la consulta propia', own);
      expect(within(menu).getByRole('menuitem', { name: 'Borrar' })).toHaveClass('gw-menu__item--danger');
      await view.user.click(within(menu).getByRole('menuitem', { name: 'Borrar' }));
      return { ...view, own };
    }

    it('asks first, in a dialog, with Cancelar and a danger button', async () => {
      await withOwn();
      const question = screen.getByRole('alertdialog', { name: 'Borrar consulta' });
      expect(question).toHaveTextContent('¿Borrar esta consulta? No se puede deshacer.');
      expect(within(question).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
      expect(within(question).getByRole('button', { name: 'Borrar consulta' })).toHaveClass('gw-btn--danger-solid');
      expect(screen.getAllByRole('listitem')).toHaveLength(6);
    });

    it('keeps the query on Cancelar and returns the focus to its ⋮', async () => {
      const { own, user } = await withOwn();
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(within(own).getByRole('button', { name: 'Más acciones de la consulta propia' })).toHaveFocus();
      expect(screen.getAllByRole('listitem')).toHaveLength(6);
    });

    it('keeps the query on Escape', async () => {
      const { user } = await withOwn();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(screen.getAllByRole('listitem')).toHaveLength(6);
    });

    it('deletes it on confirming', async () => {
      const { user } = await withOwn();
      await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Borrar consulta' }));
      expect(screen.getAllByRole('listitem')).toHaveLength(5);
      expect(JSON.parse(localStorage.getItem(`gw:pendientes:${PROJECT_ID}`) ?? '{}').custom).toEqual([]);
    });
  });

  it('copies the numbered questions, with what was edited', async () => {
    const { user } = await open();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(within(itemOf('Hoja A-103')).getByRole('button', { name: 'Resolver' }));
    const field = await editQuestion(user, itemOf('Hoja A-102'));
    await user.clear(field);
    await user.type(field, 'Confirmen la escala de A-102.');
    await closeEdit(user);

    await user.click(screen.getByRole('button', { name: 'Copiar' }));

    const text = writeText.mock.calls[0][0];
    expect(text.split('\n\n')).toHaveLength(4);
    expect(text.startsWith('1. Confirmen la escala de A-102.\n\n2. Para medir «Muro perimetral» en la lámina A-101 falta el alto.')).toBe(true);
    expect(text).not.toContain('A-103');
    expect(await screen.findByText('4 consultas copiadas.')).toBeInTheDocument();
  });

  it('says in one line that it could not copy', async () => {
    const { user } = await open();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(await screen.findByText('No se pudo copiar. Descarga el CSV.')).toBeInTheDocument();
  });

  it('downloads the CSV with BOM and ;, named after the project, without the resolved ones', async () => {
    const { user } = await open();
    await user.click(within(itemOf('Hoja A-103')).getByRole('button', { name: 'Resolver' }));

    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((made: Blob) => {
      blob = made;
      return 'blob:consultas';
    });
    URL.revokeObjectURL = vi.fn();
    let fileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download;
    });

    await chooseFromMenu(user, 'Más acciones', 'Descargar CSV', screen.getByTestId('project-actions'));
    expect(fileName).toBe('sede-vecinal-pudahuel-consultas.csv');
    expect(blob?.type).toContain('text/csv');
    const bytes = new Uint8Array(await readBlob(blob as Blob));
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('N°;Tipo;Hoja;Partida;Motivo;Pregunta');
    expect(text).toContain('1;Hoja sin escala;A-102;;Falta fijar la escala;');
    expect(text).toContain('Cantidad sin medir;A-101;Muro perimetral;Falta el alto;');
    expect(text).not.toContain('A-103');
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:consultas'));
  });

  it('says clearly that there is nothing pending, and disables copy and download', async () => {
    const client = fixtureClient({
      listPages: async () => [],
      listConditions: async () => [],
      listQuantities: async () => [],
    });
    renderApp(paths.pendientes(PROJECT_ID), { client });
    expect(await screen.findByText('Todavía no hay nada que revisar.')).toBeInTheDocument();
    expect(screen.queryByText('No hay pendientes.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar' })).not.toBeInTheDocument();
    const menu = await openMenu(userEvent.setup(), 'Más acciones', screen.getByTestId('project-actions'));
    expect(within(menu).getByRole('menuitem', { name: 'Descargar CSV' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('says there are no pendings when every sheet has a scale and everything is measured', async () => {
    const scaled = PAGES.map((page) => ({ ...page, scale: { value: 0.12, custom_value: null, source: 'preset' as const } }));
    const client = fixtureClient({
      listPages: async () => structuredClone(scaled),
      listQuantities: async () => [],
      listConditions: async () => [],
    });
    renderApp(paths.pendientes(PROJECT_ID), { client });
    expect(await screen.findByText(/^No hay pendientes:/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Agregar una consulta propia' })).toBeInTheDocument();
  });

  it('does not say there are no pendings while it loads or after an error', async () => {
    const client = pendientesClient({ listQuantities: () => Promise.reject(new Error('sin conexión')) });
    renderApp(paths.pendientes(PROJECT_ID), { client });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No hay pendientes.')).not.toBeInTheDocument();
    expect(screen.queryByText(/^No hay pendientes:/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar' })).not.toBeInTheDocument();
  });
});

