import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PackageArchive, PackageDocument } from '../api/expediente';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';
import { itemizadoOf } from './csv';

const PROJECT = MOCK_SEED.projectId;

const doc = (path: string, over: Partial<PackageDocument> = {}): PackageDocument => ({
  id: path,
  path,
  byte_size: 1,
  suggested_category: 'itemizado',
  category: null,
  decision: 'confirmado',
  reason: null,
  source_file_id: null,
  ...over,
});
const archive = (...documents: PackageDocument[]): PackageArchive => ({ id: 'A', filename: 'licitacion.zip', sha256: 'x', byte_size: 1, created_at: '2026-12-20T00:00:00Z', documents });

describe('itemizadoOf', () => {
  it('is the name of the one confirmed .xlsx itemizado, as the backend keys the prices', () => {
    expect(itemizadoOf([archive(doc('Licitación/01_Presupuesto_B.xlsx'), doc('Planos/ARQ.pdf', { suggested_category: 'arquitectura' }))])).toBe('01_Presupuesto_B');
  });
  it('is null when there is none, it is not confirmed, or there are two', () => {
    expect(itemizadoOf([])).toBeNull();
    expect(itemizadoOf([archive(doc('a.xlsx', { decision: 'descartado' }))])).toBeNull();
    expect(itemizadoOf([archive(doc('a.xlsx'), doc('b.xlsx'))])).toBeNull();
  });
});

function clientWithTender() {
  const client = createMockClient({ seed: true, delayMs: 0 });
  client.expediente.listArchives = async () => [archive(doc('01_Presupuesto_B.xlsx'))];
  return client;
}

const csvFile = (text: string) => new File([text], 'pu.csv', { type: 'text/csv' });

describe('Unit prices from a CSV', () => {
  it('imports the good rows tied to the itemizado and shows what the backend assigned', async () => {
    const client = clientWithTender();
    const imported = vi.spyOn(client.propuesta, 'importPrices');
    client.propuesta.assignPrices = async () => ({ itemizado: '01_Presupuesto_B', asignadas: 1, sin_precio: ['4.11'], sin_cantidad: [], unidad_distinta: [] });
    renderApp(paths.precios(PROJECT), { client });
    expect(await screen.findByText('01_Presupuesto_B')).toBeInTheDocument();

    await userEvent.upload(screen.getByLabelText('Elegir CSV'), csvFile('codigo;descripcion;unidad;pu\n1.2;Cierro;ml;0,5\n1.3;Malo;ml;x\n'));
    expect(await screen.findByText('1 precio listo')).toBeInTheDocument();
    expect(screen.getByText('1 línea con problemas')).toBeInTheDocument();
    expect(screen.getByText(/Línea 3: El PU no es un número/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Precios del CSV' })).toHaveTextContent('0,50 UF');

    await userEvent.click(screen.getByRole('button', { name: 'Cargar 1 precio' }));
    expect(await screen.findByText('1 precio cargado')).toBeInTheDocument();
    expect(screen.getByText('1 de 2 partidas con precio')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Partidas con precio' })).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText('1 sin precio en el CSV')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el itemizado' })).toBeInTheDocument();
    expect(imported).toHaveBeenCalledWith([expect.objectContaining({ reference: '01_Presupuesto_B|1.2', amount: '0.5', unit: 'ml' })]);
  });

  it('says so when the backend does not assign prices on its own yet', async () => {
    const client = clientWithTender();
    renderApp(paths.precios(PROJECT), { client });
    await userEvent.upload(await screen.findByLabelText('Elegir CSV'), csvFile('codigo,descripcion,unidad,pu\n1.2,Cierro,ml,0.5\n'));
    await userEvent.click(await screen.findByRole('button', { name: 'Cargar 1 precio' }));
    expect(await screen.findByText(/todavía no asigna los precios solo/)).toBeInTheDocument();
  });

  it('tells that the partidas still without quantity take their price when the cubicación finishes', async () => {
    const client = clientWithTender();
    client.propuesta.assignPrices = async () => ({ itemizado: '01_Presupuesto_B', asignadas: 0, sin_precio: [], sin_cantidad: ['1.2'], unidad_distinta: [] });
    renderApp(paths.precios(PROJECT), { client });
    await userEvent.upload(await screen.findByLabelText('Elegir CSV'), csvFile('codigo;descripcion;unidad;pu\n1.2;Cierro;ml;0,5\n'));
    await userEvent.click(await screen.findByRole('button', { name: 'Cargar 1 precio' }));
    expect(await screen.findByText('1 sin cantidad todavía')).toBeInTheDocument();
    expect(screen.getByText(/toman su precio solas cuando termine la cubicación/)).toBeInTheDocument();
  });

  it('shows the prices already loaded for the tender when it opens again', async () => {
    const client = clientWithTender();
    await client.propuesta.importPrices([
      { reference: '01_Presupuesto_B|1.2', description: 'Cierro', unit: 'ml', currency: 'UF', amount: '0.5', source: { document: 'pu.csv', locator: 'línea 2', detail: 'x' } },
      { reference: 'otra|1.2', description: 'De otro', unit: 'ml', currency: 'UF', amount: '9', source: { document: 'otro.csv', locator: 'línea 2', detail: 'x' } },
    ]);
    renderApp(paths.precios(PROJECT), { client });
    const table = await screen.findByRole('table', { name: 'Precios cargados de la licitación' });
    expect(table).toHaveTextContent('Cierro');
    expect(table).toHaveTextContent('0,50 UF');
    expect(table).toHaveTextContent('pu.csv');
    expect(table).not.toHaveTextContent('De otro');
    expect(screen.getByText('1 precio')).toBeInTheDocument();
  });

  it('asks for the itemizado first when the tender has none', async () => {
    const client = createMockClient({ seed: true, delayMs: 0 });
    client.expediente.listArchives = async () => [];
    renderApp(paths.precios(PROJECT), { client });
    expect(await screen.findByText(/no tiene un único itemizado/)).toBeInTheDocument();
    expect(screen.getByLabelText('Elegir CSV')).toBeDisabled();
  });
});
