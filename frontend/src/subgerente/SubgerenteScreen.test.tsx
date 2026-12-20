import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { createLocalStorageGestionStore, setGestionStore } from '../gestion/store';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { gestionDePrueba } from '../tablero/testData';
import { renderApp } from '../test/utils';
import { setAlmacenSubgerente } from './estado';

vi.setConfig({ testTimeout: 90_000 });

beforeEach(() => {
  localStorage.clear();
  setAlmacenSubgerente(null);
  setGestionStore(createLocalStorageGestionStore(localStorage, null));
  // Miércoles 16 de diciembre de 2026: solo la fecha es de mentira, para que `findBy*` y user-event sigan andando.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
  setGestionStore(null);
  setAlmacenSubgerente(null);
});

const client = () => fixtureClient({ listProjects: async () => [{ id: PROJECT_ID, name: 'Sede vecinal Pudahuel', created_at: '2026-12-10T15:00:00Z' }] });
const seed = () => localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify(gestionDePrueba()));
const guardado = () => JSON.parse(localStorage.getItem('gw:subgerente') ?? '{}') as Record<string, Record<string, unknown> | unknown[]>;

async function abrir(path = paths.subgerente()) {
  const view = renderApp(path, { client: client() });
  await screen.findByRole('heading', { level: 1, name: /Hoy te propongo/ });
  await screen.findByRole('article', { name: /Avisar a Ana Rojas/ });
  return { ...view, user: userEvent.setup() };
}

