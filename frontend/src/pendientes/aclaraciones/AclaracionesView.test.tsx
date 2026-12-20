import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SEED } from '../../api/mock';
import { paths } from '../../app/paths';
import { metersToInches } from '../../conditions/dimensions';
import { resetConditionsStore } from '../../conditions/store';
import { priceKey, setPriceStore } from '../../itemizado/prices';
import { formatQuantity } from '../../lib/quantities';
import { chooseFromMenu } from '../../test/menus';
import { renderApp } from '../../test/utils';
import { pendientesKey, setPendientesStore } from '../store';
import { setAclaracionesStore, aclaracionesKey } from './store';
import { EJEMPLO_ACLARACIONES, EJEMPLO_CONSULTA, seedAclaracionesEjemplo } from './ejemplo';

const PROJECT = MOCK_SEED.buildingProjectId;
const { losa, tabique } = MOCK_SEED.buildingConditionIds;
const VIEW = `${paths.pendientes(PROJECT)}?vista=aclaraciones`;

beforeEach(() => {
  localStorage.clear();
  setPendientesStore(null);
  setAclaracionesStore(null);
  setPriceStore(null);
  resetConditionsStore();
});
afterEach(() => vi.restoreAllMocks());

function setPrices(prices: Record<string, number>) {
  localStorage.setItem(`gw:prices:${PROJECT}`, JSON.stringify({ prices, currency: 'CLP' }));
}

async function open(path = VIEW) {
  const view = renderApp(path);
  const user = userEvent.setup();
  await screen.findByRole('group', { name: 'Vista de pendientes' });
  return { ...view, user };
}

const cardOf = (reference: string) => {
  const found = screen.getAllByRole('listitem').find((item) => within(item).queryByRole('heading', { name: `Aclaración N.º ${reference}` }));
  if (!found) throw new Error(`no aclaración ${reference}`);
  return found;
};

/** Registers «Aclaración N.º 14»: the slab goes from its thickness today to 18 cm. */
async function registerSlab(user: ReturnType<typeof userEvent.setup>, reference = '14') {
  await user.click(screen.getByRole('button', { name: 'Registrar aclaración' }));
  const form = await screen.findByRole('form', { name: 'Registrar aclaración' });
  await user.type(within(form).getByLabelText('Número o referencia'), reference);
  await user.click(within(form).getByRole('radio', { name: 'Otro proponente' }));
  await user.type(within(form).getByLabelText('Texto de la respuesta'), 'La losa es de 18 cm.');
  await user.click(within(form).getByRole('button', { name: 'Agregar partida' }));
  const row = within(form).getByRole('group', { name: 'Partida afectada 1' });
  await user.selectOptions(await within(row).findByLabelText('Partida'), losa);
  await user.type(within(row).getByLabelText('Valor nuevo'), '0,18');
  await user.click(within(screen.getByRole('dialog', { name: 'Registrar aclaración' })).getByRole('button', { name: 'Guardar aclaración' }));
  return screen.findByRole('heading', { name: `Aclaración N.º ${reference}` });
}

