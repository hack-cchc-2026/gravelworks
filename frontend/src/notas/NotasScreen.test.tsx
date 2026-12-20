import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import type { Nota } from './model';
import { NOTAS_TEMPLATE } from './template';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

const nota = (patch: Partial<Nota> & Pick<Nota, 'id'>): Nota => ({ section: 'generales', title: patch.id, text: 'Texto.', link: null, fromTemplate: false, ...patch });
const saveNotas = (items: Nota[]) => localStorage.setItem(`gw:notas:${PROJECT_ID}`, JSON.stringify({ items }));
const savedNotas = () => JSON.parse(localStorage.getItem(`gw:notas:${PROJECT_ID}`)!).items as Nota[];
const saveAclaraciones = (...references: string[]) =>
  localStorage.setItem(
    `gw:aclaraciones:${PROJECT_ID}`,
    JSON.stringify({
      items: references.map((reference) => ({ id: `acl:${reference}`, reference, date: '2026-12-10', text: 'Respuesta', origin: 'otro', queryId: null, queryLabel: null, stillOpen: false, links: [], createdAt: '' })),
    }),
  );

async function open() {
  const view = renderApp(paths.notas(PROJECT_ID), { client: fixtureClient() });
  // The partidas arrive with the itemizado.
  await screen.findByRole('region', { name: 'Notas generales' });
  return { ...view, user: userEvent.setup() };
}

describe('NotasScreen', () => {
  it('is a tab of Presupuestar, after Gastos generales', async () => {
    await open();
    const tabs = screen.getAllByRole('link').map((link) => link.textContent);
    expect(tabs.indexOf('Notas')).toBeGreaterThan(tabs.indexOf('Gastos generales'));
  });

  it('starts empty, with the two sections and the template one click away', async () => {
    await open();
    expect(screen.getByText('Todavía no hay notas.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Notas técnicas' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Avance de las notas' })).not.toBeInTheDocument();
  });

  it('loads the template: general and technical notes to edit, none of them complete yet', async () => {
    const { user } = await open();
    await user.click(screen.getAllByRole('button', { name: 'Cargar plantilla' })[0]!);
    const generales = within(screen.getByRole('region', { name: 'Notas generales' }));
    const tecnicas = within(screen.getByRole('region', { name: 'Notas técnicas' }));
    expect(generales.getAllByRole('textbox', { name: /^Título de/ })).toHaveLength(6);
    expect(tecnicas.getAllByRole('textbox', { name: /^Título de/ })).toHaveLength(4);
    expect(generales.getByRole('textbox', { name: 'Título de Validez de la oferta' })).toHaveValue('Validez de la oferta');
    expect(savedNotas()).toHaveLength(NOTAS_TEMPLATE.length);
    const progress = within(screen.getByRole('region', { name: 'Avance de las notas' }));
    expect(progress.getByText('0 de 10')).toBeInTheDocument();
    expect(screen.getAllByText('Campos por llenar')).toHaveLength(10);
  });

  it('moves the avance as a note is completed', async () => {
    const { user } = await open();
    await user.click(screen.getAllByRole('button', { name: 'Cargar plantilla' })[0]!);
    const text = screen.getByRole('textbox', { name: 'Texto de Validez de la oferta' });
    await user.clear(text);
    await user.type(text, 'Validez de 45 días.');
    const progress = within(screen.getByRole('region', { name: 'Avance de las notas' }));
    expect(progress.getByText('1 de 10')).toBeInTheDocument();
    expect(screen.getAllByText('Campos por llenar')).toHaveLength(9);
    expect(screen.getAllByText('Completa')).toHaveLength(1);
    expect(savedNotas()[0]!.text).toBe('Validez de 45 días.');
  });

  it('does not count the notes the person wrote in the avance, and says so', async () => {
    saveNotas([nota({ id: 'propia' })]);
    await open();
    const progress = within(screen.getByRole('region', { name: 'Avance de las notas' }));
    expect(progress.getByText('—')).toBeInTheDocument();
    expect(progress.getByText(/Estas son todas notas tuyas/)).toBeInTheDocument();
  });

  it('adds an own note to a section and removes one', async () => {
    saveNotas([nota({ id: 'a' })]);
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Agregar nota técnica' }));
    expect(savedNotas().at(-1)).toMatchObject({ section: 'tecnicas', title: '', text: '', fromTemplate: false });
    await user.click(screen.getByRole('button', { name: 'Quitar a' }));
    expect(savedNotas().map((item) => item.id)).not.toContain('a');
  });

  it('asks before the template meets notes that are already there', async () => {
    saveNotas([nota({ id: 'a' })]);
    const { user } = await open();
    await user.click(screen.getAllByRole('button', { name: 'Cargar plantilla' })[0]!);
    expect(screen.getByText('Ya tienes 1 nota. ¿Qué hago con la plantilla?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Agregar al final' }));
    expect(savedNotas()).toHaveLength(1 + NOTAS_TEMPLATE.length);
  });

  it('links a note to an aclaración of Pendientes and keeps the link', async () => {
    saveAclaraciones('14', 'Circular 3');
    saveNotas([nota({ id: 'a', title: 'Pago' })]);
    const { user } = await open();
    const select = screen.getByRole('combobox', { name: 'Enlace' });
    expect(within(select).getByRole('group', { name: 'Aclaraciones de Pendientes' })).toBeInTheDocument();
    await user.selectOptions(select, 'Aclaración N.º 14');
    expect(savedNotas()[0]!.link).toEqual({ kind: 'aclaracion', id: 'acl:14', label: 'Aclaración N.º 14' });
    expect(screen.getByRole('link', { name: 'Ver Aclaración N.º 14' })).toHaveAttribute('href', paths.aclaracion(PROJECT_ID, 'acl:14'));
  });

  it('links a note to a partida of the itemizado, and unlinks it', async () => {
    saveNotas([nota({ id: 'a', section: 'tecnicas' })]);
    const { user } = await open();
    const select = await screen.findByRole('combobox', { name: 'Enlace' });
    await waitFor(() => expect(within(select).getByRole('group', { name: 'Partidas del itemizado' })).toBeInTheDocument());
    await user.selectOptions(select, 'Radier');
    expect(savedNotas()[0]!.link).toEqual({ kind: 'partida', key: 'c-radier|areaNoBackouts.SM', label: 'Radier' });
    await user.selectOptions(select, 'Sin enlace');
    expect(savedNotas()[0]!.link).toBeNull();
  });

  it('shows a link whose aclaración or partida no longer exists, and keeps its name', async () => {
    saveNotas([
      nota({ id: 'a', title: 'Pago', link: { kind: 'aclaracion', id: 'acl:borrada', label: 'Aclaración N.º 7' } }),
      nota({ id: 'b', title: 'Radier', section: 'tecnicas', link: { kind: 'partida', key: 'c-borrada|x', label: 'Muro viejo' } }),
    ]);
    await open();
    expect(screen.getAllByText('Ya no existe')).toHaveLength(2);
    expect(screen.getByRole('option', { name: 'Aclaración N.º 7 (ya no existe)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Muro viejo (ya no existe)' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Ver / })).not.toBeInTheDocument();
    // Nothing is lost: the saved link is the same.
    expect(savedNotas()[0]!.link).toMatchObject({ id: 'acl:borrada' });
  });
});
