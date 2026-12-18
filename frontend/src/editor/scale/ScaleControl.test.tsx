import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import type { ApiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import type { Page } from '../../api/types';
import { paths } from '../../app/paths';
import { resetConditionsStore } from '../../conditions/store';
import { renderApp } from '../../test/utils';
import { useToolStore } from '../toolStore';
import { PlanViewContext, type PlanView } from '../viewContext';
import { ScaleControl } from './ScaleControl';
import { resetScaleStore, useScaleStore } from './store';

const [SHEET_WITH_SCALE, SHEET_WITHOUT_SCALE] = MOCK_SEED.pageIds;

beforeEach(() => {
  resetScaleStore();
  resetConditionsStore();
  useToolStore.getState().setTool('select');
});

/** The whole editor of a seeded sheet. The image never loads in jsdom: the toolbar is outside the view context. */
async function openEditor(pageId: string, prepare?: (client: ApiClient) => Promise<unknown>) {
  const client = createMockClient({ seed: true });
  await prepare?.(client);
  const view = renderApp(paths.page(MOCK_SEED.projectId, pageId), { client });
  return { ...view, user: userEvent.setup() };
}

const toolbar = () => screen.findByRole('toolbar', { name: 'Herramientas del plano' });
const dialog = () => screen.getByRole('dialog', { name: 'Escala de la hoja' });

describe('scale chip and known scales', () => {
  it('without a scale warns «Fija la escala»; applying 1:100 saves 12/100 and the quantities stop being «—»', async () => {
    const { client, user } = await openEditor(SHEET_WITHOUT_SCALE, async (api) => {
      const [wall] = await api.listConditions(MOCK_SEED.projectId);
      await api.shapesBatch(SHEET_WITHOUT_SCALE, {
        upserts: [
          {
            id: '5eed0000-0000-4000-8000-00000000f001',
            page_id: SHEET_WITHOUT_SCALE,
            condition_id: wall.id,
            type: 'line',
            points: [
              { x: 0.2, y: 0.2 },
              { x: 0.6, y: 0.2 },
            ],
            meta: {},
            z_index: 0,
          },
        ],
        deletes: [],
      });
    });
    const save = vi.spyOn(client, 'setPageScale');
    const rows = () => within(screen.getByRole('list', { name: 'Partidas del proyecto' })).getAllByRole('listitem');

    const chip = within(await toolbar()).getByRole('button', { name: 'Fija la escala' });
    expect(await screen.findByText('Sin escala')).toBeInTheDocument();
    expect(await within((await screen.findAllByRole('listitem'))[0]).findByTitle('Largo: Falta fijar la escala')).toHaveTextContent('—');

    await user.click(chip);
    expect(chip).toHaveAttribute('aria-expanded', 'true');
    const metric = within(dialog()).getByRole('group', { name: 'Métricas' });
    await user.click(within(metric).getByRole('radio', { name: '1:100' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Aplicar escala' }));

    expect(save).toHaveBeenCalledWith(SHEET_WITHOUT_SCALE, { value: 0.12, custom_value: null, source: 'preset' });
    expect(await screen.findByText('Escala aplicada')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(await toolbar()).getByRole('button', { name: 'Escala: 1:100' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Sin escala')).not.toBeInTheDocument());
    // The quantity comes from the response of PUT, formatted; never computed here.
    expect(await within(rows()[0]).findByTitle(/^Largo: \d[\d.]*,\d\d m$/)).toBeInTheDocument();
    expect((await client.getPage(SHEET_WITHOUT_SCALE)).scale).toEqual({ value: 0.12, custom_value: null, source: 'preset' });
  });

  it('lists the 30 known scales by group, and an architectural one sends its inches per foot', async () => {
    const { client, user } = await openEditor(SHEET_WITHOUT_SCALE);
    const save = vi.spyOn(client, 'setPageScale');
    await user.click(within(await toolbar()).getByRole('button', { name: 'Fija la escala' }));

    expect(within(dialog()).getAllByRole('radio')).toHaveLength(30);
    expect(within(dialog()).getByRole('group', { name: 'Métricas' })).toHaveTextContent(/^Métricas1:101:20/);
    const architectural = within(dialog()).getByRole('group', { name: 'Arquitectónicas' });
    expect(within(architectural).getAllByRole('radio')).toHaveLength(12);
    const civil = within(dialog()).getByRole('group', { name: 'Civiles' });
    expect(within(civil).getAllByRole('radio')).toHaveLength(7);
    expect(within(dialog()).getByRole('button', { name: 'Aplicar escala' })).toBeDisabled();

    await user.click(within(architectural).getByRole('radio', { name: /^1\/4" = 1'-0"/ }));
    await user.click(within(dialog()).getByRole('button', { name: 'Aplicar escala' }));
    expect(save).toHaveBeenCalledWith(SHEET_WITHOUT_SCALE, { value: 0.25, custom_value: null, source: 'preset' });
    expect(await within(await toolbar()).findByRole('button', { name: 'Escala: 1/4" = 1\'-0"' })).toBeInTheDocument();
  });

  it('sends 1/20 for 1" = 20\'', async () => {
    const { client, user } = await openEditor(SHEET_WITHOUT_SCALE);
    const save = vi.spyOn(client, 'setPageScale');
    await user.click(within(await toolbar()).getByRole('button', { name: 'Fija la escala' }));
    await user.click(within(dialog()).getByRole('radio', { name: /^1" = 20'/ }));
    await user.click(within(dialog()).getByRole('button', { name: 'Aplicar escala' }));
    expect(save).toHaveBeenCalledWith(SHEET_WITHOUT_SCALE, { value: 0.05, custom_value: null, source: 'preset' });
  });

  it('preselects the current scale; Cancelar and Esc close without calling the API', async () => {
    const { client, user } = await openEditor(SHEET_WITH_SCALE);
    const save = vi.spyOn(client, 'setPageScale');
    const clear = vi.spyOn(client, 'clearPageScale');
    const chip = within(await toolbar()).getByRole('button', { name: 'Escala: 1:100' });

    await user.click(chip);
    expect(within(dialog()).getByRole('radio', { name: '1:100' })).toBeChecked();
    await user.click(within(dialog()).getByRole('radio', { name: '1:50' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(chip);
    expect(within(dialog()).getByRole('radio', { name: '1:100' })).toBeChecked();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(chip).toHaveAccessibleName('Escala: 1:100');
  });

  it('removes the scale after a confirmation', async () => {
    const { client, user } = await openEditor(SHEET_WITH_SCALE);
    const clear = vi.spyOn(client, 'clearPageScale');
    await user.click(within(await toolbar()).getByRole('button', { name: 'Escala: 1:100' }));

    await user.click(within(dialog()).getByRole('button', { name: 'Quitar escala' }));
    expect(dialog()).toHaveTextContent('¿Quitar la escala?');
    await user.click(within(dialog()).getByRole('button', { name: 'No' }));
    expect(clear).not.toHaveBeenCalled();

    await user.click(within(dialog()).getByRole('button', { name: 'Quitar escala' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Sí, quitar' }));
    expect(clear).toHaveBeenCalledWith(SHEET_WITH_SCALE);
    expect(await screen.findByText('Escala quitada')).toHaveAttribute('role', 'status');
    expect(within(await toolbar()).getByRole('button', { name: 'Fija la escala' })).toBeInTheDocument();
    expect(await screen.findByText('Sin escala')).toBeInTheDocument();
    expect(await screen.findByTitle('Largo: Falta fijar la escala')).toHaveTextContent('—');
  });

  it('shows a server error by its code, never its text, and keeps the popover open', async () => {
    const { client, user } = await openEditor(SHEET_WITHOUT_SCALE);
    vi.spyOn(client, 'setPageScale').mockRejectedValue(new ApiError(422, 'validation_error', 'value must be > 0'));
    await user.click(within(await toolbar()).getByRole('button', { name: 'Fija la escala' }));
    await user.click(within(dialog()).getByRole('radio', { name: '1:50' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Aplicar escala' }));
    const alert = await within(dialog()).findByRole('alert');
    expect(alert).toHaveTextContent('Hay datos que no son válidos.');
    expect(alert).not.toHaveTextContent('value must be');
  });

  it('cannot calibrate while the plan is not loaded', async () => {
    const { user } = await openEditor(SHEET_WITHOUT_SCALE);
    await user.click(within(await toolbar()).getByRole('button', { name: 'Fija la escala' }));
    await user.click(within(dialog()).getByRole('tab', { name: 'Calibrar' }));
    expect(dialog()).toHaveTextContent('El plano todavía no está listo para calibrar.');
    expect(within(dialog()).getByRole('button', { name: 'Aplicar escala' })).toBeDisabled();
  });
});

describe('calibration', () => {
  /** A loaded plan: what the popover needs is that the view exists; clicks are fed to the store. */
  const view: PlanView = {
    fit: { offset: { x: 0, y: 0 }, width: 720, height: 480 },
    zoom: 1,
    clientToPlan: () => ({ x: 0, y: 0 }),
    planToClient: () => ({ x: 0, y: 0 }),
    subscribePointer: () => () => undefined,
  } as PlanView;

  async function renderCalibration() {
    const client = createMockClient({ seed: true });
    const page: Page = await client.getPage(SHEET_WITHOUT_SCALE); // 7200 × 4800 px at 200 dpi
    const save = vi.spyOn(client, 'setPageScale');
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ApiProvider client={client}>
          <PlanViewContext.Provider value={view}>
            <ScaleControl page={page} />
          </PlanViewContext.Provider>
        </ApiProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Fija la escala' }));
    await user.click(within(dialog()).getByRole('tab', { name: 'Calibrar' }));
    return { user, save };
  }

  /** Two clicks 1000 px apart on the original image. */
  function clickThousandPixels() {
    act(() => useScaleStore.getState().placePoint({ x: 0.1, y: 0.5 }));
    act(() => useScaleStore.getState().placePoint({ x: 0.1 + 1000 / 7200, y: 0.5 }));
  }

  const apply = () => within(dialog()).getByRole('button', { name: 'Aplicar escala' });

  it('arms the calibrate tool and guides the two clicks', async () => {
    await renderCalibration();
    expect(useToolStore.getState().tool).toBe('calibrate');
    expect(dialog()).toHaveTextContent('Marca el primer punto en el plano.');
    act(() => useScaleStore.getState().placePoint({ x: 0.1, y: 0.5 }));
    expect(dialog()).toHaveTextContent('Marca el segundo punto.');
    act(() => useScaleStore.getState().placePoint({ x: 1.5, y: 0.5 }));
    expect(dialog()).toHaveTextContent('Ese clic quedó fuera de la hoja y no se cuenta.');
    act(() => useScaleStore.getState().placePoint({ x: 0.3, y: 0.5 }));
    expect(dialog()).toHaveTextContent('Línea de calibración lista.');
  });

  it('20 ft over 1000 px at 200 dpi sends 0.25 with custom_value null, then closes and returns to select', async () => {
    const { user, save } = await renderCalibration();
    await user.click(within(dialog()).getByRole('button', { name: 'Pies y pulgadas' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Pies' }), '20');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Pulgadas' }), '0');
    expect(apply()).toBeDisabled();

    clickThousandPixels();
    expect(dialog()).toHaveTextContent('≈ 1:48');
    await user.click(apply());
    expect(save).toHaveBeenCalledWith(SHEET_WITHOUT_SCALE, { value: 0.25, custom_value: null, source: 'calibrated' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useToolStore.getState().tool).toBe('select');
  });

  it('21 ft sends ≈ 0.238095 with its custom_value', async () => {
    const { user, save } = await renderCalibration();
    await user.click(within(dialog()).getByRole('button', { name: 'Pies y pulgadas' }));
    clickThousandPixels();
    await user.type(within(dialog()).getByRole('textbox', { name: 'Pies' }), '21');
    await user.click(apply());
    const request = save.mock.calls[0][1];
    expect(request.value).toBeCloseTo(0.238095, 6);
    expect(request.custom_value).toBe(request.value);
    expect(request.source).toBe('calibrated');
  });

  it('takes metres by default: 12,7 m over the same line is 1:100', async () => {
    const { user, save } = await renderCalibration();
    clickThousandPixels();
    await user.type(within(dialog()).getByRole('textbox', { name: 'Metros' }), '12,7');
    expect(dialog()).toHaveTextContent('≈ 1:100');
    await user.click(apply());
    expect(save).toHaveBeenCalledWith(SHEET_WITHOUT_SCALE, { value: 0.12, custom_value: null, source: 'calibrated' });
  });

  it('keeps Aplicar disabled with zero, negative or empty measures, or 12 inches or more', async () => {
    const { user } = await renderCalibration();
    clickThousandPixels();
    const meters = within(dialog()).getByRole('textbox', { name: 'Metros' });
    expect(apply()).toBeDisabled();
    await user.type(meters, '0');
    expect(apply()).toBeDisabled();
    await user.clear(meters);
    await user.type(meters, '-3');
    expect(apply()).toBeDisabled();

    await user.click(within(dialog()).getByRole('button', { name: 'Pies y pulgadas' }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Pies' }), '10');
    await user.type(within(dialog()).getByRole('textbox', { name: 'Pulgadas' }), '12');
    expect(apply()).toBeDisabled();
    expect(dialog()).toHaveTextContent('Las pulgadas tienen que ser menos de 12.');
  });

  it('keeps Aplicar disabled when both clicks are the same point', async () => {
    const { user } = await renderCalibration();
    act(() => useScaleStore.getState().placePoint({ x: 0.4, y: 0.4 }));
    act(() => useScaleStore.getState().placePoint({ x: 0.4, y: 0.4 }));
    await user.type(within(dialog()).getByRole('textbox', { name: 'Metros' }), '5');
    expect(apply()).toBeDisabled();
  });

  it('pauses when another tool is chosen and resumes with one click', async () => {
    const { user } = await renderCalibration();
    act(() => useToolStore.getState().setTool('pan'));
    expect(dialog()).toHaveTextContent('La calibración está en pausa.');
    await user.click(within(dialog()).getByRole('button', { name: 'Seguir calibrando' }));
    expect(useToolStore.getState().tool).toBe('calibrate');
  });

  it('Esc in a field of the popover closes it too and leaves calibration mode', async () => {
    const { user, save } = await renderCalibration();
    await user.type(within(dialog()).getByRole('textbox', { name: 'Metros' }), '5{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useToolStore.getState().tool).toBe('select');
    expect(save).not.toHaveBeenCalled();
  });
});
