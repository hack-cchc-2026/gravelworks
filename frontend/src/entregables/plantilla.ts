import type { Day } from '../gestion/dates';
import { newId, vencimientoPorDefecto } from './model';
import type { Entregable, SobreEntregable } from './types';

/** What every simulated reading says about itself, so nobody takes it for a real reading. */
export const AVISO_SIMULADO = 'Lista típica de licitación de obra: revisa cada fuente con tus bases';

type Plantilla = { nombre: string; requisito: string; fuente: string; sobre: SobreEntregable };

/** What a typical public tender of works in Chile asks for in each envelope. The sources are plausible, not read. */
export const PLANTILLA_BASES: readonly Plantilla[] = [
  {
    sobre: 'administrativo',
    nombre: 'Boleta de garantía de seriedad de la oferta',
    requisito: 'Boleta bancaria o vale vista, pagadera a la vista, por el monto de las bases y con vigencia mínima sobre el cierre.',
    fuente: 'Bases administrativas, punto 8.2',
  },
  {
    sobre: 'administrativo',
    nombre: 'Declaración jurada simple de inhabilidades',
    requisito: 'Declara no tener las inhabilidades de la ley de compras públicas ni deudas laborales o previsionales.',
    fuente: 'Bases administrativas, punto 8.4',
  },
  {
    sobre: 'administrativo',
    nombre: 'Certificado de inscripción en el registro de contratistas',
    requisito: 'Inscripción vigente en la categoría y especialidad que piden las bases.',
    fuente: 'Bases administrativas, punto 6.1',
  },
  {
    sobre: 'administrativo',
    nombre: 'Antecedentes legales de la empresa',
    requisito: 'Escritura de constitución, vigencia de la sociedad y poderes del representante legal.',
    fuente: 'Bases administrativas, punto 8.5',
  },
  {
    sobre: 'administrativo',
    nombre: 'Certificado de antecedentes laborales y previsionales',
    requisito: 'Certificado F30-1 de la Dirección del Trabajo, con fecha reciente.',
    fuente: 'Bases administrativas, punto 8.6',
  },
  {
    sobre: 'tecnico',
    nombre: 'Experiencia de la empresa en obras similares',
    requisito: 'Listado de obras terminadas en los últimos años, con certificados de buen término de los mandantes.',
    fuente: 'Bases administrativas, punto 9.1',
  },
  {
    sobre: 'tecnico',
    nombre: 'Currículos del equipo profesional',
    requisito: 'Jefe de obra, prevencionista y administrador, con título y años de experiencia.',
    fuente: 'Bases administrativas, punto 9.2',
  },
  {
    sobre: 'tecnico',
    nombre: 'Metodología de trabajo y programa de obra',
    requisito: 'Cómo se ejecutará la obra, instalaciones, frentes de trabajo y control de calidad.',
    fuente: 'Bases técnicas, punto 3.1',
  },
  {
    sobre: 'tecnico',
    nombre: 'Carta Gantt',
    requisito: 'Programación de la obra por partida, dentro del plazo máximo de las bases.',
    fuente: 'Bases técnicas, punto 3.2',
  },
  {
    sobre: 'tecnico',
    nombre: 'Plan de seguridad y prevención de riesgos',
    requisito: 'Plan firmado por el prevencionista, con los riesgos de la obra y sus medidas.',
    fuente: 'Bases técnicas, punto 3.5',
  },
  {
    sobre: 'economico',
    nombre: 'Itemizado o presupuesto detallado',
    requisito: 'Todas las partidas del formato oficial, con cantidad, unidad, precio unitario y total.',
    fuente: 'Bases administrativas, punto 10.1',
  },
  {
    sobre: 'economico',
    nombre: 'Análisis de precios unitarios',
    requisito: 'Un análisis por partida, con materiales, mano de obra, equipos y rendimientos.',
    fuente: 'Bases administrativas, punto 10.2',
  },
  {
    sobre: 'economico',
    nombre: 'Oferta económica',
    requisito: 'Formulario de oferta firmado, con el monto total y el plazo ofertado.',
    fuente: 'Bases administrativas, punto 10.3',
  },
];

/**
 * The list a simulated reading of the bases proposes. Every item is pending, nobody is in charge, and it expires two
 * days before the closing of Gestión (or has no date while the closing is not set).
 */
export function leerBasesSimulado(cierre: Day | null, nextId: () => string = newId): Entregable[] {
  const vencimiento = vencimientoPorDefecto(cierre);
  return PLANTILLA_BASES.map((item) => ({
    id: nextId(),
    nombre: item.nombre,
    requisito: item.requisito,
    fuente: item.fuente,
    sobre: item.sobre,
    responsableId: null,
    vencimiento,
    estado: 'pendiente' as const,
    origen: 'simulada' as const,
  }));
}
