import { addDays, type Day } from '../gestion/dates';
import { addMonths } from './model';
import { DEFAULT_SUPUESTOS, ETAPAS, type Cadena, type CostoEtapa, type EtapaId, type Hito, type Supuestos } from './types';

type Plantilla = { etapa: EtapaId; titulo: string; responsable: string; documentos: string[]; plan: (clock: Clock) => Day };

/** The three dates the milestones hang from: the award, the start of the work and its contractual end. */
type Clock = { adjudicacion: Day; inicio: Day; fin: Day; fraccion: (parte: number) => Day };

const CONTRATISTA = 'Constructora';
const MANDANTE = 'Mandante';

/** The milestones of each stage, with the day each one is planned from the dates of the contract. */
const PLANTILLA: readonly Plantilla[] = [
  { etapa: 'adjudicacion', titulo: 'Contrato de construcción firmado', responsable: MANDANTE, documentos: ['Contrato de construcción'], plan: (c) => addDays(c.adjudicacion, 15) },
  { etapa: 'adjudicacion', titulo: 'Boleta de fiel cumplimiento recibida', responsable: CONTRATISTA, documentos: ['Boleta de garantía de fiel cumplimiento'], plan: (c) => addDays(c.adjudicacion, 15) },
  { etapa: 'adjudicacion', titulo: 'Boleta de garantía del anticipo recibida', responsable: CONTRATISTA, documentos: ['Boleta de garantía del anticipo'], plan: (c) => addDays(c.adjudicacion, 15) },
  { etapa: 'adjudicacion', titulo: 'Seguro de la obra recibido', responsable: CONTRATISTA, documentos: ['Póliza de todo riesgo de construcción'], plan: (c) => addDays(c.adjudicacion, 20) },
  { etapa: 'inicio', titulo: 'Permiso de edificación vigente', responsable: MANDANTE, documentos: ['Permiso de edificación'], plan: (c) => c.adjudicacion },
  { etapa: 'inicio', titulo: 'Entrega de terreno', responsable: MANDANTE, documentos: ['Acta de entrega de terreno'], plan: (c) => c.inicio },
  { etapa: 'inicio', titulo: 'Libro de obra abierto', responsable: 'ITO', documentos: ['Libro de obra'], plan: (c) => c.inicio },
  { etapa: 'construccion', titulo: 'ITO designada', responsable: MANDANTE, documentos: [], plan: (c) => c.inicio },
  { etapa: 'construccion', titulo: 'Obra gruesa terminada', responsable: CONTRATISTA, documentos: [], plan: (c) => c.fraccion(0.55) },
  { etapa: 'construccion', titulo: 'Terminaciones terminadas', responsable: CONTRATISTA, documentos: [], plan: (c) => c.fraccion(0.9) },
  { etapa: 'construccion', titulo: 'Término de obra', responsable: CONTRATISTA, documentos: ['Acta de término de obra'], plan: (c) => c.fin },
  { etapa: 'comercializacion', titulo: 'Lanzamiento de ventas', responsable: 'Ventas', documentos: [], plan: (c) => addDays(c.adjudicacion, 30) },
  { etapa: 'comercializacion', titulo: '40 % de las unidades promesadas', responsable: 'Ventas', documentos: [], plan: (c) => c.fraccion(0.4) },
  { etapa: 'comercializacion', titulo: '70 % de las unidades promesadas', responsable: 'Ventas', documentos: [], plan: (c) => c.fraccion(0.85) },
  { etapa: 'recepcion', titulo: 'Certificados de instalaciones (SEC, sanitaria y gas)', responsable: CONTRATISTA, documentos: ['Certificado SEC', 'Certificado sanitario', 'Certificado de gas'], plan: (c) => addDays(c.fin, 20) },
  { etapa: 'recepcion', titulo: 'Recepción municipal definitiva', responsable: MANDANTE, documentos: ['Certificado de recepción definitiva'], plan: (c) => addDays(c.fin, 45) },
  { etapa: 'recepcion', titulo: 'Reglamento de copropiedad inscrito', responsable: 'Legal', documentos: ['Reglamento de copropiedad'], plan: (c) => addDays(c.fin, 45) },
  { etapa: 'escrituracion', titulo: 'Escrituras firmadas', responsable: 'Legal', documentos: [], plan: (c) => addDays(c.fin, 90) },
  { etapa: 'escrituracion', titulo: 'Unidades entregadas', responsable: 'Ventas', documentos: ['Actas de entrega'], plan: (c) => addDays(c.fin, 100) },
  { etapa: 'escrituracion', titulo: 'Saldos cobrados y créditos hipotecarios cursados', responsable: 'Finanzas', documentos: [], plan: (c) => addDays(c.fin, 120) },
  { etapa: 'postventa', titulo: 'Garantías legales activadas', responsable: 'Postventa', documentos: [], plan: (c) => addDays(c.fin, 100) },
  { etapa: 'postventa', titulo: 'Reclamos del primer año atendidos', responsable: 'Postventa', documentos: [], plan: (c) => addDays(c.fin, 465) },
  { etapa: 'postventa', titulo: 'Cierre del proyecto', responsable: MANDANTE, documentos: [], plan: (c) => addDays(c.fin, 500) },
];

export type AdjudicacionInput = {
  fecha: Day;
  contratista: string;
  /** The contract without IVA, in pesos. */
  monto: number;
  plazoMeses: number;
  origen: 'estudio' | 'manual';
  supuestos?: Partial<Supuestos>;
};

/**
 * A chain from the award of the construction. The contract, the term and the day of the award come from the study that
 * was awarded (the offer of Presupuesto and the months of the Flujo de caja). The milestones are planned from them by the
 * template above; the construction is budgeted at the contract and the other stages have no budget until someone loads it.
 * There is no construction schedule (carta Gantt) of the work in the app: the schedule of the tender in Gestión is the
 * one for the bidding, so it is not turned into milestones of the work.
 */
export function crearCadena(input: AdjudicacionInput): Cadena {
  const { fecha, plazoMeses } = input;
  const inicio = addDays(fecha, 30);
  const fin = addMonths(inicio, plazoMeses);
  const total = plazoMeses * 30;
  const clock: Clock = { adjudicacion: fecha, inicio, fin, fraccion: (parte) => addDays(inicio, Math.round(total * parte)) };
  const hitos: Hito[] = PLANTILLA.map((item, index) => ({
    id: `h${String(index + 1).padStart(2, '0')}`,
    etapa: item.etapa,
    titulo: item.titulo,
    responsable: item.responsable,
    plan: item.plan(clock),
    real: null,
    estado: 'pendiente',
    documentos: [...item.documentos],
  }));
  const costos = Object.fromEntries(ETAPAS.map((etapa): [EtapaId, CostoEtapa] => [etapa, { presupuestado: etapa === 'construccion' ? input.monto : null, real: 0 }])) as Record<EtapaId, CostoEtapa>;
  return {
    adjudicacion: { fecha, contratista: input.contratista, monto: input.monto, plazoMeses, origen: input.origen },
    supuestos: { ...DEFAULT_SUPUESTOS, ...input.supuestos },
    hitos,
    costos,
    pagos: [],
    ordenes: [],
    multas: [],
    unidades: [],
    reclamos: [],
    recepcionDefinitiva: null,
  };
}
