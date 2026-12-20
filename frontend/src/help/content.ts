import type { ConditionKind } from '../api/types';
import type { CurrentView } from '../app/currentView';
import { AREA_IDS, AREA_LABEL } from '../estudios/areas';

/** One short block of the help popover: a bold title and one or two sentences. */
export type HelpSection = {
  title: string;
  text: string;
  /** Optional snippet shown under the text, in a block to copy (configuration of the MCP). */
  code?: string;
};

/** What the editor shows right now. `hasScale` is `null` while the sheet is loading. */
export type EditorHelpState = {
  hasScale: boolean | null;
  /** Kind of the active condition, or `null` when none is active. */
  activeKind: ConditionKind | null;
};

const SEARCH: HelpSection = {
  title: 'Buscar',
  text: 'Pulsa / para buscar proyectos y, dentro de uno, sus hojas y partidas.',
};

/** The entry to paste in the agent's MCP configuration (Claude Desktop or Claude Code). */
export const MCP_CONFIG = JSON.stringify(
  {
    mcpServers: {
      gravelworks: {
        command: 'node',
        args: ['RUTA/integrations/mcp/bin/gravelworks-mcp.mjs'],
        env: { GW_API_URL: 'http://127.0.0.1:8000/api' },
      },
    },
  },
  null,
  2,
);

/** Help of the projects list. Exported for its test. */
export const MCP_HELP: HelpSection = {
  title: 'Trabaja desde Revit o AutoCAD con tu agente',
  text: 'Agrega esta entrada a la configuración de tu agente (Claude Desktop o Claude Code), junto al servidor MCP de Autodesk, y cambia RUTA por la carpeta de GravelWorks. Tu agente podrá leer las partidas y las cantidades, y crear partidas solo si se lo pides. La guía completa está en integrations/mcp/README.md.',
  code: MCP_CONFIG,
};

const PROJECTS: HelpSection[] = [
  {
    title: 'Proyectos',
    text: 'Cada proyecto reúne sus planos, sus partidas y sus cantidades. Ábrelo para ver sus hojas.',
  },
  { title: 'Nuevo proyecto', text: 'Ponle un nombre y después sube sus planos en PDF, JPG, PNG o DWG.' },
  SEARCH,
  MCP_HELP,
];

const RESUMEN: HelpSection[] = [
  { title: 'Resumen', text: 'El avance del proyecto en una pantalla: lo medido, lo presupuestado y lo que falta para licitar.' },
  { title: 'Alertas', text: 'Cada alerta lleva a la pestaña donde se resuelve. Lo que no aparece es porque ese módulo aún no tiene datos.' },
  SEARCH,
];

const PROJECT: HelpSection[] = [
  {
    title: 'Hojas',
    text: 'Cada página de un plano es una hoja. Abre una lista para medir sobre ella; para cambiarle el nombre, usa «Más acciones» (⋮) de su fila.',
  },
  {
    title: 'Subir archivos',
    text: 'PDF, JPG, PNG o DWG de AutoCAD; un DWG se convierte a PDF antes de subirse. Quédate en la pantalla hasta que termine la transferencia; cada hoja aparece cuando queda lista.',
  },
  {
    title: 'Escala',
    text: 'Una hoja «Sin escala» no da medidas. La escala se fija en el editor, con el chip de la barra.',
  },
  { title: 'Exportar', text: 'Descarga las cantidades del proyecto en Excel o CSV, desde «Más acciones» (⋮).' },
];

const GESTION: HelpSection[] = [
  { title: 'Gestión', text: 'El estudio de la propuesta como un proyecto: cada tarea tiene responsable, sobre y fecha límite, contadas hacia atrás desde el cierre. El cronograma junta lo que vence antes del cierre: fechas clave, tareas, entregables y cotizaciones.' },
  { title: 'Estados', text: 'Acusó recibo no es entregada: la tarea sigue abierta hasta que llega el documento. Al entregarla se anota el documento o el enlace.' },
  { title: 'Tareas típicas', text: 'Propone las tareas de siempre con fechas calculadas desde el cierre. Quedan como propuesta hasta que las aceptes.' },
  { title: 'Copiar solicitud', text: 'Arma el correo para pedirle el documento a quien corresponde y lo copia. No envía nada y la tarea pasa a Solicitada.' },
];

