import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { ItemOut } from '../api/estudio';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { createMockSupuestos } from '../api/supuestosMock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';
import { formatValue, fromField, GROUPS, SPECS, toField } from './catalog';

const PROJECT = MOCK_SEED.projectId;

const item = (code: string, description: string, unit: string, quantity: string | null) =>
  ({ code, description, unit, review: { quantity } }) as unknown as ItemOut;

const ITEMS = [
  item('1.1', 'Excavación masiva', 'm3', '6600'),
  item('1.2', 'Hormigón H30 losas', 'm3', '1200'),
  item('1.3', 'Arriendo grúa torre', 'mes', '9.75'),
  item('1.4', 'Aseo permanente', 'mes', '13'),
];

function client(items = ITEMS) {
  const base = createMockClient({ seed: true, delayMs: 0 });
  return { ...base, supuestos: createMockSupuestos({ estudio: { listItems: async () => items } }) };
}

describe('the catalog of supuestos', () => {
  it('names every key of the method once, in one group', () => {
    const grouped = GROUPS.flatMap((group) => group.keys);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.every((key) => SPECS[key])).toBe(true);
  });
  it('reads percentages as percentages and back', () => {
    expect(formatValue(SPECS.sobreexcavacion, 0.12)).toBe('12 %');
    expect(toField(SPECS.uso_equipo, 0.75)).toBe(75);
    expect(fromField(SPECS.uso_equipo, 50)).toBe(0.5);
    expect(formatValue(SPECS.excavacion_m3_dia, 300)).toBe('300 m³/día');
  });
});

describe('the mock plazo', () => {
  it('is the method: 2 excavation + 2 concrete + 10 finishing, partial without a volume', async () => {
    const api = client().supuestos;
    const out = await api.previewAssumptions(PROJECT, { excavacion_m3_dia: 150, hormigon_m3_mes_torre: 300 });
    expect(out.before.months).toBe(13);
    expect(out.after.months).toBe(16);
    expect(out.months_delta).toBe(3);
    const partial = await client([item('1.1', 'Excavación masiva', 'm3', null), ITEMS[1]]).supuestos.previewAssumptions(PROJECT, {});
    expect(partial.before).toMatchObject({ months: 12, partial: true, pending_codes: ['1.1'] });
  });
  it('rejects a stale version and a fraction over one', async () => {
    const api = client().supuestos;
    await api.saveAssumptions(PROJECT, 0, { excavacion_m3_dia: 200 });
    await expect(api.saveAssumptions(PROJECT, 0, { excavacion_m3_dia: 250 })).rejects.toMatchObject({ code: 'assumptions_version_changed' });
    await expect(api.saveAssumptions(PROJECT, 1, { uso_aseo: 2 })).rejects.toBeInstanceOf(ApiError);
  });
});

describe('Supuestos', () => {
  it('shows the plazo, moves it with a supuesto and saves only the change', async () => {
    const c = client();
    const saved = vi.spyOn(c.supuestos, 'saveAssumptions');
    renderApp(paths.supuestos(PROJECT), { client: c });
    const plazo = await screen.findByRole('region', { name: 'Plazo de obra' });
    await waitFor(() => expect(within(plazo).getByText('13')).toBeInTheDocument());

    const field = screen.getByLabelText('Hormigonado mensual por torre');
    await userEvent.clear(field);
    await userEvent.type(field, '300{Enter}');
    await waitFor(() => expect(within(plazo).getByText('15')).toBeInTheDocument());
    expect(within(plazo).getByText(/\+\s*2\s*meses/)).toBeInTheDocument();
    expect(within(plazo).getByText('Con lo guardado: 13 meses')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Guardar 1 cambio' }));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(saved.mock.calls[0][2].hormigon_m3_mes_torre).toBe(300);
    expect(await screen.findByRole('button', { name: 'Guardar supuestos' })).toBeDisabled();
  });

  it('says a supuesto that moves quantities applies on the next cubicación', async () => {
    renderApp(paths.supuestos(PROJECT), { client: client() });
    const slider = await screen.findByRole('slider', { name: 'Sobreexcavación, deslizar' });
    fireEvent.change(slider, { target: { value: '20' } });
    expect(await screen.findByText('Sobreexcavación: cambia cantidades y se aplica en la próxima cubicación.')).toBeInTheDocument();
  });

  it('asks to review when someone else saved first', async () => {
    const c = client();
    c.supuestos.saveAssumptions = async () => {
      throw new ApiError(409, 'assumptions_version_changed', 'x');
    };
    renderApp(paths.supuestos(PROJECT), { client: c });
    const field = await screen.findByLabelText('Excavación diaria');
    await userEvent.clear(field);
    await userEvent.type(field, '200{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar 1 cambio' }));
    expect(await screen.findByText('Alguien cambió los supuestos: revisa los valores y vuelve a guardar.')).toBeInTheDocument();
  });
});
