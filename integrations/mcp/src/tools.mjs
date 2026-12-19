// The tools the GravelWorks MCP server exposes. Names and texts are in Spanish on purpose:
// the agent reads them while it also talks to Autodesk's Revit and AutoCAD servers.

const KIND_TO_ES = { linear: 'lineal', area: 'área', count: 'conteo' };
const KIND_FROM_ES = { lineal: 'linear', area: 'area', conteo: 'count' };
const QUANTITY_ES = {
  lineLength: 'longitud',
  areaNoBackouts: 'área sin huecos',
  areaGross: 'área bruta',
  count: 'conteo',
  surfaceAreaSingleSide: 'superficie de una cara',
  volume: 'volumen',
};
const SOURCES = ['Revit', 'AutoCAD'];

const UNITS_NOTE =
  'Cada cantidad trae su unidad (por ejemplo LM = metros lineales, SM = metros cuadrados, M3 = metros cúbicos, EA = unidades); ' +
  'léela antes de comparar con los datos de Revit o AutoCAD y convierte si hace falta.';

// --- Validation of the arguments against the (small) JSON Schema subset the tools use -------------

/** Returns a Spanish message when the arguments do not fit the schema, or null when they do. */
export function validateArgs(schema, args) {
  const value = args ?? {};
  if (typeof value !== 'object' || Array.isArray(value)) return 'Los argumentos deben ser un objeto.';
  const props = schema.properties ?? {};
  for (const key of Object.keys(value)) {
    if (!(key in props)) return `El argumento «${key}» no existe en esta herramienta.`;
  }
  for (const key of schema.required ?? []) {
    if (value[key] === undefined || value[key] === null) return `Falta el argumento «${key}».`;
  }
  for (const [key, spec] of Object.entries(props)) {
    const item = value[key];
    if (item === undefined) continue;
    if (spec.type === 'string') {
      if (typeof item !== 'string') return `«${key}» debe ser texto.`;
      const text = item.trim();
      if (spec.minLength && text.length < spec.minLength) return `«${key}» no puede ir vacío.`;
      if (spec.maxLength && text.length > spec.maxLength) return `«${key}» no puede pasar de ${spec.maxLength} caracteres.`;
      if (spec.enum && !spec.enum.includes(item)) return `«${key}» debe ser uno de: ${spec.enum.join(', ')}.`;
      if (spec.pattern && !new RegExp(spec.pattern).test(item)) return `«${key}» no tiene el formato esperado${spec.example ? ` (por ejemplo ${spec.example})` : ''}.`;
    } else if (spec.type === 'number') {
      if (typeof item !== 'number' || !Number.isFinite(item)) return `«${key}» debe ser un número.`;
      if (spec.minimum !== undefined && item < spec.minimum) return `«${key}» no puede ser menor que ${spec.minimum}.`;
    }
  }
  return null;
}

// --- Helpers ---------------------------------------------------------------------------------------

const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

/** «lineLength.LF» -> { cantidad: 'longitud', unidad: 'LF', clave: 'lineLength.LF' }. */
function describeQuantityKey(qkey) {
  const [type, uom = ''] = String(qkey).split('.');
  return { cantidad: QUANTITY_ES[type] ?? type, unidad: uom, clave: qkey };
}

function describeCondition(condition) {
  return {
    id: condition.id,
    nombre: condition.name,
    tipo: KIND_TO_ES[condition.kind] ?? condition.kind,
    color: condition.color,
    notas: condition.notes ?? null,
  };
}

const idProp = (what) => ({ type: 'string', minLength: 1, description: `Id ${what} (lo da ${what === 'del proyecto' ? 'listar_proyectos' : 'listar_hojas'}).` });
const projectIdProp = idProp('del proyecto');