const ENTREGABLES: HelpSection[] = [
  { title: 'Entregables', text: 'Lo que las bases piden entregar en cada sobre: administrativo, técnico y económico. Cada uno tiene responsable, vencimiento y estado.' },
  { title: 'Cargar desde las bases', text: 'Arma una lista típica de licitación de obra. No lee tus bases: revisa cada fuente contra ellas. Si ya hay entregables, pide confirmación antes de reemplazarlos.' },
  { title: 'Responsables y fechas', text: 'Los responsables son el equipo de Gestión. Cada entregable vence, por defecto, dos días antes del cierre que anotaste en Gestión.' },
  { title: 'Vencidos', text: 'Un entregable vence cuando pasa su fecha y no está Listo ni Entregado. Los vencidos también salen como alerta en el Resumen.' },
];

const NORMA: HelpSection[] = [
  { title: 'Revisión de norma', text: 'Compara lo medido en una hoja con reglas de la Ordenanza General de Urbanismo y Construcciones (OGUC), cada una con su artículo. Es orientativa: no reemplaza la revisión de un profesional ni de la DOM.' },
  { title: 'Los cuatro estados', text: 'Cumple y No cumple solo se dicen cuando el plano lo prueba. Lo demás es No verificable con este plano, con el motivo, o No aplica según el tipo de edificación. Lo no verificable no cuenta como cumplido ni como incumplido.' },
  { title: 'Tipo de edificación', text: 'El plano no dice para qué es el edificio. Elígelo arriba: de eso depende qué reglas te alcanzan.' },
  { title: 'Qué datos usa', text: 'Las dimensiones de las partidas con formas en la hoja: muros, puertas, pasillos, escaleras y rampas. La partida dice su alto o su ancho, que no siempre es lo que mide el artículo (la altura de piso a cielo, el ancho libre con su carga de ocupación): en ese caso se muestra lo que dice la partida y la regla queda No verificable con este plano.' },
];

/** Help of the review tab. Exported for its test. */
export const REVISION: HelpSection[] = [
  { title: 'Inconsistencias', text: 'Lo que no cuadra entre los datos del proyecto, de la más grave a la menos. Cada una enlaza a la pestaña donde se corrige.' },
  { title: 'Supuestos y preguntas', text: 'Lo que la aplicación da por cierto y no está respaldado. Cada supuesto trae la pregunta para el mandante: agrégala a Pendientes o márcalo como ya sabido.' },
  { title: 'Meta', text: 'Bajar los supuestos abiertos antes del cierre que anotaste en Gestión.' },
];

const ITEMIZADO: HelpSection[] = [
  { title: 'Itemizado', text: 'Cantidad por precio unitario de cada partida. La suma es el costo directo.' },
  { title: 'Precios', text: 'Escribe el precio unitario de cada fila. Una fila sin precio no suma al costo directo.' },
  { title: 'Hojas', text: 'Cada fila enlaza a las hojas donde se midió, con su partida ya activa.' },
];

/** Help of the materials tab. Exported for its test. */
export const MATERIALES: HelpSection[] = [
  {
    title: 'Materiales',
    text: 'Cada partida declara sus materiales: cuánto lleva por unidad de una de sus cantidades, con su grado, o marca, modelo y color.',
  },
  { title: 'Total', text: 'Se suma el mismo material, especificación y unidad, desglosado por elemento. La pérdida se aplica a cada material.' },
  { title: 'Sin escala', text: 'Si una partida no está medida, su material queda en «—» con el motivo. Sin especificación dice «Falta especificar».' },
];

/** Help of the list of studies. Exported for its test. */
export const ESTUDIOS: HelpSection[] = [
  { title: 'Estudios', text: 'Cada estudio del equipo con su tipo, su mandante, su estado, su cierre y su avance. Filtra por tipo y estado arriba a la derecha.' },
  {
    title: 'Avance por área',
    text: `Las nueve barras de cada estudio son sus áreas, en este orden: ${AREA_IDS.map((area) => AREA_LABEL[area]).join(', ')}. Pasa el puntero sobre una barra para ver su área y su avance; una barra vacía es un área sin nada contado.`,
  },
];

