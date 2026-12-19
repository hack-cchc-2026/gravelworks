import type { Day } from '../gestion/dates';

/** «Planta» works for the company; «Contratista» is hired by work, by hour or for a lump sum. */
export const TIPOS = ['planta', 'contratista'] as const;
export type Tipo = (typeof TIPOS)[number];

export const TIPO_LABEL: Record<Tipo, string> = { planta: 'Planta', contratista: 'Contratista' };

export const CONTRATOS = ['por-obra', 'por-hora', 'suma-alzada'] as const;
export type Contrato = (typeof CONTRATOS)[number];

export const CONTRATO_LABEL: Record<Contrato, string> = {
  'por-obra': 'Por obra',
  'por-hora': 'Por hora',
  'suma-alzada': 'A suma alzada',
};

/** What a rate is counted in. The money and the thing it pays for travel together, so a rate is never read alone. */
export const UNIDADES_TARIFA = ['CLP por hora', 'CLP por día', 'CLP por m²', 'CLP por m³', 'CLP por kg', 'CLP por obra', 'CLP total', 'UF por hora', 'UF por obra', 'UF total'] as const;

/** A person of the company, whatever the project. A project team is made of links to these. */
export type PersonaDirectorio = {
  id: string;
  nombre: string;
  cargo: string;
  area: string;
  correo: string;
  telefono: string;
  /** What a project contact said that is neither an email nor a phone, kept so nothing is lost. */
  notas: string;
  tipo: Tipo;
  activo: boolean;
  // Only for a «Contratista»; empty or `null` for «Planta».
  empresa: string;
  rutEmpresa: string;
  especialidad: string;
  contrato: Contrato | null;
  tarifa: number | null;
  tarifaUnidad: string;
  contratoDesde: Day | null;
  contratoHasta: Day | null;
};

/** The last notice made to a person: the day and how many tasks it had. */
export type Aviso = { fecha: Day; tareas: number };

export type EquipoState = {
  personas: PersonaDirectorio[];
  /** The person who uses this browser, chosen in the directory. There is no login. */
  yoId: string | null;
  /** By directory id. */
  avisos: Record<string, Aviso>;
};

export const EMPTY_EQUIPO: EquipoState = { personas: [], yoId: null, avisos: {} };

export function personaVacia(id: string): PersonaDirectorio {
  return {
    id,
    nombre: '',
    cargo: '',
    area: '',
    correo: '',
    telefono: '',
    notas: '',
    tipo: 'planta',
    activo: true,
    empresa: '',
    rutEmpresa: '',
    especialidad: '',
    contrato: null,
    tarifa: null,
    tarifaUnidad: '',
    contratoDesde: null,
    contratoHasta: null,
  };
}
