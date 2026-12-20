import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { networkError } from '../api/errors';
import { paths } from '../app/paths';
import { COMPACT_BAR_QUERY } from '../app/useMediaQuery';
import { setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { openMenu } from '../test/menus';
import { renderApp } from '../test/utils';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

const tabs = () => screen.getByRole('navigation', { name: 'Secciones del proyecto' });
const actions = () => screen.getByTestId('project-actions');
const note = () => screen.getByTestId('project-note');
const title = () => screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
const goToStage = (name: string) => act(() => userEvent.setup().click(screen.getByRole('button', { name })));

describe('ProjectLayout', () => {
  it('keeps the same head and tabs while the tab changes', async () => {
    const { router } = renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    const h1 = await title();
    const nav = tabs();
    const back = screen.getByRole('link', { name: 'Volver a proyectos' });

    await goToStage('Presupuestar');
    await screen.findByRole('table', {}, { timeout: 5000 });
    await goToStage('Licitar');
    // Licitar opens on Gestión, its first tab; Pendientes is one tab away.
    await screen.findByRole('heading', { level: 2, name: 'Fechas clave' }, { timeout: 5000 });
    await act(() => userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Pendientes' })));
    await screen.findByRole('list', { name: 'Pendientes' });
    await goToStage('Medir');
    await screen.findByRole('list', { name: 'Hojas' });

    expect(router.state.location.pathname).toBe(paths.project(PROJECT_ID));
    // The very same DOM nodes: nothing was mounted again.
    expect(screen.getByRole('heading', { level: 1 })).toBe(h1);
    expect(tabs()).toBe(nav);
    expect(screen.getByRole('link', { name: 'Volver a proyectos' })).toBe(back);
  });

  it('shows each tab in the actions slot of the head and removes it when the tab is left', async () => {
    renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    await title();
    // One visible action per head; the rest is in its ⋮ («Más acciones»).
    expect(await within(actions()).findByRole('button', { name: 'Subir archivos' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Más acciones' })).toHaveAttribute('aria-haspopup', 'menu');
    expect(within(actions()).queryByRole('button', { name: 'Exportar' })).not.toBeInTheDocument();

    await goToStage('Presupuestar');
    await screen.findByRole('table', {}, { timeout: 5000 });
    expect(within(actions()).getByRole('group', { name: 'Moneda' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Descargar' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Más acciones' })).toBeInTheDocument();
    expect(within(actions()).queryByRole('button', { name: 'Subir archivos' })).not.toBeInTheDocument();

    await goToStage('Licitar');
    // Licitar opens on Gestión, its first tab; Pendientes is one tab away.
    await screen.findByRole('heading', { level: 2, name: 'Fechas clave' }, { timeout: 5000 });
    await act(() => userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Pendientes' })));
    await screen.findByRole('list', { name: 'Pendientes' });
    expect(within(actions()).getByRole('button', { name: 'Copiar' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Más acciones' })).toBeInTheDocument();
    expect(within(actions()).queryByRole('group', { name: 'Moneda' })).not.toBeInTheDocument();
  });

  it('shows the note of the tab at the right of the tabs', async () => {
    renderApp(paths.pendientes(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('list', { name: 'Pendientes' }, { timeout: 5000 });
    expect(note()).toHaveTextContent(/pendiente/);

    await goToStage('Presupuestar');
    await screen.findByRole('table', {}, { timeout: 5000 });
    // The itemizado has no note: the note of the previous tab goes away with it.
    expect(note()).toBeEmptyDOMElement();
  });

  it('does not wrap the editor of a sheet: it is full screen, without head, tabs or slots', async () => {
    renderApp(paths.page(PROJECT_ID, 'pg-101'), { client: fixtureClient() });
    expect(await screen.findByRole('button', { name: 'Preguntar' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByTestId('project-actions')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Secciones del proyecto' })).not.toBeInTheDocument();
  });

  it('shows the error with a retry and keeps the head when the project does not load', async () => {
    renderApp(paths.itemizado(PROJECT_ID), {
      client: fixtureClient({
        getProject: async () => {
          throw networkError();
        },
      }),
    });
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent('No se pudo conectar con el servidor.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(tabs()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a proyectos' })).toBeInTheDocument();
  });
});

/** A viewport as wide as `compact` says: only the compact bar's query answers to it (jsdom has no matchMedia). */
function stubViewport(compact: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: compact && query === COMPACT_BAR_QUERY,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

describe('ProjectLayout on a phone-wide viewport', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let scrolls: { strip: Element; left: number }[] = [];

  beforeEach(() => {
    scrolls = [];
    // jsdom does not scroll; the layout moves the strip only on a phone.
    vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(function (this: Element, left: number) {
      scrolls.push({ strip: this, left });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  /**
   * jsdom has no layout: the line of tabs is 300 px wide over 900 px of content, and its current tab sits from 500 to
   * 580 of it.
   */
  function layTabs() {
    const isStrip = (element: Element) => element.classList.contains('gw-project-tabs');
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return isStrip(this) ? 300 : 0;
    });
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return isStrip(this) ? 900 : 0;
    });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const current = this.getAttribute('aria-current') === 'page';
      return DOMRect.fromRect({ x: current ? 500 : 0, y: 0, width: current ? 80 : 0, height: 32 });
    });
  }

  it('puts every action of Hojas in one ⋮, and «Subir archivos» there opens the upload', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    await title();
    await screen.findByRole('list', { name: 'Hojas' }, { timeout: 5000 });

    // The head keeps only the ⋮: no visible button that pushes the name out.
    expect(within(actions()).getAllByRole('button')).toHaveLength(1);
    expect(within(actions()).queryByRole('button', { name: 'Subir archivos' })).not.toBeInTheDocument();

    const menu = await openMenu(user, 'Más acciones', actions());
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Subir archivos',
      'Abrir plano',
      'Ver archivo local',
      'Exportar a Excel',
      'Exportar a CSV',
    ]);
    expect(within(menu).getByRole('menuitem', { name: 'Exportar a Excel' })).toHaveAttribute('download');
    await user.click(within(menu).getByRole('menuitem', { name: 'Subir archivos' }));
    expect(await screen.findByRole('dialog', { name: 'Subir archivos' })).toBeInTheDocument();
  });

  it('keeps Resumen and the stages beside the tabs, and scrolls only the line of tabs to show the current one', async () => {
    stubViewport(true);
    layTabs();
    renderApp(paths.pendientes(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('list', { name: 'Pendientes' }, { timeout: 5000 });

    const strip = screen.getByTestId('project-nav');
    expect(within(strip).getByRole('link', { name: 'Resumen' })).toBeInTheDocument();
    expect(within(strip).getByRole('group', { name: 'Etapas del proyecto' })).toBeInTheDocument();
    const current = within(tabs()).getByRole('link', { name: 'Pendientes' });
    expect(strip).toContainElement(tabs());
    expect(current).toHaveAttribute('aria-current', 'page');
    // The tab ends at 580: a line of 300 that shows it starts at 280. The stages have their own line and never move.
    expect(scrolls).toContainEqual({ strip: tabs(), left: 280 });
    expect(scrolls.every((scroll) => scroll.strip === tabs())).toBe(true);

    // Copiar and the CSV are in the ⋮ of the head.
    const menu = await openMenu(userEvent.setup(), 'Más acciones', actions());
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Copiar', 'Descargar CSV']);
  });

  it('downloads the itemizado from the ⋮ and keeps $/UF in sight above the table', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table', {}, { timeout: 5000 });

    expect(within(actions()).queryByRole('button', { name: 'Descargar' })).not.toBeInTheDocument();
    expect(within(actions()).queryByRole('group', { name: 'Moneda' })).not.toBeInTheDocument();
    const currency = screen.getByRole('group', { name: 'Moneda' });
    await user.click(within(currency).getByRole('button', { name: 'UF' }));
    expect(within(currency).getByRole('button', { name: 'UF' })).toHaveAttribute('aria-pressed', 'true');

    URL.createObjectURL = vi.fn(() => 'blob:itemizado');
    URL.revokeObjectURL = vi.fn();
    let fileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download;
    });
    const menu = await openMenu(user, 'Más acciones', actions());
    expect(within(menu).getByRole('menuitem', { name: 'Itemizado de la licitación' })).toHaveAttribute(
      'href',
      paths.licitacion(PROJECT_ID),
    );
    await user.click(within(menu).getByRole('menuitem', { name: 'Descargar' }));
    expect(fileName).toBe('sede-vecinal-pudahuel-itemizado.csv');
  });

  it('shows Resumen pressed and no tabs on the summary', async () => {
    stubViewport(true);
    renderApp(paths.resumen(PROJECT_ID), { client: fixtureClient() });
    await title();
    const strip = screen.getByTestId('project-nav');
    expect(within(strip).getByRole('link', { name: 'Resumen' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('navigation', { name: 'Secciones del proyecto' })).not.toBeInTheDocument();
    expect(scrolls).toEqual([]);
  });

  it('puts both actions of Entregables in the ⋮, and «Agregar entregable» there opens the form', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderApp(paths.entregables(PROJECT_ID), { client: fixtureClient() });
    await title();

    expect(within(actions()).getAllByRole('button')).toHaveLength(1);
    const menu = await openMenu(user, 'Más acciones', actions());
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Agregar entregable',
      'Cargar desde las bases',
    ]);
    await user.click(within(menu).getByRole('menuitem', { name: 'Agregar entregable' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('puts the Flujo de caja actions in the ⋮, without the CSV until there is a flow', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderApp(paths.flujo(PROJECT_ID), { client: fixtureClient() });
    await title();

    expect(within(actions()).getAllByRole('button')).toHaveLength(1);
    const menu = await openMenu(user, 'Más acciones', actions());
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Ver Presupuesto', 'Restablecer parámetros']);
  });

  it('leaves the head of a wide screen as it was: visible buttons and no scrolling', async () => {
    stubViewport(false);
    renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table', {}, { timeout: 5000 });
    expect(within(actions()).getByRole('group', { name: 'Moneda' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Descargar' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Más acciones' })).toBeInTheDocument();
    // One $/UF only: the one of the head.
    expect(screen.getAllByRole('group', { name: 'Moneda' })).toHaveLength(1);
    expect(scrolls).toEqual([]);
  });
});