/** Help of the value chain of a development (inmobiliaria). Exported for its test. */
export const INMOBILIARIA: HelpSection[] = [
  { title: 'Cadena', text: 'Las etapas de la obra hasta la postventa, con sus hitos, su presupuesto y su avance. La desviación compara el costo proyectado con el presupuestado.' },
  { title: 'Ventas', text: 'Cada unidad con su precio en UF y su estado, de la promesa a la entrega. «Crédito» marca las que el comprador paga con crédito hipotecario.' },
  {
    title: 'Garantías legales',
    text: 'Artículo 18 de la Ley General de Urbanismo y Construcciones (Ley 20.016): 10 años para la estructura soportante, 5 para elementos constructivos e instalaciones y 3 para terminaciones. Corren desde la recepción municipal definitiva, que se llena sola al cumplir ese hito en la cadena. Los años se pueden editar; confírmalos con tu asesor legal.',
  },
];

/** Help of the cash flow tab. Exported for its test. */
export const FLUJO: HelpSection[] = [
  { title: 'Flujo de caja', text: 'Cuánta plata entra y cuándo. El monto es la oferta de Presupuesto sin IVA; si no tiene total, escribe uno a mano.' },
  { title: 'Pagos', text: 'El mandante paga cada mes según el avance. Descuenta el anticipo en proporción al avance y retiene un porcentaje, hasta el tope, que devuelve en el mes que indiques.' },
  { title: 'Curva', text: 'La curva S avanza lento al inicio y al final; la lineal, igual cada mes. El último mes cierra el contrato al peso.' },
];

const COTIZACIONES: HelpSection[] = [
  { title: 'Cotizaciones', text: 'Pide materiales a adquisiciones y especialidades completas a contratistas, y sigue quién respondió y qué falta.' },
  { title: 'Tablero', text: 'Muestra cuántos ítems tienen precio, cuáles faltan, quién no respondió y cuántos días quedan. Lo que falta no se cuenta como cero.' },
  { title: 'Comparativo', text: 'Ítems por invitados, con el menor precio marcado. «Usar este precio» lo escribe en el itemizado, solo si lo confirmas.' },
];

const SUBGERENTE: HelpSection[] = [
  { title: 'El agente', text: 'Revisa todos tus proyectos por su cuenta, decide qué es lo más importante hoy y deja cada acción preparada. Tú apruebas: nunca envía ni cambia nada sin tu clic.' },
  { title: 'Qué hace solo y qué espera tu aprobación', text: 'Solo hace lo de bajo riesgo que ocurre dentro de la app y se puede deshacer, como anotar una fecha en tu calendario. Todo lo que sale a un tercero (mandante, proveedor, banco), cambia un precio o toca plazos y dinero espera tu «Aprobar». En «Qué hace solo» puedes apagarlo por área.' },
  { title: 'El Agente', text: 'El Agente decide qué hacer hoy, en qué orden y con qué evidencia. Lo de bajo riesgo lo hace solo y lo puedes deshacer; lo de riesgo alto espera tu aprobación.' },
  { title: 'Sin envío real', text: 'No hay servidor de correo ni backend del agente: «Aprobar» abre tu correo con el borrador listo o lo copia, y el envío lo haces tú. Lo aprobado, lo pospuesto y lo descartado se guardan solo en este navegador.' },
  { title: 'Calendario y resumen', text: 'El resumen del día se baja como correo listo o como texto, y los vencimientos como archivo .ics para tu calendario.' },
  { title: 'Revit y AutoCAD', text: 'GravelWorks no los reemplaza ni los imita. Se trabajan por el MCP de GravelWorks (carpeta integrations/mcp del repositorio), junto a los servidores MCP de Autodesk: el agente lee las partidas y cantidades de aquí y crea partidas con tu confirmación. Se conecta desde Claude Desktop o Claude Code; la app no puede detectar si está conectado.' },
];

const PENDIENTES: HelpSection[] = [
  { title: 'Pendientes', text: 'Lo que no se pudo medir o falta definir, escrito como pregunta para el mandante.' },
  { title: 'Consultas', text: 'Edita cada pregunta, agrega las tuyas y márcalas como resueltas. Lo resuelto no sale al copiar ni al descargar.' },
  { title: 'Copiar y descargar', text: 'Copiar deja las consultas en el portapapeles; «Descargar CSV», en «Más acciones» (⋮), las baja en un CSV.' },
  {
    title: 'Aclaraciones',
    text: 'Cambia a Aclaraciones para registrar la respuesta oficial del mandante y las partidas que cambia. Ves la cantidad antes y después y el efecto en el costo directo; Aplicar cambio actualiza la partida solo cuando lo confirmas. Una consulta propia respondida queda Respondida. Se guardan en este navegador.',
  },
];

