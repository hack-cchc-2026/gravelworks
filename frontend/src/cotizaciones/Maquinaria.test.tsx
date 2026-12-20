import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { setMaterialesStore } from '../materiales/store';
import { renderApp } from '../test/utils';
import { rentalMode, rentalQuantity, rentalText, type QuoteRequest } from './model';
import { createLocalStorageCotizacionesStore, setCotizacionesStore } from './store';
import { invitee } from './testData';

const store = () => createLocalStorageCotizacionesStore(localStorage);

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setMaterialesStore(null);
  setCotizacionesStore(store());
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
  setCotizacionesStore(null);
  setPriceStore(null);
  setMaterialesStore(null);
});

describe('rental terms', () => {
  it('multiplies machines by the period, and is unknown while either is missing', () => {
    expect(rentalQuantity({ basis: 'dia', operator: false, equipment: 2, period: 120 })).toBe(240);
    expect(rentalQuantity({ basis: 'dia', operator: false, equipment: 2, period: null })).toBeNull();
    expect(rentalQuantity({ basis: 'dia', operator: false, equipment: null, period: 5 })).toBeNull();
  });

  it('writes the mode and the amounts in words', () => {
    expect(rentalMode({ basis: 'mes', operator: true })).toBe('Por mes, con operador');
    expect(rentalText({ basis: 'dia', operator: false, equipment: 2, period: 120 })).toBe('Por día, sin operador. 2 equipos por 120 días');
    expect(rentalText({ basis: 'hora', operator: true, equipment: 1, period: 1 })).toBe('Por hora, con operador. 1 equipo por 1 hora');
    expect(rentalText({ basis: 'mes', operator: true, equipment: 1, period: null })).toBe('Por mes, con operador');
  });
});

describe('Cotizaciones: maquinaria', () => {
  async function open() {
    const user = userEvent.setup();
    renderApp(paths.cotizaciones(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' });
    return user;
  }

  it('creates a machinery request that is asked of arrendadores, and adds a machine with its mode, number and period', async () => {
    const user = await open();
    await user.click(within(screen.getByTestId('project-actions')).getByRole('button', { name: 'Nueva solicitud' }));
    await user.type(screen.getByRole('textbox', { name: 'Nombre' }), 'Maquinaria: betonera');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'maquinaria');
    expect(screen.getByText(/se pide en arriendo a proveedores o arrendadores/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Cierre de la licitación'), { target: { value: '2027-01-17' } });
    await user.click(screen.getByRole('button', { name: 'Crear solicitud' }));

    await user.click(await screen.findByRole('button', { name: 'Agregar equipo' }));
    const form = within(screen.getByRole('form', { name: 'Nuevo equipo' }));
    await user.type(form.getByRole('textbox', { name: 'Equipo' }), 'Betonera');
    await user.type(form.getByRole('textbox', { name: 'Especificación' }), '350 L');
    await user.selectOptions(form.getByRole('combobox', { name: 'Modalidad' }), 'dia');
    await user.selectOptions(form.getByRole('combobox', { name: 'Operador' }), 'sin');
    await user.clear(form.getByRole('textbox', { name: 'Cantidad de equipos' }));
    await user.type(form.getByRole('textbox', { name: 'Cantidad de equipos' }), '2');
    await user.type(form.getByRole('textbox', { name: /Plazo de uso/ }), '30');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Agregar equipo' }));

    const row = within(screen.getByRole('region', { name: 'Tabla de ítems' })).getByRole('row', { name: /Betonera/ });
    expect(row).toHaveTextContent('Por día, sin operador. 2 equipos por 30 días');
    expect(row).toHaveTextContent('60');
    const [request] = createLocalStorageCotizacionesStore(localStorage).get(PROJECT_ID).requests;
    expect(request?.kind).toBe('maquinaria');
    expect(request?.items[0]).toMatchObject({ unit: 'día', quantity: 60, rental: { basis: 'dia', operator: false, equipment: 2, period: 30 } });
  });

  it('asks for the machine and refuses an amount of zero', async () => {
    const request: QuoteRequest = {
      id: 'm-1',
      kind: 'maquinaria',
      name: 'Maquinaria',
      closingDate: '2027-01-17',
      confirmBy: '2026-12-21',
      responseDeadline: '2026-12-23',
      items: [],
      invitees: [invitee('a', 'Arriendos Ejemplo Uno', 'invitado')],
    };
    store().update(PROJECT_ID, () => ({ requests: [request] }));
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Ítems' }));
    await user.click(await screen.findByRole('button', { name: 'Agregar equipo' }));
    const form = within(screen.getByRole('form', { name: 'Nuevo equipo' }));
    await user.clear(form.getByRole('textbox', { name: 'Cantidad de equipos' }));
    await user.type(form.getByRole('textbox', { name: 'Cantidad de equipos' }), '0');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Agregar equipo' }));
    expect(form.getByText('Falta el equipo.')).toBeInTheDocument();
    expect(form.getByText('Escribe un número mayor que 0, o déjalo vacío.')).toBeInTheDocument();
    expect(store().get(PROJECT_ID).requests[0]?.items).toEqual([]);
  });

  it('compares the lessors with the same board, shows the unit of each price and offers «Usar este precio» on a linked machine', async () => {
    const request: QuoteRequest = {
      id: 'm-2',
      kind: 'maquinaria',
      name: 'Maquinaria: betonera',
      closingDate: '2027-01-17',
      confirmBy: '2026-12-21',
      responseDeadline: '2026-12-23',
      items: [
        {
          id: 'b',
          description: 'Betonera',
          spec: '350 L',
          unit: 'día',
          quantity: 240,
          link: { conditionId: 'c-radier', qkey: 'areaNoBackouts.SM', partida: 'Radier', kind: 'Área' },
          rental: { basis: 'dia', operator: false, equipment: 2, period: 120 },
        },
      ],
      invitees: [
        invitee('a', 'Arriendos Ejemplo Uno', 'cotizo', { b: 17500 }, { receivedAt: '2026-12-02' }),
        invitee('b', 'Maquinarias Ejemplo Dos', 'cotizo', { b: 19200 }, { receivedAt: '2026-12-09' }),
      ],
    };
    store().update(PROJECT_ID, () => ({ requests: [request] }));
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Comparativo' }));
    const table = within(screen.getByRole('region', { name: 'Cuadro comparativo' }));
    const row = table.getByRole('row', { name: /Betonera/ });
    expect(row).toHaveTextContent('Por día, sin operador. 2 equipos por 120 días');
    expect(row).toHaveTextContent('$17.500 por día');
    expect(row).toHaveTextContent('Menor');
    expect(within(row).getByRole('button', { name: 'Usar este precio: Betonera, Arriendos Ejemplo Uno' })).toBeInTheDocument();
  });
});
