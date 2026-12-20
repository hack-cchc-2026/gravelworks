// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildRows } from '../../itemizado/rows';
import { CONDITIONS, CIELO, MURO_LM, PAGES, PROJECT_ID, RADIER, TAKEOFFS, TOTALS } from '../../itemizado/testData';
import { formatMoney } from '../../itemizado/money';
import { ejemploGestion } from '../../gestion/ejemplo';
import { exampleState } from '../../cotizaciones/example';
import { ejemploEntregables } from '../../entregables/ejemplo';
import { buildFlujo, DEFAULT_PARAMS } from '../../flujo/model';
import { ejemploCadena } from '../../inmobiliaria/ejemplo';
import { DEFAULT_STATE } from '../../estructura/store';
import type { AgentAnswer, ViewAgentContext } from '../viewAgent/types';
import { buildCotizacionesView } from './cotizaciones';
import { buildEntregablesView } from './entregables';
import { buildEstructuraView } from './estructura';
import { buildFlujoView } from './flujo';
import { buildGestionView } from './gestion';
import { buildHojasView } from './hojas';
import { buildInmobiliariaView } from './inmobiliaria';
import { buildItemizadoView } from './itemizado';
import { buildPresupuestoView } from './presupuesto';

const TODAY = '2026-12-18';

/** The answer a view gives to the question with this id. */
function ask(view: ViewAgentContext, id: string): AgentAnswer {
  const question = view.questions.find((item) => item.id === id);
  if (!question) throw new Error(`no question ${id} in ${view.id}`);
  return question.answer();
}

const rows = buildRows({ conditions: CONDITIONS, totals: TOTALS, pages: PAGES, takeoffs: new Map(Object.entries(TAKEOFFS)) });
// Muro (100 m) and Radier (40,5 m²) are priced; Muro's wall surface is not; Cielo is not measured (A-102 has no scale).
const prices = { [MURO_LM]: 15_000, [RADIER]: 20_000 };
const itemizado = { projectId: PROJECT_ID, rows, prices, currency: 'CLP' as const, loaded: true };

describe('every view', () => {
  it('has 3 to 5 questions, each with its own id and a label that matches itself', () => {
    const views = [
      buildItemizadoView(itemizado),
      buildPresupuestoView({ ...itemizado, percentages: { gg: 15, utilidades: 10, imprevistos: 0 } }),
      buildGestionView({ projectId: PROJECT_ID, state: ejemploGestion(TODAY), today: TODAY }),
      buildHojasView({ projectId: PROJECT_ID, pages: PAGES }),
    ];
    for (const view of views) {
      expect(view.questions.length).toBeGreaterThanOrEqual(3);
      expect(view.questions.length).toBeLessThanOrEqual(5);
      expect(new Set(view.questions.map((question) => question.id)).size).toBe(view.questions.length);
    }
  });
});

describe('Itemizado and Presupuesto', () => {
  it('lists the measured rows that have no price and counts the pending ones apart', () => {
    const { text } = ask(buildItemizadoView(itemizado), 'sin-precio');
    expect(text).toContain('1 partida medida no tiene precio');
    expect(text).toContain('Muro perimetral');
    expect(text).toContain('250');
    expect(text).toContain('pendientes de medición');
  });

  it('gives the direct cost as partial and says what it leaves out', () => {
    const { text } = ask(buildItemizadoView(itemizado), 'costo-directo');
    expect(text).toContain(formatMoney(100 * 15_000 + 40.5 * 20_000, 'CLP'));
    expect(text).toContain('parcial');
    expect(text).toContain('1 fila pendiente de medición');
    expect(text).toContain('1 fila sin precio');
  });

  it('never says zero when no row has quantity and price', () => {
    const { text } = ask(buildItemizadoView({ ...itemizado, prices: {} }), 'costo-directo');
    expect(text).toContain('Todavía no hay costo directo');
    expect(text).not.toContain('$0');
  });

  it('names the row that weighs most with its share and links to its measurement', () => {
    const answer = ask(buildItemizadoView(itemizado), 'partida-que-pesa');
    expect(answer.text).toContain('Muro perimetral');
    expect(answer.text).toContain('64,9 %');
    expect(answer.actions?.[0]).toMatchObject({ kind: 'link', to: `/projects/${PROJECT_ID}/pages/pg-101?partida=c-muro` });
  });

  it('adds the offer with IVA in Presupuesto', () => {
    const view = buildPresupuestoView({ ...itemizado, percentages: { gg: 15, utilidades: 10, imprevistos: 0 } });
    const { text } = ask(view, 'oferta');
    expect(text).toContain('con IVA');
    expect(text).toContain('parcial');
    expect(view.questions.map((question) => question.id)).toEqual(expect.arrayContaining(['sin-precio', 'costo-directo', 'partida-que-pesa']));
  });

  it('does not answer from data it has not seen', () => {
    expect(ask(buildItemizadoView({ ...itemizado, rows: [], loaded: false }), 'costo-directo').text).toContain('cargando');
    expect(CIELO).toBeDefined();
  });
});

