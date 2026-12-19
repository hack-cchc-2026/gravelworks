import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import { ApiError } from '../api/errors';
import { createMockClient, MOCK_SEED } from '../api/mock';
import type { ConditionKind } from '../api/types';
import { paths } from '../app/paths';
import { METRIC_DEFAULT_QUANTITY } from '../domain/quantityMatrix';
import { formatQuantity } from '../lib/quantities';
import { chooseFromMenu, openMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { resetConditionsStore, useConditionsStore } from './store';

// The plan is another feature (Konva); these tests are about the left panel only.
vi.mock('../editor/PlanViewer', () => ({ PlanViewer: () => null }));

beforeEach(() => resetConditionsStore());

/** Opens the editor of a sheet of the sample project (sheet 1 has a scale and shapes, sheet 2 has neither). */
async function openSheet(options: { client?: ApiClient; sheet?: number; prepare?: (client: ApiClient, pageId: string) => Promise<unknown> } = {}) {
  const client = options.client ?? createMockClient({ seed: true });
  const project = await client.getProject(MOCK_SEED.projectId);
  const pages = await client.listPages(project.id);
  const page = pages[options.sheet ?? 0];
  await options.prepare?.(client, page.id);
  const view = renderApp(paths.page(project.id, page.id), { client });
  const list = () => screen.findByRole('list', { name: 'Partidas del proyecto' });
  return { ...view, client, project, page, list, user: userEvent.setup() };
}

/** The button of a row: selecting it makes the condition active. */
function rowButton(name: string) {
  return screen.getByRole('button', { name: new RegExp(`^(Lineal|Área|Conteo): ${name}`) });
}

function deferred() {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { gate, open };
}

describe('conditions panel: list', () => {
  it('lists the conditions of the project with the quantities of the open sheet', async () => {
    const { client, page, list } = await openSheet();
    const rows = within(await list()).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Muro perimetral');
    expect(rows[1]).toHaveTextContent('Radier');
    expect(rows[2]).toHaveTextContent('Luminarias');

    const { measurements } = await client.getTakeoff(page.id);
    const length = measurements.find((m) => m.qkey === 'lineLength.LM');
    expect(length?.value).toBeGreaterThan(0);
    const chip = await within(rows[0]).findByTitle(`Largo: ${formatQuantity(length!.value, 'LM')}`);
    expect(chip).toHaveTextContent(/\d,\d\d m$/);
    expect(within(rows[2]).getByTitle('Cantidad: 5 un')).toBeInTheDocument();
  });

  it('shows «—» with the reason when a quantity was not measured, and still shows the counts', async () => {
    const { list } = await openSheet({ prepare: (client, pageId) => client.clearPageScale(pageId) });
    const rows = within(await list()).getAllByRole('listitem');

    const notMeasured = await within(rows[0]).findByTitle('Largo: Falta fijar la escala');
    expect(notMeasured).toHaveTextContent(/^—$/);
    expect(rowButton('Muro perimetral')).toHaveAccessibleName(/Largo: Falta fijar la escala/);
    expect(within(rows[2]).getByTitle('Cantidad: 5 un')).toHaveTextContent('5 un');
  });

  it('explains a missing dimension', async () => {
    const { list } = await openSheet({
      prepare: async (client) => {
        const project = await client.getProject(MOCK_SEED.projectId);
        const conditions = await client.listConditions(project.id);
        await client.updateCondition(conditions[1].id, { height_in: null });
      },
    });
    const rows = within(await list()).getAllByRole('listitem');
    expect(await within(rows[1]).findByTitle('Volumen: Falta una dimensión')).toHaveTextContent('—');
  });

  it('shows an empty state with a way to create the first condition', async () => {
    const { user } = await openSheet({
      prepare: async (client) => {
        const project = await client.getProject(MOCK_SEED.projectId);
        for (const condition of await client.listConditions(project.id)) await client.deleteCondition(condition.id);
      },
    });
    expect(await screen.findByRole('heading', { name: 'Todavía no hay partidas' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    expect(screen.getByRole('form', { name: 'Nueva partida' })).toBeInTheDocument();
  });

  it('makes a condition active when its row is clicked, and clicking it again changes nothing', async () => {
    const { client, project, list, user } = await openSheet();
    await list();
    const conditions = await client.listConditions(project.id);
    expect(useConditionsStore.getState().activeConditionId).toBeNull();

    await user.click(rowButton('Radier'));
    expect(useConditionsStore.getState().activeConditionId).toBe(conditions[1].id);
    expect(rowButton('Radier')).toHaveAttribute('aria-pressed', 'true');
    expect(rowButton('Muro perimetral')).toHaveAttribute('aria-pressed', 'false');

    let changes = 0;
    const unsubscribe = useConditionsStore.subscribe(() => {
      changes += 1;
    });
    await user.click(rowButton('Radier'));
    expect(changes).toBe(0);
    expect(useConditionsStore.getState().activeConditionId).toBe(conditions[1].id);

    await user.click(rowButton('Luminarias'));
    unsubscribe();
    expect(changes).toBe(1);
    expect(useConditionsStore.getState().activeConditionId).toBe(conditions[2].id);
  });
});

describe('conditions panel: create', () => {
  it.each<[ConditionKind, string]>([
    ['linear', 'Lineal'],
    ['area', 'Área'],
    ['count', 'Conteo'],
  ])('creates a %s condition with the metric quantity of its kind', async (kind, kindLabel) => {
    const { client, project, list, user } = await openSheet();
    const createCondition = vi.spyOn(client, 'createCondition');
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    const form = screen.getByRole('form', { name: 'Nueva partida' });
    const submit = within(form).getByRole('button', { name: 'Crear partida' });
    expect(within(form).getByLabelText('Nombre')).toHaveFocus();
    expect(submit).toBeDisabled();

    await user.type(within(form).getByLabelText('Nombre'), 'Partida nueva');
    await user.click(within(form).getByRole('radio', { name: kindLabel }));
    await user.click(within(form).getByRole('radio', { name: 'Color #5255D5' }));
    await user.type(within(form).getByLabelText('Notas'), 'Revisar con obra');
    await user.click(submit);

    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
    expect(createCondition).toHaveBeenCalledWith(
      project.id,
      expect.objectContaining({
        name: 'Partida nueva',
        kind,
        color: '#5255D5',
        quantities: [METRIC_DEFAULT_QUANTITY[kind]],
        notes: 'Revisar con obra',
      }),
    );
    // The new condition is the one armed for measuring.
    expect(rowButton('Partida nueva')).toHaveAttribute('aria-pressed', 'true');
  });

  it('preselects the colour of the palette by how many conditions exist', async () => {
    const { list, user } = await openSheet();
    await list();
    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    // Three conditions exist: the fourth colour.
    expect(screen.getByRole('radio', { name: 'Color #5255D5' })).toBeChecked();
    expect(screen.getAllByRole('radio', { name: /^Color #/ })).toHaveLength(20);
  });

  it('converts metres to inches', async () => {
    const { client, list, user } = await openSheet();
    const createCondition = vi.spyOn(client, 'createCondition');
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Tabique');
    await user.type(screen.getByLabelText('Alto'), '2,5');
    await user.type(screen.getByLabelText('Espesor'), '0.1');
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));

    await waitFor(() => expect(createCondition).toHaveBeenCalled());
    const input = createCondition.mock.calls[0][1];
    expect(input.height_in).toBeCloseTo(98.4252, 4);
    expect(input.width_in).toBeCloseTo(3.937, 3);
    expect(input.depth_in).toBeNull();
    expect(input.slope_pct).toBe(0);
  });

  it('sends 1 ft 6 in as 18 inches and shows it back as 1 ft 6 in', async () => {
    const { client, list, user } = await openSheet();
    const createCondition = vi.spyOn(client, 'createCondition');
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Zócalo');
    await user.click(screen.getByRole('radio', { name: 'Pies y pulgadas' }));
    await user.type(screen.getByLabelText('Alto: pies'), '1');
    await user.type(screen.getByLabelText('Alto: pulgadas'), '6');
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));

    await waitFor(() => expect(createCondition).toHaveBeenCalled());
    expect(createCondition.mock.calls[0][1].height_in).toBe(18);

    await screen.findByRole('button', { name: 'Más acciones de Zócalo' });
    await chooseFromMenu(user, 'Más acciones de Zócalo', 'Editar');
    expect(screen.getByLabelText('Alto: pies')).toHaveValue('1');
    expect(screen.getByLabelText('Alto: pulgadas')).toHaveValue('6');

    // The same stored value, read in metres.
    await user.click(screen.getByRole('radio', { name: 'Metros' }));
    expect(screen.getByLabelText('Alto')).toHaveValue('0,457');
  });

  it('keeps what was typed and explains a repeated name of the same kind', async () => {
    const { client, list, user } = await openSheet();
    const createCondition = vi.spyOn(client, 'createCondition');
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Muro perimetral');
    await user.type(screen.getByLabelText('Alto'), '2,4');
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ya existe una partida de tipo lineal con ese nombre');
    expect(alert).not.toHaveTextContent('A condition with that name');
    expect(screen.getByRole('form', { name: 'Nueva partida' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Muro perimetral');
    expect(screen.getByLabelText('Alto')).toHaveValue('2,4');

    // The same name with another kind is allowed.
    await user.click(screen.getByRole('radio', { name: 'Área' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
    expect(createCondition).toHaveBeenCalledTimes(2);
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(4);
  });

  it('shows a readable message when saving fails, and never the text of the backend', async () => {
    const { client, list, user } = await openSheet();
    vi.spyOn(client, 'createCondition').mockRejectedValueOnce(new ApiError(422, 'invalid_quantities', 'Invalid quantity matrix'));
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Solera');
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No se pudo guardar la partida');
    expect(alert).not.toHaveTextContent('Invalid quantity matrix');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Solera');
  });

  it('says «Creando» while it saves', async () => {
    const { client, list, user } = await openSheet();
    const { gate, open } = deferred();
    const createCondition = client.createCondition;
    vi.spyOn(client, 'createCondition').mockImplementation(async (projectId, input) => {
      await gate;
      return createCondition(projectId, input);
    });
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Solera');
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));
    expect(await screen.findByRole('button', { name: 'Creando' })).toBeDisabled();
    open();
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
  });
});

describe('conditions panel: quantities of the editor', () => {
  it('offers up to three quantities, with the units of the matrix only', async () => {
    const { client, list, user } = await openSheet();
    const createCondition = vi.spyOn(client, 'createCondition');
    await list();
    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Viga');

    const unitsOf = (label: string) => within(screen.getByLabelText(label)).getAllByRole('option').map((o) => o.textContent);
    expect(screen.getByLabelText('Cantidad 1')).toHaveValue('lineLength');
    expect(unitsOf('Unidad de la cantidad 1')).toEqual(['m', 'ft', 'in']);
    expect(screen.getByRole('button', { name: 'Quitar la cantidad 1' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Agregar cantidad' }));
    await user.click(screen.getByRole('button', { name: 'Agregar cantidad' }));
    expect(screen.queryByRole('button', { name: 'Agregar cantidad' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Cantidad 3'), 'volume');
    expect(unitsOf('Unidad de la cantidad 3')).toEqual(['m³', 'yd³']);
    await user.selectOptions(screen.getByLabelText('Unidad de la cantidad 3'), 'CY');

    // A volume without its dimensions warns, and does not block saving.
    const warning = screen.getByRole('alert');
    expect(warning).toHaveTextContent('ingresa un valor mayor que cero en: Espesor y Alto');
    await user.type(screen.getByLabelText('Espesor'), '0,2');
    expect(screen.getByRole('alert')).toHaveTextContent('mayor que cero en: Alto.');

    await user.click(screen.getByRole('button', { name: 'Crear partida' }));
    await waitFor(() => expect(createCondition).toHaveBeenCalled());
    expect(createCondition.mock.calls[0][1].quantities).toEqual([
      { type: 'lineLength', uom: 'LM' },
      { type: 'surfaceAreaSingleSide', uom: 'SM' },
      { type: 'volume', uom: 'CY' },
    ]);
  });

  it('does not offer the perimeters of an area with a slope, and blocks one chosen before', async () => {
    const { client, list, user } = await openSheet();
    const createCondition = vi.spyOn(client, 'createCondition');
    await list();
    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Rampa');
    await user.click(screen.getByRole('radio', { name: 'Área' }));

    const typesOf = (label: string) => within(screen.getByLabelText(label)).getAllByRole('option').map((o) => o.textContent);
    expect(typesOf('Cantidad 1')).toContain('Perímetro (con huecos)');
    await user.click(screen.getByRole('button', { name: 'Agregar cantidad' }));
    await user.selectOptions(screen.getByLabelText('Cantidad 2'), 'areaPerimeter');

    await user.type(screen.getByLabelText('Pendiente'), '8');
    expect(typesOf('Cantidad 1')).not.toContain('Perímetro (con huecos)');
    expect(typesOf('Cantidad 1')).not.toContain('Perímetro (sin huecos)');
    expect(screen.getByText(/El perímetro no se mide con pendiente/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear partida' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Quitar la cantidad 2' }));
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));
    await waitFor(() => expect(createCondition).toHaveBeenCalled());
    expect(createCondition.mock.calls[0][1]).toMatchObject({
      kind: 'area',
      slope_pct: 8,
      quantities: [{ type: 'areaNoBackouts', uom: 'SM' }],
    });
  });
});

describe('conditions panel: edit and delete', () => {
  it('edits a condition sending only what changed, and refreshes its quantities', async () => {
    const { client, project, list, user } = await openSheet();
    const updateCondition = vi.spyOn(client, 'updateCondition');
    await list();
    const [muro] = await client.listConditions(project.id);

    await chooseFromMenu(user, 'Más acciones de Muro perimetral', 'Editar');
    const form = screen.getByRole('form', { name: 'Editar partida' });
    expect(within(form).getByLabelText('Nombre')).toHaveValue('Muro perimetral');
    expect(within(form).getByLabelText('Alto')).toHaveValue('2,4');
    // The kind is fixed after creating.
    expect(within(form).queryByRole('radio', { name: 'Área' })).not.toBeInTheDocument();
    // Its colour is offered and stays selected, in the palette or not.
    expect(within(form).getByRole('radio', { name: `Color ${muro.color.toUpperCase()}` })).toBeChecked();

    await user.clear(within(form).getByLabelText('Nombre'));
    await user.type(within(form).getByLabelText('Nombre'), 'Muro norte');
    await user.selectOptions(within(form).getByLabelText('Unidad de la cantidad 2'), 'SF');
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
    expect(updateCondition).toHaveBeenCalledTimes(1);
    expect(updateCondition).toHaveBeenCalledWith(muro.id, {
      name: 'Muro norte',
      quantities: [
        { type: 'lineLength', uom: 'LM' },
        { type: 'surfaceAreaSingleSide', uom: 'SF' },
      ],
    });
    const row = rowButton('Muro norte');
    expect(await within(row).findByTitle(/^Superficie \(una cara\): [\d.]+ ft²$/)).toBeInTheDocument();
  });

  it('closes without a request when nothing changed', async () => {
    const { client, list, user } = await openSheet();
    const updateCondition = vi.spyOn(client, 'updateCondition');
    await list();
    await chooseFromMenu(user, 'Más acciones de Radier', 'Editar');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(updateCondition).not.toHaveBeenCalled();
  });

  it('explains a repeated name when renaming', async () => {
    const { list, user } = await openSheet({
      prepare: async (client) => {
        const project = await client.getProject(MOCK_SEED.projectId);
        await client.createCondition(project.id, { name: 'Tabique', kind: 'linear' });
      },
    });
    await list();
    await chooseFromMenu(user, 'Más acciones de Tabique', 'Editar');
    await user.clear(screen.getByLabelText('Nombre'));
    await user.type(screen.getByLabelText('Nombre'), 'muro perimetral');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una partida de tipo lineal con ese nombre');
    expect(screen.getByLabelText('Nombre')).toHaveValue('muro perimetral');
  });

  it('asks before deleting, says «Borrando…» and removes the row', async () => {
    const { client, project, list, user } = await openSheet();
    const { gate, open } = deferred();
    const deleteCondition = client.deleteCondition;
    const spy = vi.spyOn(client, 'deleteCondition').mockImplementation(async (conditionId) => {
      await gate;
      return deleteCondition(conditionId);
    });
    await list();
    const conditions = await client.listConditions(project.id);

    // It is the active one: deleting it must leave nothing armed.
    await user.click(rowButton('Luminarias'));
    expect(useConditionsStore.getState().activeConditionId).toBe(conditions[2].id);

    // Editar and Borrar live in the ⋮ of the row; Borrar is the danger one, and it still asks.
    const menu = await openMenu(user, 'Más acciones de Luminarias');
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Editar', 'Borrar']);
    expect(within(menu).getByRole('menuitem', { name: 'Borrar' })).toHaveClass('gw-menu__item--danger');
    await user.click(within(menu).getByRole('menuitem', { name: 'Borrar' }));
    const question = screen.getByRole('alertdialog', { name: 'Borrar partida' });
    expect(question).toHaveTextContent('¿Borrar «Luminarias»? También se borran sus mediciones en todas las hojas.');
    await user.click(within(question).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Más acciones de Luminarias' })).toHaveFocus();

    await chooseFromMenu(user, 'Más acciones de Luminarias', 'Borrar');
    await user.click(screen.getByRole('button', { name: 'Borrar partida' }));
    const busy = await screen.findByRole('status');
    expect(busy).toHaveTextContent('Borrando «Luminarias»');
    expect(busy).toHaveAttribute('aria-busy', 'true');

    open();
    await waitFor(() => expect(screen.queryByText(/Luminarias/)).not.toBeInTheDocument());
    expect(spy).toHaveBeenCalledWith(conditions[2].id);
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(2);
    expect(useConditionsStore.getState().activeConditionId).toBeNull();
  });

  it('keeps the row and explains when deleting fails', async () => {
    const { client, list, user } = await openSheet();
    vi.spyOn(client, 'deleteCondition').mockRejectedValueOnce(new ApiError(0, 'network_error', 'offline'));
    await list();
    await chooseFromMenu(user, 'Más acciones de Radier', 'Borrar');
    await user.click(screen.getByRole('button', { name: 'Borrar partida' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo borrar la partida');
    expect(rowButton('Radier')).toBeInTheDocument();
  });
});

describe('conditions panel: focus', () => {
  async function deleteRow(user: ReturnType<typeof userEvent.setup>, name: string) {
    await chooseFromMenu(user, `Más acciones de ${name}`, 'Borrar');
    await user.click(screen.getByRole('button', { name: 'Borrar partida' }));
    await waitFor(() => expect(screen.queryByText(new RegExp(name))).not.toBeInTheDocument());
  }

  it('moves to the next row after deleting, to the previous one if it was the last, and to «Nueva partida» if none is left', async () => {
    const { list, user } = await openSheet();
    await list();

    await deleteRow(user, 'Muro perimetral');
    expect(rowButton('Radier')).toHaveFocus();

    await deleteRow(user, 'Luminarias');
    expect(rowButton('Radier')).toHaveFocus();

    await deleteRow(user, 'Radier');
    expect(await screen.findByRole('heading', { name: 'Todavía no hay partidas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva partida' })).toHaveFocus();
  });

  it('does not take the focus away from where the person moved it while deleting', async () => {
    const { client, list, user } = await openSheet();
    const { gate, open } = deferred();
    const deleteCondition = client.deleteCondition;
    vi.spyOn(client, 'deleteCondition').mockImplementation(async (conditionId) => {
      await gate;
      return deleteCondition(conditionId);
    });
    await list();

    await chooseFromMenu(user, 'Más acciones de Radier', 'Borrar');
    await user.click(screen.getByRole('button', { name: 'Borrar partida' }));
    await screen.findByRole('status');
    screen.getByRole('button', { name: 'Más acciones de Muro perimetral' }).focus();
    open();
    await waitFor(() => expect(screen.queryByText(/Radier/)).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Más acciones de Muro perimetral' })).toHaveFocus();
  });

  it('returns to the «Editar» button of the row after saving or cancelling an edit', async () => {
    const { list, user } = await openSheet();
    await list();

    await chooseFromMenu(user, 'Más acciones de Radier', 'Editar');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Más acciones de Radier' })).toHaveFocus();

    await chooseFromMenu(user, 'Más acciones de Radier', 'Editar');
    await user.type(screen.getByLabelText('Nombre'), ' sur');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Más acciones de Radier sur' })).toHaveFocus();
  });

  it('goes to the new row after creating, and to «Nueva partida» after cancelling', async () => {
    const { list, user } = await openSheet();
    await list();
    // A small button (32 px) in the head of the panel, like every primary button inside a side panel.
    expect(screen.getByRole('button', { name: 'Nueva partida' })).toHaveClass('gw-btn--primary', 'gw-btn--sm');

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('button', { name: 'Nueva partida' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Solera');
    await user.click(screen.getByRole('button', { name: 'Crear partida' }));
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
    expect(rowButton('Solera')).toHaveFocus();
  });
});

describe('conditions panel: discarding changes', () => {
  it('closes at once when nothing was changed', async () => {
    const { list, user } = await openSheet();
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await chooseFromMenu(user, 'Más acciones de Radier', 'Editar');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('asks before discarding a new condition that was already filled in', async () => {
    const { client, list, user } = await openSheet();
    const createCondition = vi.spyOn(client, 'createCondition');
    await list();

    await user.click(screen.getByRole('button', { name: 'Nueva partida' }));
    await user.type(screen.getByLabelText('Nombre'), 'Solera');

    // Escape asks; «Seguir editando» goes back to the field, with what was typed.
    await user.keyboard('{Escape}');
    const question = screen.getByRole('alertdialog', { name: 'Descartar cambios' });
    expect(question).toHaveTextContent('¿Descartar los cambios?');
    expect(within(question).getByRole('button', { name: 'Seguir editando' })).toHaveFocus();
    await user.click(within(question).getByRole('button', { name: 'Seguir editando' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('Solera');
    expect(screen.getByLabelText('Nombre')).toHaveFocus();

    // «Cancelar» asks too; Escape on the question keeps editing.
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Nueva partida' })).toBeInTheDocument();

    // «Cerrar» asks too; «Descartar» closes without saving.
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await user.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(createCondition).not.toHaveBeenCalled();
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Nueva partida' })).toHaveFocus();
  });

  it('asks before discarding the changes of an edit', async () => {
    const { client, list, user } = await openSheet();
    const updateCondition = vi.spyOn(client, 'updateCondition');
    await list();

    await chooseFromMenu(user, 'Más acciones de Radier', 'Editar');
    await user.type(screen.getByLabelText('Espesor'), '5');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(updateCondition).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Más acciones de Radier' })).toHaveFocus();
  });
});
