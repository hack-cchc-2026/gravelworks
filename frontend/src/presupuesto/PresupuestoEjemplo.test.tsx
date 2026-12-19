import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { getPriceStore, setPriceStore } from '../itemizado/prices';
import { renderApp } from '../test/utils';

// The sample APUs are offered only by the simulated app.
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof import('../api')>()), IS_MOCK: true }));

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

describe('Cargar APU de ejemplo', () => {
  it('fills the sample building with APUs, writes their prices to the itemizado and prices the offer', async () => {
    renderApp(paths.presupuesto(MOCK_SEED.buildingProjectId));
    const user = userEvent.setup();
    await screen.findByRole('table');
    await within(await screen.findByRole('table')).findByText('Losa e=15 cm · Volumen');

    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    await user.click(screen.getByRole('menuitem', { name: 'Cargar APU de ejemplo' }));

    const prices = getPriceStore().get(MOCK_SEED.buildingProjectId).prices;
    expect(Object.keys(prices)).toHaveLength(7);
    expect(Object.values(prices).every((price) => price > 0)).toBe(true);
    expect(screen.getAllByText('APU').length).toBeGreaterThanOrEqual(7);
    await user.click(screen.getByRole('button', { name: 'Más acciones' }));
    expect(screen.getByRole('menuitem', { name: 'Cargar APU de ejemplo' })).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');
    const total = screen.getByText('Total parcial', { selector: '.gw-presupuesto__stat-label' }).closest('.gw-presupuesto__stat') as HTMLElement;
    expect(within(total).getByText(/^\$[\d.]+$/)).not.toHaveTextContent('$0');
  });
});
