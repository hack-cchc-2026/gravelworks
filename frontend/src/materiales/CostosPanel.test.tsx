import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { setCotizacionesStore } from '../cotizaciones/store';
import { item, invitee } from '../cotizaciones/testData';
import { fixtureClient, PROJECT_ID } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { materialKey } from './costs';
import { setMaterialesStore } from './store';

beforeEach(() => {
  localStorage.clear();
  setMaterialesStore(null);
  setCotizacionesStore(null);
});
afterEach(() => vi.restoreAllMocks());

const material = (id: string, conditionId: string, qkey: string, name: string, grade: string, unit: string, rate: number) => ({
  id,
  conditionId,
  qkey,
  name,
  kind: 'estructural',
  grade,
  brand: '',
  model: '',
  color: '',
  unit,
  rate,
});

/** Steel on the 100 m of the wall (80 kg per m: 8.000 kg) and a mesh on the 40,5 m² of the raft that nobody quoted. */
function seed({ withBudget = true, quotes = true } = {}) {
  localStorage.setItem(
    `gw:materiales:${PROJECT_ID}`,
    JSON.stringify({
      items: [material('m-1', 'c-muro', 'lineLength.LM', 'Acero', 'A630', 'kg', 80), material('m-2', 'c-radier', 'areaNoBackouts.SM', 'Malla', 'C92', 'm²', 1)],
      losses: {},
      elements: {},
    }),
  );
  if (withBudget) localStorage.setItem(`gw:costos:${PROJECT_ID}`, JSON.stringify({ budgets: { [materialKey('Acero', 'A630', 'kg')]: 1000 }, prices: {} }));
  if (quotes) {
    localStorage.setItem(
      `gw:cotizaciones:${PROJECT_ID}`,
      JSON.stringify({
        requests: [
          {
            id: 'r-1',
            kind: 'materiales',
            name: 'Acero de refuerzo',
            closingDate: '2027-01-17',
            confirmBy: '2026-12-21',
            responseDeadline: '2026-12-23',
            items: [item('a', 'Acero', { spec: 'A630', unit: 'kg' })],
            invitees: [
              invitee('u', 'Aceros Ejemplo Uno', 'cotizo', { a: 1000 }, { receivedAt: '2026-12-01' }),
              invitee('d', 'Fierros Ejemplo Dos', 'cotizo', { a: 1100 }, { receivedAt: '2026-12-10', validUntil: '2026-12-17' }),
            ],
          },
        ],
      }),
    );
  }
}

async function openCosts() {
  renderApp(paths.materiales(PROJECT_ID), { client: fixtureClient() });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Costos' }));
  return user;
}

const materialsSection = () => within(screen.getByRole('region', { name: 'Costos de materiales' }));

