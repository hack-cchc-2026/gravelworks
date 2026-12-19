import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { getAclaracionesStore } from '../pendientes/aclaraciones/store';
import { seedAclaracionesEjemplo } from '../pendientes/aclaraciones/ejemplo';
import { getPendientesStore, setPendientesStore } from '../pendientes/store';
import { renderApp } from '../test/utils';
import { registrarFuenteCruces } from './cruces';

const P = MOCK_SEED.buildingProjectId;

beforeEach(() => {
  localStorage.clear();
  setPendientesStore(null);
  seedAclaracionesEjemplo(localStorage);
});

async function open() {
  const view = renderApp(paths.revision(P));
  await screen.findByRole('heading', { name: 'Inconsistencias' });
  await screen.findByRole('list', { name: 'Supuestos abiertos' });
  return { ...view, user: userEvent.setup() };
}

const card = (title: RegExp | string) => {
  const found = screen.getAllByRole('listitem').find((item) => within(item).queryByRole('heading', { name: title }));
  if (!found) throw new Error(`no card ${String(title)}`);
  return found;
};

describe('RevisionScreen', () => {
  it('is a tab of Licitar, and lists the inconsistencies and the assumptions of the sample building', async () => {
    await open();
    const tabs = screen.getByRole('navigation', { name: 'Secciones del proyecto' });
    expect(within(tabs).getByRole('link', { name: 'Revisión' })).toHaveAttribute('aria-current', 'page');
    const inconsistencias = screen.getByRole('list', { name: 'Inconsistencias' });
    expect(within(inconsistencias).getAllByRole('listitem').length).toBeGreaterThanOrEqual(5);
    expect(within(inconsistencias).getByText(/A-101 Planta piso tipo: rev\. A y rev\. B suman a la vez/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Supuestos abiertos' })).toBeInTheDocument();
  });

  it('shows severity with an icon and a word, and a link to the origin of each finding', async () => {
    await open();
    const item = card(/rev\. A y rev\. B suman a la vez/);
    expect(within(item).getByText('Gravedad alta')).toBeInTheDocument();
    expect(item.querySelector('.gw-rev__sev svg')).not.toBeNull();
    expect(within(item).getByRole('link', { name: /Ver el origen/ })).toHaveAttribute('href', paths.versiones(P));
    expect(screen.queryByText(/…|sin dato|pronto/i)).toBeNull();
  });

  it('filters by module and by severity', async () => {
    const { user } = await open();
    const total = within(screen.getByRole('list', { name: 'Inconsistencias' })).getAllByRole('listitem').length;
    await user.selectOptions(screen.getByLabelText('Filtrar por módulo'), 'versiones');
    const list = screen.getByRole('list', { name: 'Inconsistencias' });
    expect(within(list).getAllByRole('listitem').length).toBeLessThan(total);
    expect(within(list).queryByText(/sin precio/)).toBeNull();
    await user.selectOptions(screen.getByLabelText('Filtrar por gravedad'), 'baja');
    expect(screen.getByRole('heading', { name: 'Ninguna con estos filtros' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(within(screen.getByRole('list', { name: 'Inconsistencias' })).getAllByRole('listitem')).toHaveLength(total);
  });

  it('adds the question to Pendientes, counts it as asked, and the assumption leaves when the consulta is answered', async () => {
    const { user } = await open();
    const figures = () => within(screen.getByRole('list', { name: 'Estado de los supuestos' })).getAllByRole('listitem').map((li) => li.textContent);
    const before = figures();
    expect(before[1]).toBe('0 ya preguntados');

    const gg = card(/Gastos generales: 15 % por omisión/);
    await user.click(within(gg).getByRole('button', { name: 'Agregar a preguntas' }));
    expect(screen.getByRole('status')).toHaveTextContent('Pregunta agregada a Pendientes');
    expect(within(card(/Gastos generales/)).getByText('Ya preguntado')).toBeInTheDocument();
    expect(figures()[1]).toBe('1 ya preguntado');

    const created = getPendientesStore().get(P).custom.at(-1)!;
    expect(created.text).toMatch(/^¿Las bases fijan un porcentaje/);

    // The mandante answers it.
    await act(async () => {
      getAclaracionesStore().add(P, { reference: '30', date: '2026-12-19', text: 'El máximo es 12 %.', origin: 'propia', queryId: created.id, queryLabel: created.text, stillOpen: false, links: [] });
    });
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Gastos generales: 15 % por omisión/ })).toBeNull());
    expect(figures()[2]).toBe('1 resuelto');
    expect(figures()[0]).toBe(before[0]?.replace(/^\d+/, String(Number(before[0]?.match(/^\d+/)?.[0]) - 1)));
  });

  it('asks before discarding, and keeps the discarded ones apart with a way back', async () => {
    const { user } = await open();
    const utilidades = card(/Utilidades: 10 % por omisión/);
    await user.click(within(utilidades).getByRole('button', { name: 'Descartar' }));
    const dialog = within(utilidades).getByRole('alertdialog', { name: 'Descartar supuesto' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('heading', { name: /Utilidades: 10 %/ })).toBeInTheDocument();

    await user.click(within(card(/Utilidades/)).getByRole('button', { name: 'Descartar' }));
    await user.click(screen.getByRole('button', { name: 'Descartar supuesto' }));
    expect(screen.queryByRole('heading', { name: /Utilidades: 10 %/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Descartados/ }));
    await user.click(within(card(/Utilidades/)).getByRole('button', { name: 'Restaurar' }));
    expect(await screen.findByRole('heading', { name: /Utilidades: 10 %/ })).toBeInTheDocument();
  });

  it('«Ya lo sé» asks for the value and saves it where it belongs', async () => {
    const { user } = await open();
    await user.click(within(card(/Gastos generales/)).getByRole('button', { name: 'Ya lo sé' }));
    await user.click(screen.getByRole('button', { name: 'Guardar dato' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el dato antes de guardar.');
    await user.type(screen.getByLabelText('Gastos generales (%)'), '12');
    await user.click(screen.getByRole('button', { name: 'Guardar dato' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Gastos generales: 15 %/ })).toBeNull());
    expect(JSON.parse(localStorage.getItem(`gw:presupuesto:${P}`) ?? '{}').gg).toBe(12);
    expect(JSON.parse(localStorage.getItem(`gw:revision:${P}`) ?? '{}').resueltos).toContain('sup:porcentaje:gg');
  });

  it('keeps what has no field in the app as a note of the review', async () => {
    // The example project now comes with declared materials: an empty list brings the assumption back.
    localStorage.setItem(`gw:materiales:${P}`, JSON.stringify({ items: [], estimates: [], losses: {}, elements: {} }));
    const { user } = await open();
    await user.click(within(card(/No se declaró ningún material/)).getByRole('button', { name: 'Ya lo sé' }));
    await user.type(screen.getByLabelText('Lo que sabes'), 'Hormigón G25 y acero A630');
    await user.click(screen.getByRole('button', { name: 'Guardar dato' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Anotado en la revisión.'));
    expect(Object.values(JSON.parse(localStorage.getItem(`gw:revision:${P}`) ?? '{}').notas ?? {})).toContain('Hormigón G25 y acero A630');
  });

  it('shows what a registered source of crossings finds, with its own module in the filter', async () => {
    const stop = registrarFuenteCruces('prueba', () => [
      { tipo: 'inconsistencia', id: 'cruce:1', gravedad: 'alta', titulo: 'La cota del patio no calza con el pavimento', detalle: 'Arquitectura 2,30 m; pavimentación 2,10 m.', origen: { modulo: 'capas', ref: 'Eje C' }, enlace: '', ubicacion: { hojaId: MOCK_SEED.buildingPageIds[0]!, x: 0.2, y: 0.4 } },
    ]);
    try {
      const { user } = await open();
      const item = card('La cota del patio no calza con el pavimento');
      expect(within(item).getByRole('link', { name: /Ver el origen/ })).toHaveAttribute('href', `${paths.page(P, MOCK_SEED.buildingPageIds[0]!)}?x=0.2&y=0.4`);
      await user.selectOptions(screen.getByLabelText('Filtrar por módulo'), 'capas');
      expect(within(screen.getByRole('list', { name: 'Inconsistencias' })).getAllByRole('listitem')).toHaveLength(1);
    } finally {
      stop();
    }
  });
});