describe('Aclaraciones inside Pendientes', () => {
  it('is a selector inside the tab, not a new tab, and Consultas is the default', async () => {
    renderApp(paths.pendientes(PROJECT));
    const selector = await screen.findByRole('group', { name: 'Vista de pendientes' });
    expect(within(selector).getByRole('button', { name: 'Consultas' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(selector).getByRole('button', { name: 'Aclaraciones' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Registrar aclaración' })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(within(selector).getByRole('button', { name: 'Aclaraciones' }));
    expect(await screen.findByRole('button', { name: 'Registrar aclaración' })).toBeInTheDocument();
    expect(screen.queryByText('No hay aclaraciones.')).not.toBeInTheDocument();
    expect(screen.getByText('Todavía no hay aclaraciones.')).toBeInTheDocument();
    // The tabs are the ones of before.
    const tabs = screen.getByRole('navigation', { name: 'Secciones del proyecto' });
    expect(within(tabs).queryByRole('link', { name: /aclaraci/i })).not.toBeInTheDocument();
  });

  it('registers an aclaración and shows before and after: m² the same, m³ up, cost of the volume', async () => {
    const { client, user } = await open();
    const [totals, conditions] = await Promise.all([client.listQuantities(PROJECT), client.listConditions(PROJECT)]);
    const slab = conditions.find((condition) => condition.id === losa)!;
    const area = totals.find((item) => item.condition_id === losa && item.qkey === 'areaBackouts.SM')!.total!;
    const volume = totals.find((item) => item.condition_id === losa && item.qkey === 'volume.M3')!.total!;
    const to = metersToInches(0.18);
    const expectedVolume = volume * (to / slab.height_in!);
    setPrices({ [priceKey(losa, 'volume.M3')]: 145000 });

    await registerSlab(user);
    const card = cardOf('14');
    expect(within(card).getByText('Otro proponente')).toBeInTheDocument();
    expect(within(card).getByText('La losa es de 18 cm.')).toBeInTheDocument();
    expect(within(card).getByText('Espesor: 0,15 m a 0,18 m')).toBeInTheDocument();

    const table = await within(card).findByRole('table');
    const areaRow = within(table).getByRole('row', { name: /Área \(descuenta huecos\)/ });
    // The m² do not change: the same number before and after, no difference, and no price for them.
    expect(within(areaRow).getAllByText(formatQuantity(area, 'SM'))).toHaveLength(2);
    expect(within(areaRow).getByText('Sin precio')).toBeInTheDocument();

    const volumeRow = within(table).getByRole('row', { name: /Volumen/ });
    expect(within(volumeRow).getByText(formatQuantity(volume, 'M3'))).toBeInTheDocument();
    expect(within(volumeRow).getByText(formatQuantity(expectedVolume, 'M3'))).toBeInTheDocument();
    // About 20 %: the slab is stored with 3 decimals of an inch, so it is not exactly 1,2.
    expect(within(volumeRow).getByText(/\+20 %|\+19,9 %/)).toBeInTheDocument();
    const costDelta = (Math.round(expectedVolume * 100) / 100 - Math.round(volume * 100) / 100) * 145000;
    expect(within(volumeRow).getByText(new RegExp(`^\\+\\$${Math.round(costDelta).toLocaleString('es-CL')}$`))).toBeInTheDocument();

    // The history line and the note of the tab.
    expect(within(card).getByText('Efecto en el costo directo').nextSibling).toHaveTextContent(/^\+\$/);
    expect(screen.getByText(/^1 aclaración, \+\$/)).toBeInTheDocument();
  });

  it('says «Sin precio» for the volume when there is no price at all', async () => {
    const { user } = await open();
    await registerSlab(user);
    const card = cardOf('14');
    const table = await within(card).findByRole('table');
    expect(within(within(table).getByRole('row', { name: /Volumen/ })).getByText('Sin precio')).toBeInTheDocument();
    expect(within(card).getByText('Efecto en el costo directo').nextSibling).toHaveTextContent('Sin precio');
    expect(screen.getByText('1 aclaración')).toBeInTheDocument();
  });

  it('applies the change only after a confirmation in line, and the prediction matches what the backend measures', async () => {
    const { client, user } = await open();
    const before = await client.listQuantities(PROJECT);
    const volume = before.find((item) => item.condition_id === losa && item.qkey === 'volume.M3')!.total!;
    await registerSlab(user);
    const card = cardOf('14');
    await within(card).findByRole('table');
    const predicted = within(within(card).getByRole('row', { name: /Volumen/ })).getAllByRole('cell')[1].textContent;

    await user.click(within(card).getByRole('button', { name: 'Aplicar cambio' }));
    const dialog = within(card).getByRole('alertdialog', { name: 'Aplicar cambio' });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    // Nothing changed yet.
    expect((await client.listConditions(PROJECT)).find((c) => c.id === losa)!.height_in).toBeCloseTo(5.906, 3);

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(within(card).queryByRole('alertdialog')).not.toBeInTheDocument();
    expect((await client.listConditions(PROJECT)).find((c) => c.id === losa)!.height_in).toBeCloseTo(5.906, 3);

    await user.click(within(card).getByRole('button', { name: 'Aplicar cambio' }));
    await user.click(within(within(card).getByRole('alertdialog')).getByRole('button', { name: 'Aplicar cambio' }));

    const marker = await within(card).findByRole('link', { name: 'Cambió por la aclaración N.º 14' });
    expect(marker.getAttribute('href')).toMatch(new RegExp('^' + paths.pendientes(PROJECT) + '\\?vista=aclaraciones&aclaracion='));
    expect((await client.listConditions(PROJECT)).find((c) => c.id === losa)!.height_in).toBeCloseTo(metersToInches(0.18), 4);

    // What the backend now measures is what the table predicted, and the "before" is still the old one.
    const after = (await client.listQuantities(PROJECT)).find((item) => item.condition_id === losa && item.qkey === 'volume.M3')!.total!;
    expect(formatQuantity(after, 'M3')).toBe(predicted);
    const row = within(within(card).getByRole('table')).getByRole('row', { name: /Volumen/ });
    expect(within(row).getByText(formatQuantity(volume, 'M3'))).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Aplicar cambio' })).not.toBeInTheDocument();
  });

  it('keeps the change unapplied and says so when the backend refuses it', async () => {
    const { client, user } = await open();
    await registerSlab(user);
    const card = cardOf('14');
    await within(card).findByRole('table');
    vi.spyOn(client, 'updateCondition').mockRejectedValue(new Error('boom'));
    await user.click(within(card).getByRole('button', { name: 'Aplicar cambio' }));
    await user.click(within(within(card).getByRole('alertdialog')).getByRole('button', { name: 'Aplicar cambio' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('No se pudo aplicar el cambio.');
    expect(within(card).queryByRole('link', { name: /Cambió por/ })).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Aplicar cambio' })).toBeEnabled();
  });

  it('asks for what is missing before saving', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Registrar aclaración' }));
    const form = await screen.findByRole('form', { name: 'Registrar aclaración' });
    await user.click(within(form).getByRole('button', { name: 'Agregar partida' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Registrar aclaración' })).getByRole('button', { name: 'Guardar aclaración' }));
    expect(within(form).getByText('Escribe el número o la referencia de la respuesta.')).toBeInTheDocument();
    expect(within(form).getByText('Pega el texto de la respuesta.')).toBeInTheDocument();
    expect(within(form).getByText('Elige una partida.')).toBeInTheDocument();
    expect(within(form).getByLabelText('Número o referencia')).toHaveFocus();
    // Nothing was saved: the head counts no aclaración.
    expect(screen.queryByText(/^1 aclaración/)).not.toBeInTheDocument();
  });

  it('does not accept the same reference twice', async () => {
    const { user } = await open();
    await registerSlab(user);
    await user.click(screen.getByRole('button', { name: 'Registrar aclaración' }));
    const form = await screen.findByRole('form', { name: 'Registrar aclaración' });
    await user.type(within(form).getByLabelText('Número o referencia'), '14');
    await user.type(within(form).getByLabelText('Texto de la respuesta'), 'Otra vez.');
    await user.click(within(screen.getByRole('dialog', { name: 'Registrar aclaración' })).getByRole('button', { name: 'Guardar aclaración' }));
    expect(within(form).getByText('Ya registraste una aclaración con esa referencia.')).toBeInTheDocument();
  });

  it('leaves a note «Revisar medición» that has no cost and can be marked as reviewed', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Registrar aclaración' }));
    const form = await screen.findByRole('form', { name: 'Registrar aclaración' });
    await user.type(within(form).getByLabelText('Número o referencia'), 'Circular 3');
    await user.type(within(form).getByLabelText('Texto de la respuesta'), 'Cambia el trazado de los tabiques.');
    await user.click(within(form).getByRole('button', { name: 'Agregar partida' }));
    const row = within(form).getByRole('group', { name: 'Partida afectada 1' });
    await user.selectOptions(await within(row).findByLabelText('Partida'), tabique);
    await user.selectOptions(within(row).getByLabelText('Qué cambia'), 'Revisar medición');
    await user.click(within(screen.getByRole('dialog', { name: 'Registrar aclaración' })).getByRole('button', { name: 'Guardar aclaración' }));

    const heading = await screen.findByRole('heading', { name: 'Aclaración Circular 3' });
    const card = heading.closest('li')!;
    expect(within(card).getByText('Revisar medición')).toBeInTheDocument();
    expect(within(card).queryByRole('table')).not.toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Aplicar cambio' })).not.toBeInTheDocument();
    await chooseFromMenu(user, 'Más acciones de Tabique e=10 cm', 'Marcar revisada', card);
    expect(within(card).getByText(/^Medición revisada el/)).toBeInTheDocument();
  });

  it('asks before deleting an aclaración, and keeps it on cancel', async () => {
    const { user } = await open();
    await registerSlab(user);
    const card = cardOf('14');
    await chooseFromMenu(user, 'Más acciones de la aclaración N.º 14', 'Borrar', card);
    const dialog = within(card).getByRole('alertdialog', { name: 'Borrar aclaración' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('heading', { name: 'Aclaración N.º 14' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Más acciones de la aclaración N.º 14' })).toHaveFocus();

    await chooseFromMenu(user, 'Más acciones de la aclaración N.º 14', 'Borrar', card);
    await user.click(within(within(card).getByRole('alertdialog')).getByRole('button', { name: 'Borrar aclaración' }));
    expect(screen.queryByRole('heading', { name: 'Aclaración N.º 14' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(aclaracionesKey(PROJECT))!)).toEqual({ items: [] });
  });
});

describe('the sample of the simulated building', () => {
  it('shows both aclaraciones, newest first, with the origin, the partidas and the total effect', async () => {
    seedAclaracionesEjemplo(localStorage);
    await open();
    const items = await screen.findAllByRole('listitem', {}, { timeout: 3000 });
    const headings = items.flatMap((item) => within(item).queryAllByRole('heading', { level: 2 })).map((h) => h.textContent);
    expect(headings).toEqual(['Aclaración N.º 12', 'Aclaración N.º 9']);

    const own = cardOf('12');
    expect(within(own).getByText('Consulta propia')).toBeInTheDocument();
    expect(within(own).getByText('Respondida')).toBeInTheDocument();
    expect(within(own).getByText('Alto: 2,4 m a 2,5 m')).toBeInTheDocument();
    const other = cardOf('9');
    expect(within(other).getByText('Otro proponente')).toBeInTheDocument();
    expect(within(other).getByText('Espesor: 0,15 m a 0,18 m')).toBeInTheDocument();
    expect(within(other).getByText('Partidas afectadas').nextSibling).toHaveTextContent('Losa e=15 cm');
    await waitFor(() => expect(screen.getByText(/^2 aclaraciones, \+\$[\d.]+$/)).toBeInTheDocument());
  });

  it('closes the own consulta as «Respondida» with the reference, and the answer links back to the aclaración', async () => {
    seedAclaracionesEjemplo(localStorage);
    const { user } = await open(paths.pendientes(PROJECT));
    await screen.findByText(/^No hay pendientes:/, {}, { timeout: 3000 }).catch(() => undefined);
    await user.click(await screen.findByRole('button', { name: /Resueltos/ }));
    const resolved = await screen.findByRole('list', { name: 'Pendientes resueltos' });
    const item = within(resolved).getByRole('listitem');
    expect(within(item).getByText('Respondida', { selector: '.gw-badge' })).toBeInTheDocument();
    expect(within(item).getByText(EJEMPLO_CONSULTA.text)).toBeInTheDocument();
    const link = within(item).getByRole('link', { name: 'Respondida por la aclaración N.º 12' });
    expect(link).toHaveAttribute('href', paths.aclaracion(PROJECT, 'acl:ejemplo-12'));
    // It cannot be reopened with a click: the answer closed it.
    expect(within(item).queryByRole('button', { name: 'Reabrir' })).not.toBeInTheDocument();
  });

  it('opens at the aclaración of the link and marks the partida of the editor after applying', async () => {
    seedAclaracionesEjemplo(localStorage);
    const { user, client } = await open(paths.aclaracion(PROJECT, 'acl:ejemplo-9'));
    const card = cardOf('9');
    expect(card).toHaveClass('is-focus');
    await within(card).findByRole('table');
    await user.click(within(card).getByRole('button', { name: 'Aplicar cambio' }));
    await user.click(within(within(card).getByRole('alertdialog')).getByRole('button', { name: 'Aplicar cambio' }));
    await within(card).findByRole('link', { name: 'Cambió por la aclaración N.º 9' });

    const saved = JSON.parse(localStorage.getItem(aclaracionesKey(PROJECT))!) as { items: { id: string; links: { applied: unknown }[] }[] };
    expect(saved.items.find((item) => item.id === 'acl:ejemplo-9')!.links[0].applied).not.toBeNull();
    expect(saved.items.find((item) => item.id === 'acl:ejemplo-12')!.links[0].applied).toBeNull();
    expect((await client.listConditions(PROJECT)).find((c) => c.id === losa)!.height_in).toBeCloseTo(metersToInches(0.18), 4);
  });
});

describe('seedAclaracionesEjemplo', () => {
  it('writes the sample only where nothing is saved, and never over what the person has', () => {
    seedAclaracionesEjemplo(localStorage);
    expect(JSON.parse(localStorage.getItem(aclaracionesKey(PROJECT))!).items).toHaveLength(EJEMPLO_ACLARACIONES.length);
    expect(JSON.parse(localStorage.getItem(pendientesKey(PROJECT))!).custom).toEqual([EJEMPLO_CONSULTA]);

    localStorage.setItem(aclaracionesKey(PROJECT), JSON.stringify({ items: [] }));
    seedAclaracionesEjemplo(localStorage);
    expect(JSON.parse(localStorage.getItem(aclaracionesKey(PROJECT))!)).toEqual({ items: [] });
  });

});
