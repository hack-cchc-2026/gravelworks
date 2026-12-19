import { readCartera } from '../cartera/store';
import { addDays, todayDay, type Day } from '../gestion/dates';
import { addMonths } from './model';
import { crearCadena } from './plantilla';
import { inmobiliariaKey } from './store';
import type { Cadena, Hito, Unidad } from './types';

/**
 * Id of the fifth sample project of the simulated app (`MOCK_SEED.condominiumProjectId`). Written here, not imported, so
 * the simulation stays out of a production bundle; a test checks both are the same.
 */
export const EJEMPLO_CONDOMINIO_ID = '5eed0000-0000-4000-8000-000000000005';

export const EJEMPLO_NOMBRE = 'Ejemplo: Condominio Los Robles';

const CARTERA_KEY = 'gw:cartera';

/**
 * The sample chain: awarded four months ago, under construction, with two estados de pago (one paid, one approved), an
 * aumento de obra waiting for an answer, 40 % of the units promised, and the seguro of the work 18 days late. The names
 * and the figures are invented.
 */
export function ejemploCadena(today: Day = todayDay()): Cadena {
  const cadena = crearCadena({ fecha: addMonths(today, -4), contratista: 'Constructora Ejemplo S.A.', monto: 2_400_000_000, plazoMeses: 14, origen: 'estudio' });

  const cumplir = (hito: Hito): Hito => ({ ...hito, estado: 'cumplido', real: hito.plan && hito.plan <= today ? hito.plan : today });
  const hechos = new Set(['Contrato de construcción firmado', 'Boleta de fiel cumplimiento recibida', 'Boleta de garantía del anticipo recibida', 'Permiso de edificación vigente', 'Entrega de terreno', 'Libro de obra abierto', 'ITO designada', 'Lanzamiento de ventas']);
  const hitos = cadena.hitos.map((hito) => {
    if (hechos.has(hito.titulo)) return cumplir(hito);
    if (hito.titulo === 'Seguro de la obra recibido') return { ...hito, estado: 'en-curso' as const, plan: addDays(today, -18) };
    if (hito.titulo === 'Obra gruesa terminada') return { ...hito, estado: 'en-curso' as const };
    return hito;
  });

  const unidades: Unidad[] = Array.from({ length: 20 }, (_, index) => {
    const piso = Math.floor(index / 4) + 1;
    const numero = (index % 4) + 1;
    const promesada = index < 8;
    const grande = numero > 2;
    return {
      id: `u${String(index + 1).padStart(2, '0')}`,
      nombre: `Depto ${piso}0${numero}`,
      m2: grande ? 82 + piso : 56 + piso,
      precioUf: grande ? 5_100 + piso * 40 : 3_400 + piso * 35,
      estado: promesada ? 'promesada' : 'disponible',
      fechaPromesa: promesada ? addDays(today, -60 + index * 5) : null,
      fechaEscritura: promesada ? addDays(addMonths(today, 11), index * 3) : null,
      fechaInscripcion: null,
      fechaEntrega: null,
      credito: index % 3 !== 0,
    };
  });

  return {
    ...cadena,
    hitos,
    costos: {
      adjudicacion: { presupuestado: 8_000_000, real: 6_200_000 },
      inicio: { presupuestado: 10_000_000, real: 11_800_000 },
      construccion: { presupuestado: 2_400_000_000, real: 0 },
      comercializacion: { presupuestado: 120_000_000, real: 38_000_000 },
      recepcion: { presupuestado: 25_000_000, real: 0 },
      escrituracion: { presupuestado: 40_000_000, real: 0 },
      postventa: { presupuestado: 30_000_000, real: 0 },
    },
    supuestos: { ...cadena.supuestos, costosMandante: 450_000_000 },
    pagos: [
      { id: 'p1', numero: 1, periodo: addDays(today, -55).slice(0, 7), fecha: addDays(today, -55), avanceFisico: 7, bruto: 180_000_000, estado: 'pagado', pagadoEl: addDays(today, -40) },
      { id: 'p2', numero: 2, periodo: addDays(today, -25).slice(0, 7), fecha: addDays(today, -25), avanceFisico: 16, bruto: 205_000_000, estado: 'aprobado', pagadoEl: null },
    ],
    ordenes: [{ id: 'o1', numero: 1, tipo: 'aumento-de-obra', descripcion: 'Muro de contención adicional en el subterráneo', monto: 45_000_000, plazoDias: 12, estado: 'pendiente', fecha: addDays(today, -9) }],
    unidades,
  };
}

/**
 * Puts the sample chain in the browser, and the state «Adjudicada» in the portfolio, for the sample project of the
 * simulated API. Only what is not there yet: whatever the person saved is never overwritten.
 */
export function seedInmobiliariaEjemplo(storage: Storage | null = safeStorage(), today: Day = todayDay()): void {
  if (!storage) return;
  try {
    if (storage.getItem(inmobiliariaKey(EJEMPLO_CONDOMINIO_ID)) === null) {
      storage.setItem(inmobiliariaKey(EJEMPLO_CONDOMINIO_ID), JSON.stringify(ejemploCadena(today)));
    }
    const cartera = readCartera(storage.getItem(CARTERA_KEY));
    if (!cartera.projects[EJEMPLO_CONDOMINIO_ID]?.estado) {
      const projects = { ...cartera.projects, [EJEMPLO_CONDOMINIO_ID]: { ...cartera.projects[EJEMPLO_CONDOMINIO_ID], estado: 'adjudicada' } };
      storage.setItem(CARTERA_KEY, JSON.stringify({ ...cartera, projects }));
    }
  } catch {
    // The browser refuses to save: the sample just does not show.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
