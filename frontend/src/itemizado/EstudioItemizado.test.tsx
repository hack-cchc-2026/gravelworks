import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ItemOut } from '../api/estudio';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';

const PROJECT = MOCK_SEED.projectId;

/** A seeded client whose partida 1.2 is measured, approved, included and priced at 0,5 UF/ml by the server. */
async function clientWithPricedFence() {
  const client = createMockClient({ seed: true, delayMs: 0 });
  const fence = (await client.estudio.listItems(PROJECT)).find((entry) => entry.code === '1.2') as ItemOut;
  const measured = await client.estudio.reviewQuantity(PROJECT, fence.id, {
    version: 1,
    reason: 'Medido',
    reviewer: 'Ana',
    status: 'cubicado',
    scope: 'Todo el deslinde',
    quantity: '150',
    inputs: [{ name: 'largo', value: '150', unit: 'ml', method: 'documentado', evidence: { document: 'ARQ-01.dxf', locator: 'Deslinde', detail: 'x' } }],
  });
  const decided = await client.estudio.decide(PROJECT, fence.id, { version: measured.review.version, reason: 'ok', reviewer: 'Ana', approval: 'aprobado', inclusion: 'incluido' });
  const [price] = await client.propuesta.importPrices([
    { reference: 'licitacion|1.2', description: 'Cierro', unit: 'ml', currency: 'UF', amount: '0.5', source: { document: 'esperado.xlsx', locator: 'Presupuesto!E8', detail: 'x' } },
  ]);
  await client.propuesta.saveBudget(PROJECT, {
    version: 0,
    currency: 'UF',
    notes: [],
    selections: [{ item_id: fence.id, item_version: decided.review.version, price_id: price.id, reviewer: 'Ana', specification: 'x', inclusions: 'x', cost_basis: 'x' }],
  });
  return client;
}

const rowOf = (code: string) => screen.getByRole('cell', { name: code }).closest('tr') as HTMLTableRowElement;

describe('Itemizado of a tender (study budget from the backend)', () => {
  it('shows every partida of the study with the unit price, subtotal and totals the server computed', async () => {
    const client = await clientWithPricedFence();
    const count = (await client.estudio.listItems(PROJECT)).length;
    renderApp(paths.itemizado(PROJECT), { client });
    await screen.findByRole('cell', { name: '1.2' });
    const fence = rowOf('1.2');
    expect(fence).toHaveTextContent('150');
    expect(fence).toHaveTextContent('0,50 UF');
    expect(fence).toHaveTextContent('75,00 UF');
    expect(screen.getByText(new RegExp(`1 de ${count} partidas valorizadas`))).toBeInTheDocument();
    const direct = screen.getByRole('rowheader', { name: 'Costo directo' }).closest('tr') as HTMLTableRowElement;
    expect(within(direct).getByText('75,00 UF')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: /Gastos generales \(20 %\)/ })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Total con IVA' })).toBeInTheDocument();
  });

  it('says why a partida with a quantity has no subtotal, with the text of the client and not of the server', async () => {
    const client = await clientWithPricedFence();
    const items = await client.estudio.listItems(PROJECT);
    const other = items.find((entry) => entry.code !== '1.2' && entry.review.quantity !== null);
    renderApp(paths.itemizado(PROJECT), { client });
    await screen.findByRole('cell', { name: '1.2' });
    if (other) expect(rowOf(other.code)).toHaveTextContent(/Falta|Fuera de la oferta/);
    // Never the server text of `issue`.
    expect(screen.queryByText(/requiere aprobación profesional/)).not.toBeInTheDocument();
  });
});
