import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { ejemploBoleta } from '../boleta/ejemplo';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { AvanceEstudioCard } from './AvanceEstudioCard';
import { calcularAvance, type AvanceInput } from './avance';
import { addDays, todayDay } from './days';
import { setGestionBridge, type GestionData } from './sources/gestion';
import { makeBar } from './types';

const NONE: AvanceInput = {
  projectId: 'p-1',
  today: '2026-12-18',
  cubicaciones: null,
  precios: null,
  respaldadas: null,
  materiales: null,
  cotizadas: null,
  cotizaciones: null,
  gestion: null,
  entregables: null,
  consultas: null,
  aclaraciones: null,
  gastos: null,
  notas: null,
};

const show = (input: AvanceInput) =>
  render(
    <MemoryRouter>
      <AvanceEstudioCard avance={calcularAvance(input)} />
    </MemoryRouter>,
  );

const rowOf = (label: string) => {
  const row = screen.getByText(label, { selector: '.gw-avance__label' }).closest('li');
  if (!row) throw new Error(`no row ${label}`);
  return within(row);
};

describe('AvanceEstudioCard', () => {
  it('has a row per front, each saying «Sin iniciar» and never a 0 %, with the link to its tab', () => {
    show(NONE);
    const card = within(screen.getByRole('region', { name: 'Avance del estudio' }));
    const labels = card.getAllByRole('listitem').map((row) => row.querySelector('.gw-avance__label')?.textContent);
    expect(labels).toEqual([
      'Cubicaciones',
      'Listado de materiales',
      'Precios unitarios',
      'Estudio de precios',
      'Cotizaciones',
      'Carta Gantt',
      'Preguntas y respuestas',
      'Gastos generales',
      'Notas al presupuesto',
      'Boleta de garantía',
    ]);
    expect(card.getAllByText('Sin iniciar')).toHaveLength(10);
    expect(card.queryByText(/\b0 ?%/)).not.toBeInTheDocument();
    expect(card.queryByLabelText(/Avance total/)).not.toBeInTheDocument();
    expect(card.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/projects/p-1',
      '/projects/p-1/materiales',
      '/projects/p-1/presupuesto',
      '/projects/p-1/presupuesto',
      '/projects/p-1/cotizaciones',
      '/projects/p-1/gestion',
      '/projects/p-1/pendientes?vista=aclaraciones',
      '/projects/p-1/gastos',
      '/projects/p-1/notas',
      '/projects/p-1/gestion',
    ]);
  });

  it('shows the percent with its bar and the line that holds it', () => {
    show({ ...NONE, cubicaciones: makeBar(2, 3), precios: makeBar(1, 4), respaldadas: makeBar(0, 4) });
    const cubicaciones = rowOf('Cubicaciones');
    expect(cubicaciones.getByText('66 %')).toBeInTheDocument();
    expect(cubicaciones.getByText('2 de 3 hojas con medición.')).toBeInTheDocument();
    expect(cubicaciones.getByRole('progressbar', { name: 'Avance de Cubicaciones' })).toHaveAttribute('aria-valuenow', '66');
    expect(rowOf('Precios unitarios').getByText('25 %')).toBeInTheDocument();
    expect(rowOf('Estudio de precios').getByText('Sin iniciar')).toBeInTheDocument();
    expect(screen.getByLabelText(/Avance total \d+ por ciento/)).toBeInTheDocument();
  });

  it('shows the state of the boleta as a badge: the expiry against the validity, and the extensions', () => {
    const cierre = '2027-01-02';
    const gestion: GestionData = { fechas: { cierre, consultas: null, respuestas: null, visita: null, boletaVence: null }, equipo: [], tareas: [], boletas: [ejemploBoleta('2026-12-18', cierre)] };
    show({ ...NONE, gestion });
    const boleta = rowOf('Boleta de garantía');
    expect(boleta.getByText('Emitida')).toHaveClass('gw-badge--warning');
    expect(boleta.getByText(/5 días antes de la vigencia mínima .* 1 extensión solicitada/)).toBeInTheDocument();
    expect(boleta.queryByText('Sin iniciar')).not.toBeInTheDocument();
  });

  it('cuts by area with a segmented control: «No aplica en estas bases» instead of a 0 %', async () => {
    const gestion: GestionData = {
      fechas: { cierre: null, consultas: null, respuestas: null, visita: null, boletaVence: null },
      equipo: [],
      tareas: [{ id: 't', titulo: 'T', area: 'Legal', responsableId: null, fecha: null, estado: 'entregada', entregado: 'x' }],
      boletas: [],
    };
    show({ ...NONE, gestion });
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Por frente' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Por área' }));
    expect(screen.getByRole('button', { name: 'Por área' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('list', { name: 'Avance por frente' })).not.toBeInTheDocument();

    expect(within(screen.getByRole('list', { name: 'Avance por área' })).getAllByRole('listitem')).toHaveLength(9);
    expect(rowOf('Legal y administración').getByText('100 %')).toBeInTheDocument();
    expect(rowOf('Prevención de riesgos').getByText('No aplica en estas bases')).toBeInTheDocument();
    expect(rowOf('Especialidades (arquitectura, cálculo e instalaciones)').getByText('No aplica en estas bases')).toBeInTheDocument();
    expect(rowOf('Estudios y presupuesto').getByText('Sin iniciar')).toBeInTheDocument();
    expect(screen.queryByText(/\b0 ?%/)).not.toBeInTheDocument();
  });
});

describe('ResumenScreen: Avance del estudio', () => {
  beforeEach(() => {
    localStorage.clear();
    setGestionBridge({ read: () => null, writer: null });
  });
  afterEach(() => setGestionBridge(null));

  const today = todayDay();
  const save = (key: string, value: unknown) => localStorage.setItem(`${key}:${PROJECT_ID}`, JSON.stringify(value));

  it('is the first card of the summary, with the sheets measured and the other fronts to begin', async () => {
    renderApp(paths.resumen(PROJECT_ID), { client: fixtureClient() });
    const region = await screen.findByRole('region', { name: 'Avance del estudio' }, { timeout: 5000 });
    expect(within(region).getByText('2 de 2 hojas con medición.')).toBeInTheDocument();
    expect(rowOf('Cubicaciones').getByText('100 %')).toBeInTheDocument();
    expect(rowOf('Gastos generales').getByText('Sin iniciar')).toBeInTheDocument();
    expect(rowOf('Boleta de garantía').getByText('Sin iniciar')).toBeInTheDocument();
    expect(region.parentElement?.firstElementChild).toBe(region);
  });

  it('reads the boleta of Gestión and adds its alert to the alerts of the summary', async () => {
    save('gw:gestion', {
      fechas: { cierre: addDays(today, 15), consultas: null, respuestas: null, visita: null },
      equipo: [],
      tareas: [],
      boletas: [ejemploBoleta(today, addDays(today, 15))],
    });
    renderApp(paths.resumen(PROJECT_ID), { client: fixtureClient() });
    const card = within(await screen.findByRole('region', { name: 'Avance del estudio' }, { timeout: 5000 }));
    expect(card.getByText('Emitida')).toBeInTheDocument();
    const alerts = within(await screen.findByRole('region', { name: 'Alertas' }));
    expect(alerts.getByText('1 boleta vence antes de la vigencia mínima')).toBeInTheDocument();
  });
});
