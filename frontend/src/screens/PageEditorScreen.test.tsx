import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { SEEDED_REVISION_ID } from '../api/cubicacionMock';
import { MOCK_SEED, createMockClient } from '../api/mock';
import { paths } from '../app/paths';
import { resetAssistantStore } from '../assistant/store';
import { resetConditionsStore } from '../conditions/store';
import { renderApp } from '../test/utils';
import componentsCss from '../styles/components.css?raw';
import { EDITOR_LAYOUT_KEY, resetEditorLayoutStore, useEditorLayoutStore } from './editorLayout';

async function openEditor() {
  const client = createMockClient({ seed: true });
  const [project] = await client.listProjects();
  const [page] = await client.listPages(project.id);
  const view = renderApp(paths.page(project.id, page.id), { client });
  await screen.findByRole('button', { name: (name) => name.startsWith(page.name) });
  return { ...view, client, project, page, user: userEvent.setup() };
}

const side = () => screen.queryByRole('complementary', { name: 'Partidas' });
const frame = () => document.querySelector('.gw-editor');

beforeEach(() => {
  resetEditorLayoutStore();
  resetAssistantStore();
  resetConditionsStore();
});

describe('conditions panel of the editor', () => {
  it('hides and shows the panel with its button, and the canvas takes the width', async () => {
    const { user } = await openEditor();
    const hide = screen.getByRole('button', { name: 'Ocultar partidas' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(side()).toBeInTheDocument();

    await user.click(hide);
    expect(side()).not.toBeInTheDocument();
    expect(frame()).toHaveClass('gw-editor--side-hidden');
    const show = screen.getByRole('button', { name: 'Mostrar partidas' });
    expect(show).toHaveAttribute('aria-expanded', 'false');
    // The same button: the focus stays on it.
    expect(show).toBe(hide);

    await user.click(show);
    expect(side()).toBeInTheDocument();
    expect(frame()).not.toHaveClass('gw-editor--side-hidden');
  });

  it('is a tab on the left edge of the canvas, not a button of the title', async () => {
    await openEditor();
    const tab = screen.getByRole('button', { name: 'Ocultar partidas' });
    expect(tab).toHaveClass('gw-editor__edge-tab');
    expect(tab.parentElement).toHaveClass('gw-editor__canvas');
    expect(tab).toHaveAttribute('title', 'Ocultar partidas ([)');
    expect(tab).toHaveAttribute('aria-controls', side()?.id);
    // The sheet chip keeps only the back button and the sheet.
    const title = document.querySelector('.gw-editor__bar');
    expect(title?.querySelectorAll('a')).toHaveLength(1);
    expect(title?.querySelector('a')).toHaveAccessibleName('Volver a las hojas');
    expect(title?.querySelectorAll('button')).toHaveLength(1);
    expect(title?.querySelector('button')).toHaveClass('gw-sheet-chip__button');
  });

  it('remembers the choice for the session', async () => {
    const { user, unmount, project, page, client } = await openEditor();
    await user.click(screen.getByRole('button', { name: 'Ocultar partidas' }));
    const saved = sessionStorage.getItem(EDITOR_LAYOUT_KEY) ?? '';
    expect(JSON.parse(saved)).toMatchObject({ state: { sideHidden: true } });
    unmount();

    // A new load starts from the default and reads the choice back from sessionStorage.
    useEditorLayoutStore.setState({ sideHidden: false });
    sessionStorage.setItem(EDITOR_LAYOUT_KEY, saved);
    await useEditorLayoutStore.persist.rehydrate();
    expect(useEditorLayoutStore.getState().sideHidden).toBe(true);
    renderApp(paths.page(project.id, page.id), { client });
    await screen.findByRole('button', { name: 'Mostrar partidas' });
    expect(side()).not.toBeInTheDocument();
  });

  it('toggles with [ except while typing in a field', async () => {
    await openEditor();
    fireEvent.keyDown(window, { key: '[' });
    expect(side()).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: '[', ctrlKey: true, altKey: true });
    expect(side()).toBeInTheDocument();

    // Cmd+[ is the browser's Back on macOS: it is left alone.
    fireEvent.keyDown(window, { key: '[', metaKey: true });
    expect(side()).toBeInTheDocument();

    const field = document.createElement('input');
    document.body.append(field);
    fireEvent.keyDown(field, { key: '[' });
    expect(side()).toBeInTheDocument();
    field.remove();
  });
});