describe('Hojas', () => {
  it('lists the sheets without scale and links to open them', () => {
    const answer = ask(buildHojasView({ projectId: PROJECT_ID, pages: PAGES }), 'sin-escala');
    expect(answer.text).toContain('1 hoja no tiene escala');
    expect(answer.text).toContain('A-102');
    expect(answer.actions?.[0]).toMatchObject({ kind: 'link', to: `/projects/${PROJECT_ID}/pages/pg-102` });
  });
});

describe('Gestión', () => {
  const state = ejemploGestion(TODAY);
  const view = buildGestionView({ projectId: PROJECT_ID, state, today: TODAY }, { agregarTarea: () => {} });

  it('says which tasks are overdue and whose they are, with a link to each', () => {
    const answer = ask(view, 'vencidas');
    expect(answer.text).toContain('tarea vencida');
    expect(answer.text).toContain('a cargo de');
    expect(answer.actions?.some((action) => action.kind === 'link' && action.to.includes('?tarea='))).toBe(true);
  });

  it('says what is missing for the close and offers «Agregar tarea» as a dialog to open', () => {
    const answer = ask(view, 'falta-cierre');
    expect(answer.text).toContain('El cierre es el');
    expect(answer.text).toContain('Falta entregar');
    expect(answer.actions).toContainEqual({ kind: 'open', label: 'Agregar tarea', command: 'agregar-tarea' });
    expect(view.commands).toHaveProperty('agregar-tarea');
  });

  it('offers no dialog when the screen gives none', () => {
    const bare = buildGestionView({ projectId: PROJECT_ID, state, today: TODAY });
    expect(bare.commands).toBeUndefined();
    expect(ask(bare, 'falta-cierre').actions?.some((action) => action.kind === 'open')).toBe(false);
  });
});

describe('Entregables', () => {
  it('says what is missing by envelope', () => {
    const items = ejemploEntregables(TODAY).items;
    const view = buildEntregablesView({ projectId: PROJECT_ID, items, equipo: ejemploGestion(TODAY).equipo, today: TODAY });
    const { text } = ask(view, 'falta-por-sobre');
    expect(text).toContain('Sobre');
    expect(text).toMatch(/faltan \d+ de \d+/);
  });

  it('asks to load the list when there is none, instead of inventing figures', () => {
    const view = buildEntregablesView({ projectId: PROJECT_ID, items: [], equipo: [], today: TODAY });
    expect(ask(view, 'listos').text).toContain('Todavía no hay entregables');
  });
});

describe('Cotizaciones', () => {
  const requests = exampleState(TODAY).requests;
  const base = { projectId: PROJECT_ID, requests, today: TODAY, prices: {}, currency: 'CLP' as const, alertas: [], setPrice: () => {} };

  it('lists the invitees that have not answered', () => {
    const { text } = ask(buildCotizacionesView(base), 'sin-respuesta');
    expect(text).toContain('sin respuesta');
  });

  it('answers «vencen antes del cierre» with the alerts of validity and the answer deadlines still running', () => {
    const alerta = { id: 'a1', tipo: 'vence-antes-del-cierre' as const, tone: 'danger' as const, requestId: 'r', inviteeId: 'i', texto: 'La cotización de Proveedor Uno vence el 01-01, antes del cierre del 03-01.', detalle: [], itemIds: [] };
    const { text } = ask(buildCotizacionesView({ ...base, alertas: [alerta] }), 'vencen-antes-del-cierre');
    expect(text).toContain('1 cotización vence antes del cierre');
    expect(text).toContain('Proveedor Uno vence el 01-01');
    expect(text).toContain('plazo de respuesta');
    expect(ask(buildCotizacionesView(base), 'vencen-antes-del-cierre').text).toContain('Ninguna cotización recibida vence');
  });

  it('names the cheapest provider by item', () => {
    const { text } = ask(buildCotizacionesView(base), 'mas-barato');
    expect(text).toContain('Menor precio por ítem');
  });

  it('offers «Crear solicitud» when there are no requests', () => {
    const view = buildCotizacionesView({ ...base, requests: [] }, { crearSolicitud: () => {} });
    expect(ask(view, 'sin-respuesta').actions).toContainEqual({ kind: 'open', label: 'Crear solicitud', command: 'crear-solicitud' });
  });

  it('proposes «Usar este precio» only for linked items, and writes nothing when the answer is built', () => {
    const writes: unknown[] = [];
    const linked = requests.map((request) => ({
      ...request,
      items: request.items.map((item, index) => (index === 0 ? { ...item, link: { conditionId: 'c-muro', qkey: 'lineLength.LM', partida: 'Muro perimetral', kind: 'Lineal' } } : item)),
    }));
    const view = buildCotizacionesView({ ...base, requests: linked, setPrice: (...args) => writes.push(args) });
    const answer = ask(view, 'mas-barato');
    const apply = answer.actions?.find((action) => action.kind === 'apply');
    expect(apply).toBeDefined();
    expect(writes).toEqual([]);
    if (apply?.kind === 'apply') apply.run();
    expect(writes).toHaveLength(1);
  });
});