describe('Portada del agente', () => {
  it('abre con el saludo, los proyectos en riesgo y las secciones del feed', async () => {
    seed();
    await abrir();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Buenos días\. Hoy te propongo (\d+ cosas?|\d+ de \d+)\.$/);
    expect(screen.getByRole('list', { name: 'Proyectos en riesgo' })).toHaveTextContent('Sede vecinal Pudahuel');
    for (const name of ['Mientras no estabas hice esto', 'Necesito tu aprobación', 'Lo que viene', 'Ya hecho hoy']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: /Agente/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByText(/Orquestador|Analista|Especialista|Cubicador|Revisor técnico|Gestor de consultas|Motor de cálculo/)).not.toBeInTheDocument();
  });

  it('la tarjeta muestra el porqué con cifras, el borrador editable y la prioridad con texto', async () => {
    seed();
    await abrir();
    const tarjeta = screen.getByRole('article', { name: /Avisar a Ana Rojas/ });
    expect(within(tarjeta).getByText('Urgente')).toBeInTheDocument();
    expect(within(tarjeta).getByText(/venció el 14-12-2026, hace 2 días/, { selector: 'p' })).toBeInTheDocument();
    expect(within(tarjeta).getByText('Riesgo alto: espera tu aprobación')).toBeInTheDocument();
    // The draft folds to one line; it opens in a dialog to read and edit it.
    expect(within(tarjeta).queryByLabelText('Mensaje')).not.toBeInTheDocument();
    await userEvent.setup().click(within(tarjeta).getByRole('button', { name: 'Revisar el mensaje' }));
    const mensaje = within(screen.getByRole('dialog', { name: 'Borrador del mensaje' })).getByLabelText('Mensaje');
    expect((mensaje as HTMLTextAreaElement).value).toContain('Balance');
  });

  it('aprobar pide confirmación y recién al confirmar copia el borrador editado', async () => {
    seed();
    const writeText = vi.fn(() => Promise.resolve());
    const { user } = await abrir();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const tarjeta = screen.getByRole('article', { name: /Avisar a Ana Rojas/ });
    await user.click(within(tarjeta).getByRole('button', { name: 'Revisar el mensaje' }));
    const borrador = within(screen.getByRole('dialog', { name: 'Borrador del mensaje' }));
    await user.clear(borrador.getByLabelText('Mensaje'));
    await user.type(borrador.getByLabelText('Mensaje'), 'Ana, ¿para cuándo?');
    await user.click(borrador.getByRole('button', { name: 'Listo' }));
    await user.click(within(tarjeta).getByRole('button', { name: 'Aprobar y hacer' }));
    const dialogo = within(tarjeta).getByRole('alertdialog');
    expect(writeText).not.toHaveBeenCalled();
    await user.click(within(dialogo).getByRole('button', { name: 'Sí, hacerlo' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Ana, ¿para cuándo?'));
    const hechoHoy = within(screen.getByRole('heading', { level: 2, name: 'Ya hecho hoy' }).closest('section')!);
    expect(await hechoHoy.findByText(/Avisar a Ana Rojas/)).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: /Avisar a Ana Rojas/ })).not.toBeInTheDocument();
  });

  it('cancelar la confirmación no hace nada', async () => {
    seed();
    const writeText = vi.fn(() => Promise.resolve());
    const { user } = await abrir();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const tarjeta = screen.getByRole('article', { name: /Avisar a Ana Rojas/ });
    await user.click(within(tarjeta).getByRole('button', { name: 'Aprobar y hacer' }));
    await user.click(within(tarjeta).getByRole('button', { name: 'Cancelar' }));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.getByRole('article', { name: /Avisar a Ana Rojas/ })).toBeInTheDocument();
  });

  it('descartar pide confirmación y la acción no vuelve', async () => {
    seed();
    const { user } = await abrir();
    const tarjeta = screen.getByRole('article', { name: /Avisar a Ana Rojas/ });
    await user.click(within(tarjeta).getByRole('button', { name: 'Descartar' }));
    await user.click(within(tarjeta).getByRole('button', { name: 'Sí, descartar' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: /Avisar a Ana Rojas/ })).not.toBeInTheDocument());
    expect(Object.keys(guardado().descartadas ?? {})).toHaveLength(1);
  });

  it('posponer 1 día la saca hoy y la deja guardada para mañana', async () => {
    seed();
    const { user } = await abrir();
    await user.click(within(screen.getByRole('article', { name: /Avisar a Ana Rojas/ })).getByRole('button', { name: 'Posponer 1 día' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: /Avisar a Ana Rojas/ })).not.toBeInTheDocument());
    expect(Object.values(guardado().pospuestas ?? {})).toEqual(['2026-12-17']);
  });

  it('el filtro por área deja solo lo de esa área, y solo ofrece las que tienen algo', async () => {
    seed();
    const { user } = await abrir();
    const area = screen.getByLabelText('Área');
    expect(within(area).queryByRole('option', { name: 'Inmobiliaria' })).not.toBeInTheDocument();
    await user.selectOptions(area, 'equipo');
    expect(screen.getByRole('article', { name: /Avisar a Ana Rojas/ })).toBeInTheDocument();
    await user.selectOptions(area, 'estudio');
    expect(screen.queryByRole('article', { name: /Avisar a Ana Rojas/ })).not.toBeInTheDocument();
  });

  it('lo de bajo riesgo se hace solo, se informa con «Deshacer» y deshacer lo devuelve a la lista', async () => {
    seed();
    const { user } = await abrir();
    const hice = within(screen.getByRole('heading', { level: 2, name: 'Mientras no estabas hice esto' }).closest('section')!);
    expect(await hice.findByText('Agendar el cierre de la licitación')).toBeInTheDocument();
    expect(guardado().agenda).toHaveLength(1);
    await user.click(hice.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(guardado().agenda).toHaveLength(0));
    expect(await screen.findByRole('article', { name: 'Agendar el cierre de la licitación' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Agendar el cierre de la licitación' })).toHaveTextContent('Riesgo bajo');
  });

  it('con «Qué hace solo» apagado para el área, lo de bajo riesgo espera la aprobación', async () => {
    seed();
    localStorage.setItem('gw:subgerente', JSON.stringify({ autonomia: { estudio: false } }));
    await abrir();
    expect(screen.getByRole('article', { name: 'Agendar el cierre de la licitación' })).toBeInTheDocument();
    expect(guardado().agenda ?? []).toHaveLength(0);
  });

  it('el aviso de la barra cuenta las urgentes nuevas y se apaga al abrir la portada', async () => {
    seed();
    renderApp(paths.tablero(), { client: client() });
    const aviso = await screen.findByTestId('agente-aviso');
    expect(aviso).toHaveTextContent(/\d/);
    expect(screen.getByRole('link', { name: /Agente, \d+ urgentes? nuevas?/ })).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: /Agente, \d+/ }));
    await screen.findByRole('heading', { level: 1, name: /Hoy te propongo/ });
    await waitFor(() => expect(screen.queryByTestId('agente-aviso')).not.toBeInTheDocument());
  });

  it('el resumen del día se puede bajar como .ics y como correo listo', async () => {
    seed();
    await abrir();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Compartir el día' }));
    const menu = screen.getByRole('menu', { name: 'Compartir el día' });
    expect(within(menu).getByRole('menuitem', { name: /Resumen del día por correo/ }).getAttribute('href')).toMatch(/^mailto:\?subject=Resumen/);
    expect(within(menu).getByRole('menuitem', { name: /Vencimientos en el calendario/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /Copiar el resumen/ })).toBeInTheDocument();
  });

  it('dice que Revit y AutoCAD se trabajan por el MCP y no inventa que esté conectado', async () => {
    seed();
    await abrir();
    const mcp = screen.getByRole('region', { name: 'Revit y AutoCAD' });
    expect(mcp).toHaveTextContent('Por el MCP de GravelWorks');
    // The explanation is in the help, which the widget opens.
    expect(within(mcp).getByRole('button', { name: 'Cómo conectarlo' })).toBeInTheDocument();
  });

  it('el título, el conteo de «Necesito tu aprobación» y sus tarjetas dicen la misma cifra', async () => {
    seed();
    await abrir();
    const titulo = screen.getByRole('heading', { level: 1 }).textContent ?? '';
    const delDia = Number(/Hoy te propongo (\d+)/.exec(titulo)?.[1]);
    const seccion = screen.getByRole('heading', { level: 2, name: 'Necesito tu aprobación' }).closest('section')!;
    expect(within(seccion).getAllByRole('article')).toHaveLength(delDia);
    const conteo = within(seccion).getByText(/^\d+( de \d+)?$/);
    expect(Number(/^\d+/.exec(conteo.textContent ?? '')?.[0])).toBe(delDia);
    // The figure at the top is the total: the count of the section names it when it shows only part of it.
    const total = Number(/^\d+/.exec(within(screen.getByRole('list', { name: 'Cifras del día' })).getAllByRole('listitem')[1].textContent ?? '')?.[0]);
    expect(conteo).toHaveTextContent(total > delDia ? `${delDia} de ${total}` : `${delDia}`);
    if (total > delDia) expect(titulo).toContain(`${delDia} de ${total}`);
  });

  it('sin propuestas, el título lo dice y las cifras quedan en cero', async () => {
    seed();
    renderApp(`${paths.subgerente()}?proyecto=otro`, { client: client() });
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/^Buenos días\. Hoy no tengo nada que proponerte\.$/);
    const cifras = screen.getByRole('list', { name: 'Cifras del día' });
    expect(within(cifras).getAllByRole('listitem')[1]).toHaveTextContent('0por aprobar');
    expect(await screen.findByText('Nada pendiente con estos filtros.')).toBeInTheDocument();
  });

  it('abre con las cifras del día y cada sección como un widget, sin párrafos largos', async () => {
    seed();
    await abrir();
    const cifras = screen.getByRole('list', { name: 'Cifras del día' });
    const textos = within(cifras).getAllByRole('listitem').map((item) => item.textContent);
    expect(textos).toEqual([expect.stringMatching(/^\d+urgentes?$/), expect.stringMatching(/^\d+por aprobar$/), expect.stringMatching(/^\d+vencen? en 7 días$/), expect.stringMatching(/^\d+hecho hoy$/)]);
    for (const name of ['Proyectos en riesgo', 'Lo que viene', 'Mientras no estabas hice esto', 'Ya hecho hoy', 'Revit y AutoCAD']) {
      expect(screen.getByRole('region', { name })).toHaveClass('gw-card');
    }
    expect(screen.queryByText(/Lo de bajo riesgo que ocurre dentro de la app/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Solo hago lo de bajo riesgo/)).not.toBeInTheDocument();
  });
});