function formatReference(n) {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

/** The note of a partida that comes from a CAD/BIM model. */
export function buildNote({ origen, detalle_origen, cantidad_referencia, unidad_referencia, notas }) {
  const parts = [];
  if (origen) parts.push(`Desde ${origen}: ${detalle_origen.trim()}`);
  if (cantidad_referencia !== undefined) {
    const unit = unidad_referencia ? ` ${unidad_referencia.trim()}` : '';
    parts.push(`Referencia del ${origen ?? 'modelo'}: ${formatReference(cantidad_referencia)}${unit} (no es una medición del plano)`);
  }
  if (notas) parts.push(notas.trim());
  return parts.length ? `${parts.join('. ')}.`.replace(/\.\.$/, '.') : null;
}

// --- Tools -----------------------------------------------------------------------------------------

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const tools = [
  {
    name: 'listar_proyectos',
    title: 'Listar proyectos',
    description: 'Lista los proyectos de GravelWorks con su id y su nombre. Solo lee; no modifica nada. Empieza por aquí para conseguir el proyecto_id que piden las demás herramientas.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ,
    async handler(_args, api) {
      const projects = await api.listProjects();
      return text(projects.map((p) => ({ id: p.id, nombre: p.name, creado: p.created_at })));
    },
  },
  {
    name: 'listar_hojas',
    title: 'Listar hojas de un proyecto',
    description: 'Lista las hojas (páginas de los planos) de un proyecto, con su estado y si tienen escala. Solo lee; no modifica nada.',
    inputSchema: { type: 'object', properties: { proyecto_id: projectIdProp }, required: ['proyecto_id'], additionalProperties: false },
    annotations: READ,
    async handler({ proyecto_id }, api) {
      const pages = await api.listPages(proyecto_id);
      return text(
        pages.map((p) => ({
          id: p.id,
          numero: p.page_number,
          nombre: p.name,
          estado: { pending: 'pendiente', ready: 'lista', failed: 'falló' }[p.status] ?? p.status,
          con_escala: p.scale !== null,
          escala: p.scale ? { valor: p.scale.value, origen: p.scale.source } : null,
        })),
      );
    },
  },
  {
    name: 'leer_partidas',
    title: 'Leer partidas con sus cantidades',
    description:
      'Devuelve las partidas (conditions) de un proyecto con sus cantidades totales medidas en los planos, las hojas medidas y las que faltan por medir. Solo lee; no modifica nada. ' +
      UNITS_NOTE,
    inputSchema: { type: 'object', properties: { proyecto_id: projectIdProp }, required: ['proyecto_id'], additionalProperties: false },
    annotations: READ,
    async handler({ proyecto_id }, api) {
      const [conditions, totals] = await Promise.all([api.listConditions(proyecto_id), api.projectQuantities(proyecto_id)]);
      return text(
        conditions.map((c) => ({
          ...describeCondition(c),
          cantidades: totals
            .filter((t) => t.condition_id === c.id)
            .map((t) => ({
              ...describeQuantityKey(t.qkey),
              total: t.total,
              hojas_medidas: t.measured_pages,
              hojas_sin_medir: t.unmeasured_pages,
              avisos: t.warnings,
            })),
        })),
      );
    },
  },
  {
    name: 'leer_cubicacion_de_hoja',
    title: 'Leer la cubicación de una hoja',
    description:
      'Devuelve lo medido en una hoja: por partida, cuántas formas se dibujaron y cada medición (valor, o el motivo por el que no se pudo medir). Solo lee; no modifica nada. ' +
      UNITS_NOTE,
    inputSchema: { type: 'object', properties: { hoja_id: idProp('de la hoja') }, required: ['hoja_id'], additionalProperties: false },
    annotations: READ,
    async handler({ hoja_id }, api) {
      const takeoff = await api.pageTakeoff(hoja_id);
      const conditions = await api.listConditions(takeoff.page.project_id);
      const byId = new Map(conditions.map((c) => [c.id, c]));
      const ids = new Set([...takeoff.shapes.map((s) => s.condition_id), ...takeoff.measurements.map((m) => m.condition_id)]);
      const partidas = [...ids].map((id) => {
        const condition = byId.get(id);
        return {
          partida_id: id,
          nombre: condition?.name ?? null,
          tipo: condition ? (KIND_TO_ES[condition.kind] ?? condition.kind) : null,
          formas: takeoff.shapes.filter((s) => s.condition_id === id).length,
          mediciones: takeoff.measurements
            .filter((m) => m.condition_id === id)
            .map((m) => ({
              ...describeQuantityKey(m.qkey),
              valor: m.value,
              motivo_sin_medir: m.value === null ? (m.reason ?? 'sin motivo informado') : null,
              avisos: m.warnings,
            })),
        };
      });
      return text({
        hoja: { id: takeoff.page.id, nombre: takeoff.page.name, con_escala: takeoff.page.scale !== null },
        partidas,
      });
    },
  },
  {
    name: 'exportar_csv',
    title: 'Exportar las cantidades en CSV',
    description:
      'Devuelve el CSV de cantidades de un proyecto (una fila por partida y hoja, y una fila TOTAL por cantidad), tal como lo descarga la app. Solo lee; no escribe ningún archivo ni modifica datos. ' +
      UNITS_NOTE,
    inputSchema: { type: 'object', properties: { proyecto_id: projectIdProp }, required: ['proyecto_id'], additionalProperties: false },
    annotations: READ,
    async handler({ proyecto_id }, api) {
      return text(await api.exportCsv(proyecto_id));
    },
  },
  {
    name: 'crear_partida',
    title: 'Crear una partida (modifica datos)',
    description:
      'MODIFICA DATOS: crea una partida nueva en un proyecto de GravelWorks. Úsala solo cuando la persona lo pidió. ' +
      'Si ya existe una partida con ese nombre en el proyecto, no crea otra y devuelve la existente. ' +
      'Con «origen» y «detalle_origen» deja la nota «Desde Revit: <tipo>» o «Desde AutoCAD: <capa>». ' +
      'La cantidad del CAD o del modelo no se guarda como medición: el backend solo mide sobre los planos. ' +
      'Con «cantidad_referencia» queda escrita en la nota como referencia, y la medición real se hace después en el plano.',
    inputSchema: {
      type: 'object',
      properties: {
        proyecto_id: projectIdProp,
        nombre: { type: 'string', minLength: 1, maxLength: 255, description: 'Nombre de la partida, por ejemplo «Muro de hormigón 20 cm».' },
        tipo: { type: 'string', enum: Object.keys(KIND_FROM_ES), description: 'lineal (largos), area (superficies) o conteo (unidades).' },
        origen: { type: 'string', enum: SOURCES, description: 'Programa de donde viene el dato.' },
        detalle_origen: { type: 'string', minLength: 1, maxLength: 200, description: 'Tipo de elemento de Revit o capa de AutoCAD.' },
        cantidad_referencia: { type: 'number', minimum: 0, description: 'Cantidad que informó el modelo o el DWG; queda solo como nota.' },
        unidad_referencia: { type: 'string', minLength: 1, maxLength: 20, description: 'Unidad de la cantidad de referencia, por ejemplo m, m2, m3 o un.' },
        color: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$', example: '#1F77B4', description: 'Color en hexadecimal; opcional.' },
        notas: { type: 'string', maxLength: 1000, description: 'Texto libre que se agrega a la nota; opcional.' },
      },
      required: ['proyecto_id', 'nombre', 'tipo'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    validate(args) {
      if (args.origen && !args.detalle_origen) return 'Con «origen» hay que indicar «detalle_origen» (el tipo de Revit o la capa de AutoCAD).';
      if (args.detalle_origen && !args.origen) return 'Con «detalle_origen» hay que indicar «origen» (Revit o AutoCAD).';
      if (args.cantidad_referencia !== undefined && !args.origen) return 'Con «cantidad_referencia» hay que indicar «origen» y «detalle_origen».';
      return null;
    },
    async handler(args, api) {
      const name = args.nombre.trim();
      const existing = (await api.listConditions(args.proyecto_id)).find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
      if (existing) {
        return text({ creada: false, motivo: 'Ya existía una partida con ese nombre; no se creó otra ni se cambió.', partida: describeCondition(existing) });
      }
      const body = { name, kind: KIND_FROM_ES[args.tipo] };
      if (args.color) body.color = args.color;
      const note = buildNote(args);
      if (note) body.notes = note;
      const created = await api.createCondition(args.proyecto_id, body);
      return text({ creada: true, partida: describeCondition(created) });
    },
  },
];

export const toolsByName = new Map(tools.map((t) => [t.name, t]));

/** The public shape of a tool for `tools/list` (no handler). */
export function describeTool({ name, title, description, inputSchema, annotations }) {
  return { name, title, description, inputSchema, annotations };
}
