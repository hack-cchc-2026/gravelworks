import { ApiError } from './errors';
import { decimalToNumber, type EstudioApi } from './estudio';
import type { AssumptionOut, AssumptionsOut, AssumptionsPreview, Schedule, ScheduledItem, SupuestosApi } from './supuestos';

/** The method's values (`defaults_centrales.yaml` of the Takeoff) with their range and what they move. */
const METHOD: AssumptionOut[] = [
  ['alto_ventana', 'm', 1.2, 1, 1.5, 'cubicacion'],
  ['cara_comun', 'factor', 1, 0.5, 1.5, 'cubicacion'],
  ['descanso_extra', 'factor', 0.25, 0, 0.5, 'cubicacion'],
  ['descuento_pintura', 'factor', 0.12, 0.06, 0.18, 'cubicacion'],
  ['dias_habiles_mes', 'día/mes', 22, 22, 22, 'plazo'],
  ['espesor_rampa', 'factor', 1, 0.8, 1.2, 'cubicacion'],
  ['espesor_relativo', 'factor', 1, 0.8, 1.2, 'cubicacion'],
  ['excavacion_m3_dia', 'm3/día', 300, 300, 300, 'plazo'],
  ['fraccion_nucleo', 'factor', 0.75, 0.5, 1, 'cubicacion'],
  ['fraccion_pila', 'factor', 0.9, 0.8, 1, 'cubicacion'],
  ['hormigon_m3_mes_torre', 'm3/mes/torre', 600, 600, 600, 'plazo'],
  ['huecos_nucleo', 'factor', 0.1, 0, 0.2, 'cubicacion'],
  ['meses_pilas', 'mes', 2, 2, 2, 'plazo'],
  ['meses_terminaciones', 'mes', 10, 10, 10, 'plazo'],
  ['modulo_pila', 'm', 2.75, 2.5, 3, 'cubicacion'],
  ['modulo_pila_max', 'm', 3, 3, 3, 'cubicacion'],
  ['modulo_pila_min', 'm', 2.5, 2.5, 2.5, 'cubicacion'],
  ['relieve', 'm', 0.085, 0.06, 0.11, 'cubicacion'],
  ['relleno_radier', 'm', 0.1, 0.05, 0.2, 'cubicacion'],
  ['sobreexcavacion', 'factor', 0.12, 0.05, 0.25, 'cubicacion'],
  ['umbral_dos_gruas_m2', 'm2', 700, 700, 700, 'plazo'],
  ['uso_aseo', 'factor', 1, 0.8, 1, 'plazo'],
  ['uso_equipo', 'factor', 0.75, 0.5, 1, 'plazo'],
].map(([key, unit, value, low, high, effect]) => ({ key, unit, default: value, value, low, high, effect }) as AssumptionOut);

const FRACTIONS = new Set(['uso_equipo', 'uso_aseo', 'fraccion_pila', 'fraccion_nucleo', 'huecos_nucleo', 'descuento_pintura']);
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * The supuestos in memory, with the same rules and the same plazo as the Takeoff: piles (if any) + excavation ÷ rate ÷
 * working days + concrete ÷ rate + finishes, rounded up; from the known volumes, marked partial, when one is missing.
 */