describe('assistant in the editor', () => {
  it('«Preguntar» in the header opens the assistant column and × closes it', async () => {
    const { user } = await openEditor();
    const ask = screen.getByRole('button', { name: 'Preguntar' });
    expect(ask).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Agente' })).not.toBeInTheDocument();

    await user.click(ask);
    expect(screen.getByRole('region', { name: 'Agente' })).toBeInTheDocument();
    expect(frame()).toHaveClass('gw-editor--assistant-open');

    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('region', { name: 'Agente' })).not.toBeInTheDocument();
    expect(frame()).not.toHaveClass('gw-editor--assistant-open');
    expect(ask).toHaveFocus();
  });

  it('shows «Preguntar» in the views of the project too, where the agent of the view answers', async () => {
    const client = createMockClient({ seed: true });
    const [project] = await client.listProjects();
    renderApp(paths.project(project.id), { client });
    await screen.findByRole('heading', { name: project.name });
    expect(await screen.findByRole('button', { name: 'Preguntar' })).toBeInTheDocument();
  });

  it('suggests the scale on a sheet without scale', async () => {
    const client = createMockClient({ seed: true });
    const project = await client.getProject(MOCK_SEED.projectId);
    const pages = await client.listPages(project.id);
    const unscaled = pages.find((page) => page.scale === null);
    if (!unscaled) throw new Error('The seed has no sheet without scale');
    renderApp(paths.page(project.id, unscaled.id), { client });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Preguntar' }));
    expect(await screen.findByRole('button', { name: '¿Cómo fijo la escala de esta hoja?' })).toBeInTheDocument();
  });
});