const VISTA_3D: HelpSection[] = [
  { title: 'Vista 3D', text: 'Lo que mediste en una hoja, levantado con el alto o el espesor de su partida. No es un modelo generado del plano.' },
  { title: 'Sin alto o espesor', text: 'Una partida a la que le falta ese dato se dibuja plana o queda fuera, y se avisa. Nunca se inventa.' },
  { title: 'Mover la vista', text: 'Arrastra para girar, usa la rueda para acercar y el botón derecho para desplazar.' },
];

const CALIBRATE = 'Para calibrar, haz clic en los dos extremos de una cota conocida del plano y escribe cuánto mide.';

function scaleSection(hasScale: boolean | null): HelpSection {
  const lead =
    hasScale === false
      ? 'Sin escala no hay medidas. Fíjala con el chip de la barra.'
      : hasScale === true
        ? 'La escala de la hoja está en el chip de la barra.'
        : 'La escala se fija con el chip de la barra.';
  return { title: 'Escala', text: `${lead} ${CALIBRATE}` };
}

/**
 * Active is not armed: a partida chosen in the search or kept after Esc is active but draws
 * nothing until it is chosen again in the panel or with «Medir» in the toolbar.
 */
const ARM = 'Elige la partida en el panel, o con el botón «Medir» de la barra, y después';

const MEASURE_TEXT: Record<ConditionKind | 'none', string> = {
  none: `${ARM} haz clic en el plano. Se miden líneas, áreas y conteos.`,
  linear: `${ARM} haz clic en cada punto del tramo. Doble clic o Esc termina.`,
  count: `${ARM} haz clic en cada elemento: cada clic suma uno. Esc termina.`,
  area: `${ARM} haz clic en cada esquina y cierra en el primer punto o con doble clic. Para un hueco: clic derecho en el área y «Agregar hueco», o H. Esc descarta.`,
};

/** With a partida active, two short sentences: which one it is, and the volume without dimensions. */
const ACTIVE_CONDITION = 'La resaltada es la activa y su total sale al lado. Si no le das dimensiones, su volumen se ve «—».';

function editorSections({ hasScale, activeKind }: EditorHelpState): HelpSection[] {
  const lead = 'Cada partida junta lo que mides con un mismo criterio, y su total sale al lado.';
  const volume = 'El volumen sale de sus dimensiones: sin ellas se guarda igual, pero se ve «—».';
  const conditions: HelpSection = {
    title: 'Partidas',
    text: activeKind ? ACTIVE_CONDITION : `${lead} ${volume}`,
  };
  const measure: HelpSection = { title: 'Medir', text: MEASURE_TEXT[activeKind ?? 'none'] };
  const view: HelpSection = {
    title: 'Vista y deshacer',
    text: 'La rueda acerca y aleja donde está el mouse. Para moverte, arrastra un lugar vacío del plano, o con la barra espaciadora o el botón del medio. Ctrl+Z deshace y el clic derecho abre las acciones, con sus atajos.',
  };
  const scale = scaleSection(hasScale);
  // Without a scale nothing is measured: that comes first.
  return hasScale === false ? [scale, conditions, measure, view] : [conditions, measure, scale, view];
}

/** Help of the screen that is open; in the editor it also follows the sheet and the active condition. */
export function helpFor(view: CurrentView['name'], state?: EditorHelpState): HelpSection[] {
  switch (view) {
    case 'project':
      return PROJECT;
    case 'gestion':
      return GESTION;
    case 'entregables':
      return ENTREGABLES;
    case 'norma':
      return NORMA;
    case 'revision':
      return REVISION;
    case 'resumen':
      return RESUMEN;
    case 'itemizado':
      return ITEMIZADO;
    case 'materiales':
      return MATERIALES;
    case 'flujo':
      return FLUJO;
    case 'cotizaciones':
      return COTIZACIONES;
    case 'pendientes':
      return PENDIENTES;
    case '3d':
      return VISTA_3D;
    case 'inmobiliaria':
      return INMOBILIARIA;
    case 'editor':
      return editorSections(state ?? { hasScale: null, activeKind: null });
    case 'subgerente':
      return SUBGERENTE;
    case 'estudios':
      return ESTUDIOS;
    case 'projects':
    case 'other':
      return PROJECTS;
  }
}