describe('Dentro de un proyecto', () => {
  it('abre primero la segunda propuesta elegida en el Resumen', async () => {
    seed();
    const user = userEvent.setup();
    renderApp(paths.resumen(PROJECT_ID), { client: client() });
    const tarjeta = await screen.findByRole('region', { name: 'El agente propone' });
    const propuestas = await within(tarjeta).findAllByRole('listitem');
    const enlace = within(propuestas[1]!).getByRole('link');
    // El porcentaje del estudio se actualiza al terminar la carga del Resumen.
    expect(enlace).toHaveTextContent(/El cierre es en/);
    await user.click(enlace);
    const tarjetas = await screen.findAllByRole('article');
    expect(tarjetas[0]).toHaveAccessibleName(/El cierre es en/);
  });

  it('el Resumen muestra la tarjeta «El agente propone» con lo de ese proyecto', async () => {
    seed();
    renderApp(paths.resumen(PROJECT_ID), { client: client() });
    const tarjeta = await screen.findByRole('region', { name: 'El agente propone' });
    expect(await within(tarjeta).findByText(/Avisar a Ana Rojas/)).toBeInTheDocument();
    expect(within(tarjeta).getByRole('link', { name: 'Ver todo' })).toHaveAttribute('href', paths.subgerente(PROJECT_ID));
  });
});

describe('Proyectos de prueba', () => {
  it('la portada no muestra ni cuenta los proyectos de prueba', async () => {
    const QA_ID = 'p-qa';
    const conPrueba = () =>
      fixtureClient({
        listProjects: async () => [
          { id: PROJECT_ID, name: 'Sede vecinal Pudahuel', created_at: '2026-12-10T15:00:00Z' },
          { id: QA_ID, name: 'QA Claude 2026-12-20 <b>test</b>', created_at: '2026-12-19T15:00:00Z' },
        ],
      });
    seed();
    localStorage.setItem(`gw:gestion:${QA_ID}`, JSON.stringify(gestionDePrueba()));
    renderApp(paths.subgerente(), { client: conPrueba() });
    await screen.findByRole('article', { name: /Avisar a Ana Rojas/ });
    expect(screen.queryByText(/QA Claude/)).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /QA Claude/ })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Sede vecinal Pudahuel' })).toBeInTheDocument();
    // Las mismas propuestas que con solo el proyecto real: ninguna repetida por el de prueba.
    const tarjetas = screen.getAllByRole('article').map((tarjeta) => tarjeta.getAttribute('aria-label') ?? tarjeta.textContent);
    expect(new Set(tarjetas).size).toBe(tarjetas.length);
  });
});