describe('Flujo de caja', () => {
  const params = { ...DEFAULT_PARAMS, months: 6 };
  const data = (curve: 'scurve' | 'linear') => {
    const p = { ...params, curve };
    return { projectId: PROJECT_ID, plan: buildFlujo(120_000_000, p, 'CLP'), params: p, currency: 'CLP' as const, fromBudget: false, partial: false, loaded: true };
  };

  it('names the month of the biggest estado de pago, and says which figure it uses', () => {
    const { text } = ask(buildFlujoView(data('scurve')), 'peak');
    expect(text).toMatch(/Mes \d/);
    expect(text).toContain('brutos');
    expect(text).toContain('no tus gastos');
  });

  it('says there is no peak with a linear curve', () => {
    expect(ask(buildFlujoView(data('linear')), 'peak').text).toContain('no hay un peak');
  });

  it('asks for a contract amount when there is none', () => {
    const view = buildFlujoView({ ...data('scurve'), plan: buildFlujo(0, params, 'CLP') });
    expect(ask(view, 'peak').text).toContain('Todavía no hay monto de contrato');
  });
});

describe('Cadena de valor', () => {
  const cadena = ejemploCadena(TODAY);
  const view = buildInmobiliariaView({ projectId: PROJECT_ID, cadena, today: TODAY });

  it('has 3 to 5 questions', () => {
    expect(view.questions.length).toBeGreaterThanOrEqual(3);
    expect(view.questions.length).toBeLessThanOrEqual(5);
  });

  it('names the late milestones with their days of delay', () => {
    const { text } = ask(view, 'hitos-atrasados');
    expect(text).toContain('Seguro de la obra recibido');
    expect(text).toContain('días de atraso');
  });

  it('gives cost, term and margin from the chain', () => {
    const { text } = ask(view, 'costo-plazo');
    expect(text).toContain('presupuestados');
    expect(text).toContain('El margen proyectado');
  });

  it('counts the units that are still for sale', () => {
    const { text } = ask(view, 'unidades-por-vender');
    expect(text).toMatch(/Quedan \*\*\d+ unidades? disponibles?\*\* de 20/);
  });

  it('gives the legal guarantees with their dates, or says they have none yet', () => {
    expect(ask(view, 'garantias').text).toContain('Estructura soportante');
  });

  it('asks to create the chain when the project has none, with a link', () => {
    const empty = buildInmobiliariaView({ projectId: PROJECT_ID, cadena: null, today: TODAY });
    for (const question of empty.questions) {
      const answer = question.answer();
      expect(answer.text).toContain('todavía no tiene una cadena de valor');
      expect(answer.actions?.[0]).toMatchObject({ kind: 'link' });
    }
  });
});

describe('Estructura', () => {
  const base = { projectId: PROJECT_ID, state: DEFAULT_STATE, measured: { slabArea: 480, wallLength: 220 }, buildingLevels: 4, buildingFloorHeight: null, taken: 0, loaded: true };

  it('has 3 to 5 questions', () => {
    const view = buildEstructuraView(base);
    expect(view.questions.length).toBeGreaterThanOrEqual(3);
    expect(view.questions.length).toBeLessThanOrEqual(5);
  });

  it('estimates concrete and steel from the measured totals, with the disclaimer', () => {
    const { text } = ask(buildEstructuraView(base), 'cantidades');
    expect(text).toMatch(/m³ de hormigón/);
    expect(text).toContain('no reemplaza el cálculo del ingeniero estructural');
  });

  it('ranks the elements by concrete', () => {
    expect(ask(buildEstructuraView(base), 'elemento-que-pesa').text).toContain('es el que más hormigón lleva');
  });

  it('asks for the data when nothing is measured, instead of showing zeros', () => {
    const view = buildEstructuraView({ ...base, measured: { slabArea: null, wallLength: null } });
    expect(ask(view, 'cantidades').text).toContain('Todavía no hay cantidades');
  });

  it('says where each input comes from', () => {
    const { text } = ask(buildEstructuraView({ ...base, state: { ...DEFAULT_STATE, slabArea: 300 } }), 'de-donde-salen');
    expect(text).toContain('los escribiste tú');
    expect(text).toContain('medidos en el itemizado');
    expect(text).toContain('tomados del edificio en 3D');
  });

  it('says whether the estimate was taken to Materiales', () => {
    expect(ask(buildEstructuraView(base), 'en-materiales').text).toContain('Todavía no');
    expect(ask(buildEstructuraView({ ...base, taken: 5 }), 'en-materiales').text).toContain('5 líneas');
  });
});