describe('narrow canvas', () => {
  it('keeps the text of the scale chip when the tools drop their labels', () => {
    // jsdom does not apply container queries, so the rule is read as text.
    const narrow = componentsCss.slice(componentsCss.indexOf('@container (max-width: 880px)'));
    expect(narrow).toMatch(/\.gw-toolbar__label \{\s*display: none;/);
    expect(narrow).toMatch(/\.gw-scale__chip \.gw-toolbar__label \{\s*display: inline;/);
  });
});

describe('bridge to the 3D view', () => {
  it('offers «Ver en 3D», which opens the 3D view on this sheet', async () => {
    const { project, page } = await openEditor();
    const link = screen.getByRole('link', { name: 'Ver en 3D' });
    expect(link).toHaveAttribute('href', paths.vista3d(project.id, page.id));
    expect(link.parentElement).toHaveClass('gw-float--top-right');
  });
});

describe('read-only revision', () => {
  const LONG = { timeout: 8000 };
  const PROJECT = MOCK_SEED.projectId;
  const PAGE = MOCK_SEED.pageIds[0];

  /** A manual revision closed with the copies of the partidas (and their shapes) of the takeoff. */
  async function closedRevision() {
    const client = createMockClient({ seed: true });
    const draft = await client.cubicacion.editRevision(PROJECT, SEEDED_REVISION_ID, 'edit-read');
    const scope = { cubicacionRevisionId: draft.id };
    const copy = (await client.listConditions(PROJECT, scope)).find((condition) => condition.name === 'Luminarias');
    if (!copy) throw new Error('no copy of Luminarias');
    await client.shapesBatch(PAGE, { upserts: [{ id: crypto.randomUUID(), page_id: PAGE, condition_id: copy.id, type: 'countItem', points: [{ x: 0.5, y: 0.5 }], meta: {}, z_index: 0 }], deletes: [] }, scope);
    const closed = await client.cubicacion.closeRevision(PROJECT, draft.id);
    if (closed.status !== 'completed') throw new Error('not closed');
    return { client, revisionId: draft.id, copy };
  }

  it('shows the partidas of a closed revision with the one of the evidence active, and nothing to edit', async () => {
    const { client, revisionId, copy } = await closedRevision();
    renderApp(paths.pageMedicion(PROJECT, PAGE, revisionId, copy.id), { client });

    const bar = await screen.findByRole('region', { name: 'Cubicación en solo lectura' }, LONG);
    expect(await within(bar).findByText(/Viendo la/, {}, LONG)).toHaveTextContent('Viendo la revisión 2 · solo lectura');
    expect(within(bar).queryByRole('button', { name: 'Cerrar revisión' })).not.toBeInTheDocument();
    // Read-only, the way back is the arrow of the sheet's pill, not a button on the strip.
    expect(within(bar).queryByRole('link', { name: 'Volver a la cubicación' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a la cubicación' })).toHaveAttribute('href', paths.cubicacionRevision(PROJECT, revisionId));
    expect(await within(bar).findByRole('combobox', { name: 'Hoja de la revisión' }, LONG)).toHaveValue(PAGE);

    const list = await screen.findByRole('list', { name: 'Partidas del proyecto' }, LONG);
    const row = within(list).getByRole('button', { name: /Luminarias/ });
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Nueva partida' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Más acciones de/ })).not.toBeInTheDocument();
    // Double click edits only a draft.
    fireEvent.doubleClick(row);
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nombre')).not.toBeInTheDocument();

    const toolbar = screen.getByRole('toolbar', { name: 'Herramientas del plano' });
    expect(within(toolbar).queryByRole('button', { name: /^Medir/ })).not.toBeInTheDocument();
    expect(within(toolbar).queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
    expect(within(toolbar).queryByRole('button', { name: /escala/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Escala:/ })).not.toBeInTheDocument();
    // What acts on the manual takeoff is not offered either.
    expect(screen.queryByRole('link', { name: 'Ver en 3D' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preguntar' })).not.toBeInTheDocument();
  });

  it('reads the closed revision without writing it', async () => {
    const { client, revisionId, copy } = await closedRevision();
    const before = await client.getTakeoff(PAGE, { cubicacionRevisionId: revisionId });
    const user = userEvent.setup();
    renderApp(paths.pageMedicion(PROJECT, PAGE, revisionId, copy.id), { client });
    const list = await screen.findByRole('list', { name: 'Partidas del proyecto' }, LONG);
    await user.click(within(list).getByRole('button', { name: /Luminarias/ }));
    await user.keyboard('{Delete}');
    expect((await client.getTakeoff(PAGE, { cubicacionRevisionId: revisionId })).shapes).toEqual(before.shapes);
  });

  it('says so when the revision measured nothing on the plans, and links the partida of the manual takeoff', async () => {
    const client = createMockClient({ seed: true });
    const [manual] = await client.listConditions(PROJECT);
    // The simulation seeds the revisions of a project the first time the cubicación is asked (as the link comes from it).
    await client.cubicacion.getRevision(PROJECT, SEEDED_REVISION_ID);
    renderApp(paths.pageMedicion(PROJECT, PAGE, SEEDED_REVISION_ID, manual.id), { client });
    expect(await screen.findByText('Esta revisión no tiene mediciones en los planos.', {}, LONG)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver en el takeoff manual' })).toHaveAttribute('href', paths.pageEvidence(PROJECT, PAGE, manual.id));
    expect(screen.getByRole('region', { name: 'Cubicación en solo lectura' })).toHaveTextContent('Viendo la revisión 1 · solo lectura');
    expect(screen.queryByRole('button', { name: 'Nueva partida' })).not.toBeInTheDocument();
  });

  it('keeps the tools on a draft revision', async () => {
    const client = createMockClient({ seed: true });
    const draft = await client.cubicacion.editRevision(PROJECT, SEEDED_REVISION_ID, 'edit-draft');
    renderApp(paths.pageEdicion(PROJECT, PAGE, draft.id), { client });
    const bar = await screen.findByRole('region', { name: 'Edición de la cubicación' }, LONG);
    expect(bar).toHaveTextContent('Borrador');
    expect(within(bar).getByRole('button', { name: 'Cerrar revisión' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Nueva partida' }, LONG)).toBeInTheDocument();
    const toolbar = screen.getByRole('toolbar', { name: 'Herramientas del plano' });
    expect(within(toolbar).getByRole('button', { name: 'Deshacer' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Cubicación en solo lectura' })).not.toBeInTheDocument();
  });
});
