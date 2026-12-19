import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { getPriceStore, priceKey, setPriceStore } from '../itemizado/prices';
import { readApus } from '../presupuesto/stores';
import { renderApp } from '../test/utils';

vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../api')>()), IS_MOCK: true }));

const PROJECT = MOCK_SEED.buildingProjectId;
const LOSA = priceKey(MOCK_SEED.buildingConditionIds.losa, 'volume.M3');
const LOSA_CONDITION = MOCK_SEED.buildingConditionIds.losa;

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

async function openPanel() {
  renderApp(paths.presupuesto(PROJECT));
  const user = userEvent.setup();
  const open = await screen.findByRole('button', { name: 'Comparar con proyectos similares' });
  await within(await screen.findByRole('table')).findByText('Losa e=15 cm · Volumen');
  await user.click(open);
  const panel = await screen.findByRole('region', { name: 'Comparar con proyectos similares' });
  return { user, panel };
}

const cardOf = (title: string | RegExp) => screen.getByRole('heading', { level: 4, name: title }).closest('li') as HTMLElement;
const savedApu = () => readApus(localStorage.getItem(`gw:apu:${PROJECT}`))[LOSA];
const savedPrice = () => getPriceStore().get(PROJECT).prices[LOSA];

describe('Comparar con proyectos similares', () => {
  it('opens from the bar, says the data are examples and suggests the type of the project', async () => {
    const { panel } = await openPanel();
    expect(within(panel).getAllByText(/Datos de ejemplo/).length).toBeGreaterThan(0);
    expect(within(panel).getByRole('combobox', { name: /Tipo de obra/ })).toHaveValue('edificio-habitacional');
    // The type comes from the name and the m² from the area of the slab.
    expect(within(panel).getAllByText('Sugerido', { selector: '.gw-badge' })).toHaveLength(2);
    expect(within(panel).getByText('Edificio habitacional 8 pisos, Santiago')).toBeInTheDocument();
    expect(within(panel).getAllByText('Por qué este puntaje').length).toBeGreaterThan(5);
  });

  it('shows the estimate with its range, how many works and the sources next to the number', async () => {
    const { panel } = await openPanel();
    const card = within(cardOf('Losa e=15 cm · Volumen'));
    expect(card.getByText('Estimado')).toBeInTheDocument();
    expect(card.getByText(/^Rango \$[\d.]+ a \$[\d.]+$/)).toBeInTheDocument();
    expect(card.getByText(/^Con \d+ obras$/)).toBeInTheDocument();
    expect(card.getByText(/Fuentes \(datos de ejemplo\)/)).toBeInTheDocument();
    expect(card.getByText(/O1 \$/)).toBeInTheDocument();
    expect(within(panel).getByText('Otras consideraciones')).toBeInTheDocument();
    expect(within(panel).getByText('Gastos generales', { selector: 'h4' })).toBeInTheDocument();
    expect(within(panel).getAllByText(/Fuentes: /).length).toBeGreaterThanOrEqual(4);
  });

  it('says «Sin comparables suficientes» for a partida the base does not have', async () => {
    await openPanel();
    const group = screen.getByText(/^Sin comparables suficientes: \d+ partidas?$/).closest('details') as HTMLElement;
    expect(within(group).getByText('Muro de hormigón e=20 cm · Largo')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 4, name: /Largo/ })).not.toBeInTheDocument();
  });

  it('saves the data of the project in this browser, by project', async () => {
    const { user, panel } = await openPanel();
    await user.selectOptions(within(panel).getByRole('combobox', { name: /Región/ }), 'Metropolitana');
    await user.type(within(panel).getByRole('textbox', { name: 'Pisos' }), '8');
    expect(JSON.parse(localStorage.getItem(`gw:comparables:${PROJECT}`) ?? '{}')).toMatchObject({ region: 'Metropolitana', floors: 8 });
    const first = within(panel).getAllByRole('listitem').find((item) => item.textContent?.includes('Edificio habitacional 8 pisos, Santiago'));
    expect(first).toBeTruthy();
  });

  it('asks before using an APU, and cancelling changes nothing', async () => {
    const { user } = await openPanel();
    const card = within(cardOf('Losa e=15 cm · Volumen'));
    await user.click(card.getByRole('button', { name: 'Usar este APU en Losa e=15 cm · Volumen' }));
    const question = card.getByRole('alertdialog');
    expect(question).toHaveTextContent('Comparado con');
    await user.click(within(question).getByRole('button', { name: 'Cancelar' }));
    expect(card.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(savedApu()).toBeUndefined();
    expect(savedPrice()).toBeUndefined();
  });

  it('writes the APU with its origin and the price when the row had no manual price', async () => {
    const { user } = await openPanel();
    const card = within(cardOf('Losa e=15 cm · Volumen'));
    await user.click(card.getByRole('button', { name: 'Usar este APU en Losa e=15 cm · Volumen' }));
    await user.click(within(card.getByRole('alertdialog')).getByRole('button', { name: 'Usar este APU' }));
    const apu = savedApu();
    expect(apu?.origin).toMatch(/^Comparado con \d+ obras similares \(datos de ejemplo\)$/);
    expect(apu?.lines.length).toBeGreaterThan(2);
    const total = apu?.lines.reduce((sum, line) => sum + Math.round(line.yield * line.price), 0);
    expect(savedPrice()).toBe(total);
    expect(await screen.findByRole('status')).toHaveTextContent('Listo');
  });

  it('does not overwrite a price typed by hand unless the person says so', async () => {
    getPriceStore().set(PROJECT, LOSA_CONDITION, 'volume.M3', 123456);
    const { user } = await openPanel();
    const card = within(cardOf('Losa e=15 cm · Volumen'));
    expect(card.getByText('Escrito a mano')).toBeInTheDocument();

    await user.click(card.getByRole('button', { name: 'Usar este APU en Losa e=15 cm · Volumen' }));
    const question = within(card.getByRole('alertdialog'));
    expect(question.getByText(/precio escrito a mano: \$123\.456/)).toBeInTheDocument();
    await user.click(question.getByRole('button', { name: 'Usar el APU y mantener mi precio' }));
    expect(savedApu()?.origin).toMatch(/^Comparado con/);
    expect(savedPrice()).toBe(123456);

    await user.click(card.getByRole('button', { name: 'Usar este APU en Losa e=15 cm · Volumen' }));
    expect(card.getByRole('alertdialog')).toHaveTextContent('Reemplaza el APU que tiene hoy esta partida');
    await user.click(within(card.getByRole('alertdialog')).getByRole('button', { name: 'Usar el APU y cambiar mi precio' }));
    await waitFor(() => expect(savedPrice()).not.toBe(123456));
    expect(savedPrice()).toBeGreaterThan(0);
  });

  it('flags a price outside the range of the similar works', async () => {
    getPriceStore().set(PROJECT, LOSA_CONDITION, 'volume.M3', 1);
    await openPanel();
    expect(within(cardOf('Losa e=15 cm · Volumen')).getByText(/bajo el rango/)).toBeInTheDocument();
  });

  it('closes with Escape', async () => {
    const { user } = await openPanel();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Comparar con proyectos similares' })).not.toBeInTheDocument();
  });
});
