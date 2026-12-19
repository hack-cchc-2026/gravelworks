import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiClient } from '../api/client';
import { createMockClient } from '../api/mock';
import type { Condition, Page, Shape, TakeoffResponse } from '../api/types';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';
import { PROJECT_ID, makeCondition, makePage, makeShape } from '../vista3d/fixtures';

const MURO_ALTO = makeCondition({
  id: 'c-muro',
  name: 'Muro exterior',
  kind: 'linear',
  height_in: 92.126,
  width_in: 8,
  sort_index: 0,
});
const MURO_BAJO = makeCondition({
  id: 'c-muro-bajo',
  name: 'Muro bajo',
  kind: 'linear',
  height_in: 80,
  width_in: 8,
  sort_index: 1,
});
const PUERTAS = makeCondition({
  id: 'c-puertas',
  name: 'Puerta de escape',
  kind: 'count',
  height_in: 78.7402,
  width_in: 35.4331,
  sort_index: 2,
});
const RAMPA = makeCondition({
  id: 'c-rampa',
  name: 'Rampa de evacuación',
  kind: 'linear',
  slope_pct: 15,
  sort_index: 4,
});
const SIN_FORMAS = makeCondition({
  id: 'c-sin-formas',
  name: 'Pasillo',
  kind: 'linear',
  width_in: 30,
  sort_index: 3,
});

const PAGE_A = makePage({ id: 'pg-a', name: 'A-101', page_number: 1 });
const PAGE_B = makePage({ id: 'pg-b', name: 'A-102', page_number: 2 });

const line = (id: string, conditionId: string, pageId: string): Shape =>
  makeShape({
    id,
    condition_id: conditionId,
    type: 'line',
    points: [
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.1 },
    ],
    page_id: pageId,
  });
const count = (id: string, conditionId: string, pageId: string): Shape =>
  makeShape({
    id,
    condition_id: conditionId,
    type: 'countItem',
    points: [{ x: 0.3, y: 0.3 }],
    page_id: pageId,
  });

const shapesOf: Record<string, Shape[]> = {
  'pg-a': [line('s1', 'c-muro', 'pg-a'), count('s2', 'c-puertas', 'pg-a')],
  'pg-b': [line('s3', 'c-muro-bajo', 'pg-b'), line('s4', 'c-rampa', 'pg-b')],
};
const CONDITIONS: Condition[] = [MURO_ALTO, MURO_BAJO, PUERTAS, SIN_FORMAS, RAMPA];

function client(overrides: Partial<ApiClient> = {}): ApiClient {
  const pages: Page[] = [PAGE_A, PAGE_B];
  return {
    ...createMockClient(),
    getProject: async () => ({
      id: PROJECT_ID,
      name: 'Edificio Pudahuel',
      created_at: '2026-12-18T15:00:00Z',
    }),
    listPages: async () => structuredClone(pages),
    listConditions: async () => structuredClone(CONDITIONS),
    getTakeoff: async (pageId): Promise<TakeoffResponse> => ({
      page: pages.find((page) => page.id === pageId) as Page,
      shapes: shapesOf[pageId] ?? [],
      measurements: [],
    }),
    ...overrides,
  };
}

async function open(overrides: Partial<ApiClient> = {}) {
  const view = renderApp(paths.norma(PROJECT_ID), {
    client: client(overrides),
  });
  const user = userEvent.setup();
  await screen.findByRole('region', { name: 'Resultado de la revisión' }, { timeout: 5000 });
  return { ...view, user };
}

const verdict = () => document.querySelector('.gw-norma__verdict')?.textContent;
const marker = () => within(screen.getByRole('region', { name: 'Resultado de la revisión' }));

beforeEach(() => {
  window.localStorage.clear();
});

