import { addDays, type Day } from '../gestion/dates';
import { ejemploGestion } from '../gestion/ejemplo';
import { digitoVerificador } from './rut';
import { EMPTY_EQUIPO, personaVacia, type Contrato, type EquipoState, type PersonaDirectorio } from './types';

/** Mailboxes of a reserved domain, so a sample never points at a real address. A few people have none on purpose. */
const CORREOS: Record<string, string> = {
  'ej-estudios': 'estudios@example.com',
  'ej-tecnica': 'oficina.tecnica@example.com',
  'ej-contabilidad': 'contabilidad@example.com',
  'ej-legal': 'legal@example.com',
};

/**
 * The contractors of the sample, by specialty: two or three each, with plainly made-up names. The names of the
 * specialties are the ones of the material quotes, so a contractor and the prices asked for its trade match.
 */
const ESPECIALIDADES: { especialidad: string; slug: string; empresas: string[]; contrato: Contrato; tarifa: number; unidad: string }[] = [
  { especialidad: 'Hormigón', slug: 'hormigon', empresas: ['Hormigones Alfa Ejemplo SpA', 'Premezclados Beta Ejemplo Ltda', 'Hormigón Gamma Ejemplo SpA'], contrato: 'por-obra', tarifa: 118_000, unidad: 'CLP por m³' },
  { especialidad: 'Acero de refuerzo', slug: 'acero', empresas: ['Aceros Alfa Ejemplo SpA', 'Fierros Beta Ejemplo Ltda'], contrato: 'por-obra', tarifa: 1_150, unidad: 'CLP por kg' },
  { especialidad: 'Moldajes', slug: 'moldajes', empresas: ['Moldajes Alfa Ejemplo SpA', 'Encofrados Beta Ejemplo Ltda', 'Moldajes Gamma Ejemplo SpA'], contrato: 'por-obra', tarifa: 14_500, unidad: 'CLP por m²' },
  { especialidad: 'Albañilería', slug: 'albanileria', empresas: ['Albañilería Alfa Ejemplo SpA', 'Maestros Beta Ejemplo Ltda'], contrato: 'suma-alzada', tarifa: 18_500_000, unidad: 'CLP total' },
  { especialidad: 'Yeso cartón', slug: 'yeso-carton', empresas: ['Tabiques Alfa Ejemplo SpA', 'Yeso Cartón Beta Ejemplo Ltda'], contrato: 'por-obra', tarifa: 9_800, unidad: 'CLP por m²' },
  { especialidad: 'Ventanas de aluminio', slug: 'ventanas', empresas: ['Ventanas Alfa Ejemplo SpA', 'Aluminios Beta Ejemplo Ltda', 'Cristales Gamma Ejemplo SpA'], contrato: 'por-obra', tarifa: 62_000, unidad: 'CLP por m²' },
  { especialidad: 'Cerámicos', slug: 'ceramicos', empresas: ['Cerámicos Alfa Ejemplo SpA', 'Revestimientos Beta Ejemplo Ltda'], contrato: 'por-obra', tarifa: 11_200, unidad: 'CLP por m²' },
  { especialidad: 'Pinturas', slug: 'pinturas', empresas: ['Pinturas Alfa Ejemplo SpA', 'Terminaciones Beta Ejemplo Ltda', 'Pintores Gamma Ejemplo SpA'], contrato: 'por-obra', tarifa: 4_300, unidad: 'CLP por m²' },
  { especialidad: 'Cubierta', slug: 'cubierta', empresas: ['Cubiertas Alfa Ejemplo SpA', 'Techumbres Beta Ejemplo Ltda'], contrato: 'suma-alzada', tarifa: 24_000_000, unidad: 'CLP total' },
  { especialidad: 'Instalaciones sanitarias', slug: 'sanitarias', empresas: ['Sanitarias Alfa Ejemplo SpA', 'Gasfitería Beta Ejemplo Ltda', 'Instalaciones Gamma Ejemplo SpA'], contrato: 'por-hora', tarifa: 14_000, unidad: 'CLP por hora' },
];

/** A made-up RUT with its check digit right, from a number: 76.000.123-K style. */
const rutFicticio = (numero: number): string => {
  const body = String(numero);
  return `${body.slice(0, 2)}.${body.slice(2, 5)}.${body.slice(5)}-${digitoVerificador(body)}`;
};

function contratistasPorEspecialidad(today: Day): PersonaDirectorio[] {
  let n = 0;
  return ESPECIALIDADES.flatMap((grupo) =>
    grupo.empresas.map((empresa, index): PersonaDirectorio => {
      n += 1;
      return {
        ...personaVacia(`dir-ej-${grupo.slug}-${index + 1}`),
        nombre: empresa,
        cargo: `Contratista de ${grupo.especialidad.toLowerCase()}`,
        area: 'Adquisiciones',
        correo: `${grupo.slug}${index + 1}@example.com`,
        telefono: `+56 2 2555 ${String(1000 + n)}`,
        tipo: 'contratista',
        empresa,
        rutEmpresa: rutFicticio(76_100_000 + n * 1_111),
        especialidad: grupo.especialidad,
        contrato: grupo.contrato,
        // The second and third companies of a trade charge a little more, so a comparison has something to compare.
        tarifa: Math.round(grupo.tarifa * (1 + index * 0.06) * 100) / 100,
        tarifaUnidad: grupo.unidad,
        contratoDesde: addDays(today, -90),
        contratoHasta: addDays(today, 120 + index * 30),
      };
    }),
  );
}

/**
 * The sample directory of the simulated app: the people of the sample tender of Gestión, as staff, and two
 * contractors with made-up companies, and contractors of each trade of a building. Generic roles, no real person.
 */
export function ejemploDirectorio(today: Day): EquipoState {
  const planta: PersonaDirectorio[] = ejemploGestion(today).equipo.map((persona) => ({
    ...personaVacia(`dir-${persona.id}`),
    nombre: persona.nombre,
    cargo: persona.nombre,
    area: persona.area,
    correo: CORREOS[persona.id] ?? '',
  }));

  const dibujante: PersonaDirectorio = {
    ...personaVacia('dir-ej-dibujante'),
    nombre: 'Dibujante proyectista',
    cargo: 'Dibujante proyectista a honorarios',
    area: 'Oficina técnica',
    correo: 'dibujante@example.com',
    telefono: '+56 9 5555 0101',
    tipo: 'contratista',
    empresa: 'Honorarios, persona natural',
    especialidad: 'Planos y detalles de arquitectura',
    contrato: 'por-hora',
    tarifa: 12_000,
    tarifaUnidad: 'CLP por hora',
    contratoDesde: addDays(today, -60),
    contratoHasta: addDays(today, 45),
  };

  const cubicacion: PersonaDirectorio = {
    ...personaVacia('dir-ej-cubicacion'),
    nombre: 'Cubicaciones Ejemplo SpA',
    cargo: 'Empresa de cubicación',
    area: 'Estudios',
    correo: 'cubicaciones@example.com',
    telefono: '+56 2 2555 0102',
    tipo: 'contratista',
    empresa: 'Cubicaciones Ejemplo SpA',
    rutEmpresa: '76.123.456-0',
    especialidad: 'Cubicación de obras civiles y edificación',
    contrato: 'por-obra',
    tarifa: 3.5,
    tarifaUnidad: 'UF por obra',
    contratoDesde: addDays(today, -30),
    contratoHasta: addDays(today, 20),
  };

  return { ...EMPTY_EQUIPO, personas: [...planta, dibujante, cubicacion, ...contratistasPorEspecialidad(today)] };
}
