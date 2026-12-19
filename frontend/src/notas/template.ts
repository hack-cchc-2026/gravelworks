import type { Nota, NotaSection } from './model';

type TemplateNota = { section: NotaSection; title: string; text: string };

/**
 * The notes a budget in Chile usually carries. Every text has a field between brackets to fill in, so a template
 * that was just loaded is not «complete»: the person has to read it and set the value of this tender.
 */
export const NOTAS_TEMPLATE: readonly TemplateNota[] = [
  { section: 'generales', title: 'Validez de la oferta', text: 'Esta oferta tiene una validez de [30] días corridos desde la fecha de cierre de la licitación.' },
  { section: 'generales', title: 'Moneda y reajuste', text: 'Los precios están en [pesos chilenos] y [no se reajustan / se reajustan según IPC] durante el contrato.' },
  { section: 'generales', title: 'Forma de pago', text: 'Se pagan [estados de pago mensuales] por avance, a [30] días desde su aprobación, con una retención de [5] %.' },
  { section: 'generales', title: 'Plazo de ejecución', text: 'El plazo de ejecución es de [12] meses corridos desde la entrega de terreno.' },
  { section: 'generales', title: 'Exclusiones generales', text: 'No incluye [permisos municipales, derechos y empalmes definitivos, trámites ante servicios].' },
  { section: 'generales', title: 'Lo que no incluye', text: 'Quedan fuera de esta oferta [mobiliario, equipamiento, paisajismo y obras exteriores no indicadas en los planos].' },
  { section: 'tecnicas', title: 'Supuestos de cubicación', text: 'Las cantidades salen de la medición sobre los planos de [la última revisión de cada hoja]; los desperdicios considerados son [5] %.' },
  { section: 'tecnicas', title: 'Especificaciones asumidas', text: 'Donde las bases no especifican, se asume [hormigón H25, acero A630-420H y terminaciones estándar].' },
  { section: 'tecnicas', title: 'Partidas con alternativa', text: 'Las partidas [indicar cuáles] tienen una alternativa técnica; la oferta considera la [opción base].' },
  { section: 'tecnicas', title: 'Sujeto a aclaración', text: 'Queda sujeto a aclaración del mandante: [indicar los puntos]. Si cambian, la oferta se reajusta.' },
];

/** The notes of the template, ready to save. Each one starts without a link. */
export function templateNotas(makeId: () => string): Nota[] {
  return NOTAS_TEMPLATE.map((nota) => ({ ...nota, id: makeId(), link: null, fromTemplate: true }));
}