describe('NormaScreen', () => {
  it('asks for the kind of building first: without it every rule is not verifiable and nothing is counted as met', async () => {
    await open();
    // Never «0 de 0 cumplen»: it says the kind of building has to be chosen.
    expect(verdict()).toBe('Elige el tipo de edificación para ver cuántas reglas cumples');
    expect(marker().queryByText(/de 0 cumplen/)).not.toBeInTheDocument();
    expect(marker().getByText(/ninguna se puede juzgar/)).toBeInTheDocument();
    expect(screen.getAllByText('No verificable con este plano').length).toBe(16);
  });

  it('shows «X de Y cumplen», the ones that fail and the ones that cannot be checked', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Tipo de edificación'), 'Edificio colectivo de viviendas');

    expect(verdict()).toBe('1 de 1 cumplen');
    const counts = marker().getByRole('list', {
      name: 'Detalle del resultado',
    });
    expect(within(counts).getByText(/no cumple/).textContent).toBe('0 no cumplen');
    expect(within(counts).getByText(/verificables/).textContent).toBe('12 no verificables con este plano');
    expect(within(counts).getByText(/no aplican/).textContent).toBe('3 no aplican');
  });

  it('groups the rules by theme, each with its article linked to the official text', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Tipo de edificación'), 'Edificio colectivo de viviendas');

    for (const name of ['Alturas', 'Circulaciones', 'Puertas', 'Iluminación y ventilación', 'Accesibilidad universal']) {
      expect(screen.getByRole('list', { name })).toBeInTheDocument();
    }
    const alturas = screen.getByRole('list', { name: 'Alturas' });
    const link = within(alturas).getByRole('link', {
      name: /OGUC art\. 4\.1\.1/,
    });
    expect(link.getAttribute('href')).toContain('OGUC-Octubre-2026');
    expect(link.getAttribute('href')).toContain('#page=241');
    expect(link.getAttribute('href')).toMatch(/#page=\d+$/);
    expect(
      within(alturas).getByText('«Los locales habitables tendrán una altura mínima de piso a cielo, medida en obra terminada, de 2,30 m»'),
    ).toBeInTheDocument();
  });

  it('says what the plan reads and why a rule is not verifiable', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Tipo de edificación'), 'Edificio colectivo de viviendas');

    const alturas = screen.getByRole('list', { name: 'Alturas' });
    // The height of the partida is shown as what the partida says, and the rule stays not verifiable.
    expect(within(alturas).getByText('2,34 m en «Muro exterior»')).toBeInTheDocument();
    expect(within(alturas).getAllByText('La partida dice:').length).toBeGreaterThan(0);
    expect(screen.queryByText('El plano dice:')).not.toBeInTheDocument();
    const puertas = screen.getByRole('list', { name: 'Puertas' });
    expect(within(puertas).getByText(/no el ancho libre de paso/)).toBeInTheDocument();
  });

  it('on another sheet it reads that sheet: a failing wall shows how to fix it', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Tipo de edificación'), 'Edificio colectivo de viviendas');
    await user.selectOptions(screen.getByLabelText('Hoja a revisar'), 'A-102');

    expect(verdict()).toBe('0 de 1 cumplen');
    expect(marker().getByRole('list', { name: 'Detalle del resultado' })).toHaveTextContent('1 no cumple');
    expect(screen.getByText(/Baja la pendiente de la rampa «Rampa de evacuación» a 12 % o menos/)).toBeInTheDocument();
  });

  it('says so when no rule can be checked, instead of «0 de 0 cumplen»', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Tipo de edificación'), 'Local escolar');
    await user.selectOptions(screen.getByLabelText('Hoja a revisar'), 'A-102');
    expect(verdict()).toBe('Ninguna regla se puede verificar con este plano');
  });

  it('says 16 rules over 13 articles', async () => {
    await open();
    expect(screen.getAllByText(/16 reglas sobre 13 artículos/).length).toBeGreaterThan(0);
  });

  it('only counts the partidas that have shapes on the sheet', async () => {
    const { user } = await open();
    await user.selectOptions(
      screen.getByLabelText('Tipo de edificación'),
      'Edificio de uso público (más de 100 personas de carga de ocupación)',
    );
    // «Pasillo» has no shape on any sheet: its rules stay without data.
    expect(screen.getAllByText('La hoja no tiene una partida de pasillos.').length).toBeGreaterThan(0);
  });

  it('keeps the kind of building per project, and the rules that do not reach it behind a fold', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByLabelText('Tipo de edificación'), 'Vivienda unifamiliar');
    expect(window.localStorage.getItem(`gw:norma:destino:${PROJECT_ID}`)).toBe('vivienda');
    const skipped = screen.getByText(/no aplican a este tipo de edificación/);
    expect(skipped).toBeInTheDocument();
    expect(skipped.closest('details')).not.toHaveAttribute('open');
  });

  it('remembers the kind of building when the tab opens again', async () => {
    window.localStorage.setItem(`gw:norma:destino:${PROJECT_ID}`, 'colectiva');
    await open();
    expect(screen.getByLabelText('Tipo de edificación')).toHaveValue('colectiva');
    expect(verdict()).toBe('1 de 1 cumplen');
  });

  it('keeps a fixed one-line notice and says where the rules come from', async () => {
    await open();
    expect(screen.getByText('Revisión orientativa: no reemplaza la revisión de un profesional ni de la DOM.')).toBeInTheDocument();
    expect(screen.getByText(/actualizado al D\.S\. N\.º 68, D\.O\. 02\.10\.2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el texto oficial' })).toHaveAttribute('href', expect.stringContaining('minvu.gob.cl'));
  });

  it('says so when the project has no sheets', async () => {
    renderApp(paths.norma(PROJECT_ID), {
      client: client({ listPages: async () => [] }),
    });
    expect(await screen.findByRole('heading', { name: 'Todavía no hay hojas para revisar' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('shows the error and lets you try again', async () => {
    renderApp(paths.norma(PROJECT_ID), {
      client: client({
        listConditions: async () => {
          throw new Error('boom');
        },
      }),
    });
    expect(await screen.findByRole('alert', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