export function createMockSupuestos(options: { estudio: Pick<EstudioApi, 'listItems'>; delayMs?: number }): SupuestosApi {
  const delayMs = options.delayMs ?? 0;
  const saved = new Map<string, { version: number; values: Record<string, number> }>();
  const wait = <T>(value: () => T | Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => setTimeout(() => Promise.resolve().then(value).then(resolve, reject), delayMs));

  const current = (projectId: string) => saved.get(projectId) ?? { version: 0, values: {} };

  function check(values: Record<string, number>) {
    const all = { ...Object.fromEntries(METHOD.map((p) => [p.key, p.default])), ...values };
    for (const [key, value] of Object.entries(values)) {
      if (!METHOD.some((p) => p.key === key)) throw new ApiError(422, 'invalid_study', 'Supuesto desconocido.');
      if (!Number.isFinite(value) || value < 0 || (FRACTIONS.has(key) && value > 1)) throw new ApiError(422, 'invalid_study', 'Supuesto inválido.');
    }
    if (!(all.modulo_pila_min <= all.modulo_pila && all.modulo_pila <= all.modulo_pila_max)) throw new ApiError(422, 'invalid_study', 'Supuesto inválido.');
    return all;
  }

  const out = (projectId: string): AssumptionsOut => {
    const { version, values } = current(projectId);
    return { project_id: projectId, version, parameters: METHOD.map((p) => ({ ...p, value: values[p.key] ?? p.default })) };
  };

  async function schedule(projectId: string, rates: Record<string, number>): Promise<Schedule> {
    let excavation = 0;
    let concrete = 0;
    let piles = false;
    const pending: string[] = [];
    const missing = new Set<string>();
    for (const item of await options.estudio.listItems(projectId)) {
      const text = fold(item.description);
      if (/\bpilas?\b/.test(text)) {
        piles = true;
        continue;
      }
      const phase = /^\s*excavacion/.test(text) ? 'excavation' : /\b(hormigon|emplantillado|radier)\b/.test(text) && !/\b(moldaje|acero|enfierradura)\b/.test(text) ? 'concrete' : null;
      if (!phase || item.unit.trim().toLowerCase() !== 'm3') continue;
      const q = decimalToNumber(item.review.quantity);
      if (q === null) {
        pending.push(item.code);
        missing.add(phase);
      } else if (phase === 'excavation') excavation += q;
      else concrete += q;
    }
    const pileMonths = piles ? rates.meses_pilas : 0;
    const earth = excavation / rates.excavacion_m3_dia / rates.dias_habiles_mes;
    const pour = concrete / rates.hormigon_m3_mes_torre;
    const known = pileMonths + earth + pour + rates.meses_terminaciones;
    const fixed = (n: number) => String(Math.round(n * 100) / 100);
    return {
      months: Math.ceil(known - 1e-9),
      partial: missing.size > 0,
      pending_codes: pending,
      known_months: fixed(known),
      missing_volumes: [...missing],
      piles_months: fixed(pileMonths),
      excavation_m3: excavation || !missing.has('excavation') ? fixed(excavation) : null,
      excavation_months: fixed(earth),
      concrete_m3: concrete || !missing.has('concrete') ? fixed(concrete) : null,
      concrete_months: fixed(pour),
      finishing_months: fixed(rates.meses_terminaciones),
    };
  }

  return {
    getAssumptions: (projectId) => wait(() => out(projectId)),
    saveAssumptions: (projectId, version, values) =>
      wait(() => {
        check(values);
        const now = current(projectId);
        if (version !== now.version) throw new ApiError(409, 'assumptions_version_changed', 'Los supuestos cambiaron.');
        const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => METHOD.find((p) => p.key === key)?.default !== value));
        saved.set(projectId, { version: now.version + 1, values: changes });
        return out(projectId);
      }),
    previewAssumptions: (projectId, values) =>
      wait(async (): Promise<AssumptionsPreview> => {
        const before = check(current(projectId).values);
        const after = check({ ...current(projectId).values, ...values });
        const [a, b] = [await schedule(projectId, before), await schedule(projectId, after)];
        const items: ScheduledItem[] = (await options.estudio.listItems(projectId))
          .filter((item) => /^mes(es)?$/i.test(item.unit.trim()) && /aseo|arriendo|grua|montacargas/.test(fold(item.description)))
          .map((item) => {
            const key = /aseo/.test(fold(item.description)) ? 'uso_aseo' : 'uso_equipo';
            return {
              code: item.code,
              description: item.description,
              unit: item.unit,
              quantity_before: String((a.months ?? 0) * before[key]),
              quantity_after: String((b.months ?? 0) * after[key]),
              unit_price: null,
              subtotal_before: null,
              subtotal_after: null,
            };
          });
        return { before: a, after: b, items, currency: null, direct_cost: null, direct_cost_delta: null, months_delta: (b.months ?? 0) - (a.months ?? 0) };
      }),
  };
}