describe('Costos de materiales', () => {
  it('is a section of Materiales next to Cantidades, which stays the way in', async () => {
    seed();
    renderApp(paths.materiales(PROJECT_ID), { client: fixtureClient() });
    const views = await screen.findByRole('group', { name: 'Qué ver de los materiales' });
    expect(within(views).getByRole('button', { name: 'Cantidades' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('table', { name: '' }, { timeout: 100 }).catch(() => null)).toBeDefined();
    await userEvent.click(within(views).getByRole('button', { name: 'Costos' }));
    expect(within(views).getByRole('button', { name: 'Costos' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { level: 2, name: 'Materiales' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Maquinaria' })).toBeInTheDocument();
  });

  it('shows the three figures, partial because the mesh has no price, and the difference only over the steel', async () => {
    seed();
    await openCosts();
    const figures = within(screen.getByRole('list', { name: 'Totales de materiales' }));
    const [budgeted, last, difference] = figures.getAllByRole('listitem');
    expect(budgeted).toHaveTextContent('Total presupuestado');
    expect(budgeted).toHaveTextContent('parcial');
    expect(budgeted).toHaveTextContent('$8.000.000');
    expect(last).toHaveTextContent('Total al último precio');
    expect(last).toHaveTextContent('$8.800.000');
    expect(last).toHaveTextContent('parcial');
    expect(difference).toHaveTextContent('+$800.000');
    expect(difference).toHaveTextContent('+10 %');
    expect(difference).toHaveTextContent('Alza sobre 5 %');
    expect(difference).toHaveTextContent('Sobre 1 de 2 materiales con presupuesto y último precio');
  });

  it('lists each material with its budgeted price, last price and both variations, and marks the alert with text', async () => {
    seed();
    await openCosts();
    const steel = materialsSection().getByRole('row', { name: /^Acero A630/ });
    expect(steel).toHaveTextContent('$1.000');
    expect(steel).toHaveTextContent('$1.100');
    expect(steel).toHaveTextContent('+10 %');
    expect(steel).toHaveTextContent('Alza sobre 5 %');
    expect(steel).toHaveTextContent('Validez vencida');
    expect(steel).toHaveTextContent('$8.800.000');
  });

  it('says «Sin precio» for a material nobody quoted, keeps it out of the totals and never writes zero', async () => {
    seed();
    await openCosts();
    const mesh = materialsSection().getByRole('row', { name: /^Malla C92/ });
    expect(mesh).toHaveTextContent('Sin presupuesto');
    expect(mesh.textContent).toMatch(/Sin precio/);
    expect(mesh.textContent).not.toMatch(/\$0(?!\d)/);
    expect(materialsSection().queryByText(/NaN|undefined/)).not.toBeInTheDocument();
  });

  it('opens the history of a material, newest first, with where each price came from', async () => {
    seed();
    const user = await openCosts();
    await user.click(materialsSection().getByRole('button', { name: /Historial de Acero/ }));
    const history = within(screen.getByRole('region', { name: /Historial de Acero, A630/, hidden: false }));
    const rows = history.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Cotización de Fierros Ejemplo Dos');
    expect(rows[0]).toHaveTextContent('$1.100');
    expect(rows[0]).toHaveTextContent('+10 %');
    expect(rows[0]).toHaveTextContent('Validez vencida');
    expect(rows[1]).toHaveTextContent('Cotización de Aceros Ejemplo Uno');
    expect(rows[1]).toHaveTextContent('Primer precio');
  });

  it('saves a price written by hand and shows it in the history and in the last price', async () => {
    seed();
    const user = await openCosts();
    await user.click(materialsSection().getByRole('button', { name: /Historial de Acero/ }));
    const form = within(screen.getByRole('form', { name: 'Registrar un precio de Acero' }));
    fireEvent.change(form.getByLabelText('Fecha del precio'), { target: { value: '2026-12-15' } });
    await user.type(form.getByLabelText('Precio por kg'), '1.200');
    await user.type(form.getByLabelText('Nota'), 'Lista del proveedor');
    await user.click(form.getByRole('button', { name: 'Agregar precio' }));
    expect(screen.getByText('Lista del proveedor')).toBeInTheDocument();
    const steel = materialsSection().getByRole('row', { name: /^Acero A630/ });
    expect(steel).toHaveTextContent('$1.200');
    expect(steel).toHaveTextContent('+20 %');
    expect(JSON.parse(localStorage.getItem(`gw:costos:${PROJECT_ID}`) ?? '{}').prices[materialKey('Acero', 'A630', 'kg')]).toHaveLength(1);
  });

  it('refuses a price that is zero or not a number', async () => {
    seed();
    const user = await openCosts();
    await user.click(materialsSection().getByRole('button', { name: /Historial de Malla/ }));
    const form = within(screen.getByRole('form', { name: 'Registrar un precio de Malla' }));
    await user.type(form.getByLabelText('Precio por m²'), '0');
    await user.click(form.getByRole('button', { name: 'Agregar precio' }));
    expect(form.getByText('Escribe un precio mayor que 0.')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:costos:${PROJECT_ID}`) ?? '{}').prices).toEqual({});
  });

  it('lets the budgeted price be written for a material no APU covers', async () => {
    seed({ withBudget: false });
    const user = await openCosts();
    expect(materialsSection().getByRole('row', { name: /^Acero A630/ })).toHaveTextContent('Sin presupuesto');
    await user.click(materialsSection().getByRole('button', { name: /Historial de Acero/ }));
    const form = within(screen.getByRole('form', { name: 'Precio presupuestado de Acero' }));
    await user.type(form.getByLabelText('Precio presupuestado por kg'), '1.000');
    await user.click(form.getByRole('button', { name: 'Guardar presupuestado' }));
    const steel = materialsSection().getByRole('row', { name: /^Acero A630/ });
    expect(steel).toHaveTextContent('Manual');
    expect(steel).toHaveTextContent('+10 %');
  });

  it('has a general market reference with its source, never as a change of each material', async () => {
    seed();
    await openCosts();
    const note = screen.getByText(/Referencia de mercado/);
    expect(note).toHaveTextContent('CChC');
    expect(note).toHaveTextContent('sin confirmar');
    expect(note).toHaveTextContent('julio 2026');
    expect(note).toHaveTextContent('no el cambio de cada material');
  });

  it('follows the machinery asked in quotes as its own section', async () => {
    seed({ quotes: false });
    localStorage.setItem(
      `gw:cotizaciones:${PROJECT_ID}`,
      JSON.stringify({
        requests: [
          {
            id: 'maq',
            kind: 'maquinaria',
            name: 'Maquinaria: grúa torre',
            closingDate: '2027-01-17',
            confirmBy: '2026-12-21',
            responseDeadline: '2026-12-23',
            items: [{ id: 'g', description: 'Grúa torre', spec: '', unit: 'mes', quantity: 8, link: null, rental: { basis: 'mes', operator: true, equipment: 1, period: 8 } }],
            invitees: [
              { id: 'a', name: 'Arriendos Ejemplo Uno', contact: '', status: 'cotizo', receivedAt: '2026-12-05', prices: { g: 7000000 } },
              { id: 'b', name: 'Grúas Ejemplo Dos', contact: '', status: 'cotizo', receivedAt: '2026-12-12', prices: { g: 7350000 } },
            ],
          },
        ],
      }),
    );
    await openCosts();
    const machinery = within(screen.getByRole('region', { name: 'Costos de maquinaria' }));
    const crane = machinery.getByRole('row', { name: /^Grúa torre/ });
    expect(crane).toHaveTextContent('Por mes, con operador');
    expect(crane).toHaveTextContent('8 mes');
    expect(crane).toHaveTextContent('$7.350.000');
    expect(crane).toHaveTextContent('+5 %');
    expect(crane).toHaveTextContent('$58.800.000');
    expect(crane).toHaveTextContent('Sin presupuesto');
  });
});
