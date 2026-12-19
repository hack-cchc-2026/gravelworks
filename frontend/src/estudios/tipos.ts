/** What kind of study a project is. A project with nothing chosen is «Sin definir». */
export const TIPOS = ['licitacion-publica', 'licitacion-privada', 'trato-directo', 'permiso-edificacion', 'anteproyecto', 'recepcion-final', 'otro'] as const;
export type Tipo = (typeof TIPOS)[number];

/** `sin-definir` is what a project has until someone chooses; it is not one of the seven to choose from. */
export type TipoOSinDefinir = Tipo | 'sin-definir';

export const DEFAULT_TIPO = 'sin-definir' satisfies TipoOSinDefinir;

export const TIPO_LABEL: Record<TipoOSinDefinir, string> = {
  'licitacion-publica': 'Licitación pública',
  'licitacion-privada': 'Licitación privada',
  'trato-directo': 'Trato directo',
  'permiso-edificacion': 'Permiso de edificación',
  anteproyecto: 'Anteproyecto',
  'recepcion-final': 'Recepción final',
  otro: 'Otro',
  'sin-definir': 'Sin definir',
};

export const isTipo = (value: unknown): value is Tipo => TIPOS.some((tipo) => tipo === value);

/** The studies that are a tender: their closing day is the one of Gestión when it has it. */
export const LICITACIONES: readonly Tipo[] = ['licitacion-publica', 'licitacion-privada'];

export const isLicitacion = (tipo: TipoOSinDefinir): boolean => LICITACIONES.some((item) => item === tipo);

/** The studies that are a permit before the municipality: their progress is a list of documents. */
export const PERMISOS = ['permiso-edificacion', 'anteproyecto', 'recepcion-final'] as const;
export type TipoPermiso = (typeof PERMISOS)[number];

export const isPermiso = (tipo: TipoOSinDefinir): tipo is TipoPermiso => PERMISOS.some((item) => item === tipo);
