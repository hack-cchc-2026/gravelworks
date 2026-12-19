import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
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
    expect(screen.queryByRole('region', { name: 'Cubicador' })).not.toBeInTheDocument();

    await user.click(ask);
    expect(screen.getByRole('region', { name: 'Cubicador' })).toBeInTheDocument();
    expect(frame()).toHaveClass('gw-editor--assistant-open');

    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('region', { name: 'Cubicador' })).not.toBeInTheDocument();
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