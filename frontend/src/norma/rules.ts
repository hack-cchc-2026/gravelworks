/**
 * Catalog of the OGUC rules the «Revisión de norma» tab can check or at least state. Every rule is a real article of
 * the Ordenanza General de Urbanismo y Construcciones (D.S. 47 de 1992, MINVU), read in the consolidated text that
 * MINVU publishes (updated to the D.S. N.º 68, D.O. 02.10.2026; read on 19-12-2026). A rule whose exact article could
 * not be found is not here. The same catalog, with its sources, is in `docs/oguc-reglas.md`.
 *
 * The data only says what each rule is; `evaluate.ts` decides what the plan proves about it.
 */

/** The consolidated text, as published by MINVU. `#page=` opens the PDF on the page of the article. */
export const OGUC_PDF =
  'https://www.minvu.gob.cl/wp-content/uploads/2019/05/OGUC-Octubre-2026-D.S.-N%C2%B068-D.O.-02-10-2026_JCB_RLP-22-10-26.pdf';

/** What the building is for. The plan does not say it, so the person picks it: it decides which rules reach the project. */
export type Destino = 'vivienda' | 'colectiva' | 'publico' | 'escolar';

export const DESTINOS: readonly Destino[] = ['vivienda', 'colectiva', 'publico', 'escolar'];

export const DESTINO_LABEL: Record<Destino, string> = {
  vivienda: 'Vivienda unifamiliar',
  colectiva: 'Edificio colectivo de viviendas',
  publico: 'Edificio de uso público (más de 100 personas de carga de ocupación)',
  escolar: 'Local escolar',
};

export type Tema = 'alturas' | 'circulaciones' | 'puertas' | 'iluminacion' | 'accesibilidad';

export const TEMAS: readonly Tema[] = ['alturas', 'circulaciones', 'puertas', 'iluminacion', 'accesibilidad'];

export const TEMA_LABEL: Record<Tema, string> = {
  alturas: 'Alturas',
  circulaciones: 'Circulaciones',
  puertas: 'Puertas',
  iluminacion: 'Iluminación y ventilación',
  accesibilidad: 'Accesibilidad universal',
};

export type ReglaId =
  | 'altura-habitable'
  | 'altura-docente'
  | 'altura-evacuacion'
  | 'pasillo-ancho'
  | 'escalera-ancho'
  | 'escalera-huella'
  | 'escalera-contrahuella'
  | 'rampa-evacuacion'
  | 'puerta-libre'
  | 'puerta-escape'
  | 'puerta-docente'
  | 'puerta-docente-vano'
  | 'ventana-minima'
  | 'ventilacion-doceava'
  | 'pasillo-publico'
  | 'rampa-accesible';

export type Regla = {
  id: ReglaId;
  tema: Tema;
  titulo: string;
  /** The exact place in the OGUC, e.g. «OGUC art. 4.1.7, numeral 4». */
  articulo: string;
  /** Short quote of the article (25 words at most), copied from the consolidated text. */
  cita: string;
  /** The limit with its unit, as shown. */
  limite: string;
  /** The kinds of building the article reaches. */
  aplicaA: readonly Destino[];
  /**
   * Kinds of building the article reaches but that the plan cannot judge with the values of this catalog (another
   * chapter prevails, or only part of the building is covered): the rule stays not verifiable, with this reason.
   */
  reservas?: Partial<Record<Destino, string>>;
  /** Why those, in the words of the OGUC. */
  alcance: string;
  /** What GravelWorks data would check it. */
  dato: string;
  /** The article in the official PDF. */
  fuente: string;
};

const pagina = (page: number) => `${OGUC_PDF}#page=${page}`;

/** Schools: Chapter 5 prevails over the general rules that cover the same matter (art. 4.5.1). */
const cap5 = (articulos: string) =>
  `En un local escolar el Capítulo 5 prevalece sobre las normas generales (art. 4.5.1) y fija sus propias medidas en ${articulos}. Esta revisión aún no las compara.`;
const CAP5_ALCANCE =
  'En un local escolar el Capítulo 5 prevalece sobre las normas generales cuando regulan la misma materia (art. 4.5.1) y el art. 4.2.1 acota este capítulo a áreas comunes y áreas para el público: el plano no permite decidir si esta regla alcanza.';

const COMUN = 'Áreas de uso común de edificaciones colectivas y áreas para el público en edificios de uso público (art. 4.2.1)';

export const REGLAS: readonly Regla[] = [
  {
    id: 'altura-habitable',
    tema: 'alturas',
    titulo: 'Altura de los locales habitables',
    articulo: 'OGUC art. 4.1.1',
    cita: 'Los locales habitables tendrán una altura mínima de piso a cielo, medida en obra terminada, de 2,30 m',
    limite: '2,30 m',
    aplicaA: ['vivienda', 'colectiva', 'publico', 'escolar'],
    reservas: {
      escolar:
        'En un local escolar, para los recintos docentes manda el art. 4.5.6 (2,20 m). El art. 4.1.1 no nombra a los locales escolares y la partida de muros no distingue recintos: esta regla no se evalúa.',
    },
    alcance:
      'Locales habitables de edificaciones de vivienda, hospedaje, oficinas y comercio (en locales escolares prevalece el art. 4.5.6)',
    dato: 'Altura de piso a cielo de cada local (la partida de muros trae su alto, que es otra cosa)',
    fuente: pagina(241),
  },
  {
    id: 'altura-docente',
    tema: 'alturas',
    titulo: 'Altura de los recintos docentes',
    articulo: 'OGUC art. 4.5.6, inciso final',
    cita: 'deberán tener, además, una altura mínima de 2,20 m de piso a cielo',
    limite: '2,20 m',
    aplicaA: ['escolar'],
    alcance: 'Salas de actividades, de clases, talleres, laboratorios y bibliotecas de locales escolares',
    dato: 'Altura de piso a cielo de cada recinto docente (la partida de muros trae su alto, que es otra cosa)',
    fuente: pagina(332),
  },
  {
    id: 'altura-evacuacion',
    tema: 'alturas',
    titulo: 'Altura libre de las vías de evacuación',
    articulo: 'OGUC art. 4.2.6',
    cita: 'La altura mínima libre interior de las vías de evacuación será de 2,10 m medidos verticalmente en obra terminada',
    limite: '2,10 m',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: { escolar: CAP5_ALCANCE },
    alcance: COMUN,
    dato: 'Altura libre del pasillo en obra terminada (la partida trae su alto, sin vigas ni instalaciones)',
    fuente: pagina(292),
  },
  {
    id: 'pasillo-ancho',
    tema: 'circulaciones',
    titulo: 'Ancho de los pasillos',
    articulo: 'OGUC art. 4.2.18',
    cita: 'calculado conforme a la carga de ocupación de la superficie servida, con un ancho mínimo de 1,10 m',
    limite: '1,10 m',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: { escolar: cap5('el art. 4.5.9') },
    alcance: COMUN,
    dato: 'Ancho libre del pasillo y la carga de ocupación de la superficie servida (el plano no la trae)',
    fuente: pagina(297),
  },
  {
    id: 'escalera-ancho',
    tema: 'circulaciones',
    titulo: 'Ancho de las escaleras de evacuación',
    articulo: 'OGUC art. 4.2.10',
    cita: 'La cantidad y ancho mínimo requerido para las escaleras que forman parte de una vía de evacuación, conforme a la carga de ocupación',
    limite: '1,10 m (hasta 50 personas)',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: { escolar: cap5('el art. 4.5.10') },
    alcance: COMUN,
    dato: 'Ancho libre de la escalera y la carga de ocupación que sirve (el plano no la trae)',
    fuente: pagina(294),
  },
  {
    id: 'escalera-huella',
    tema: 'circulaciones',
    titulo: 'Huella de los peldaños',
    articulo: 'OGUC art. 4.2.11, numeral 2',
    cita: 'Los peldaños tendrán un ancho de huella no inferior a 0,28 m en proyección horizontal',
    limite: '0,28 m como mínimo',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: { escolar: cap5('el art. 4.5.10') },
    alcance: 'Peldaños de las escaleras de evacuación',
    dato: 'Huella de cada peldaño (el plano no la trae)',
    fuente: pagina(295),
  },
  {
    id: 'escalera-contrahuella',
    tema: 'circulaciones',
    titulo: 'Contrahuella de los peldaños',
    articulo: 'OGUC art. 4.2.11, numeral 2',
    cita: 'una altura de contrahuella no mayor a 0,18 m ni menor a 0,13 m',
    limite: 'entre 0,13 m y 0,18 m',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: { escolar: cap5('el art. 4.5.10') },
    alcance: 'Peldaños de las escaleras de evacuación',
    dato: 'Contrahuella de cada peldaño (el plano no la trae)',
    fuente: pagina(295),
  },
  {
    id: 'rampa-evacuacion',
    tema: 'circulaciones',
    titulo: 'Pendiente de las rampas de evacuación',
    articulo: 'OGUC art. 4.2.20',
    cita: 'tendrán una pendiente máxima de 12%',
    limite: '12 % como máximo',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: { escolar: CAP5_ALCANCE },
    alcance: 'Rampas previstas como recorrido de evacuación (no las vehiculares)',
    dato: 'Pendiente de una partida de rampas cuyo nombre diga que es de evacuación',
    fuente: pagina(297),
  },
  {
    id: 'puerta-libre',
    tema: 'puertas',
    titulo: 'Ancho libre de las puertas de acceso',
    articulo: 'OGUC art. 4.1.7, numeral 4',
    cita: 'deberán tener un ancho libre de paso de 0,90 m, resistente al impacto',
    limite: '0,90 m libre de paso',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    alcance:
      'Puertas de ingreso al edificio y de las unidades o recintos con atención de público; interiores de acceso a unidades residenciales colectivas',
    dato: 'Ancho de la partida de puertas',
    fuente: pagina(249),
  },
  {
    id: 'puerta-escape',
    tema: 'puertas',
    titulo: 'Hoja y alto de las puertas de escape',
    articulo: 'OGUC art. 4.2.24',
    cita: 'Las puertas de escape tendrán un ancho nominal de hoja no menor a 0,85 m y un alto no menor de 2 m',
    limite: 'hoja de 0,85 m (0,90 m en la salida de la escalera) y alto de 2,00 m',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: { escolar: cap5('los arts. 4.5.12 y 4.5.13') },
    alcance: COMUN,
    dato: 'Ancho nominal de hoja y alto de las puertas de escape, y cuál es la de salida de la escalera',
    fuente: pagina(298),
  },
  {
    id: 'puerta-docente',
    tema: 'puertas',
    titulo: 'Ancho de la hoja de las puertas de recintos docentes',
    articulo: 'OGUC art. 4.5.13',
    cita: 'El ancho mínimo de la hoja de puerta será el que se indica en la tabla siguiente',
    limite: '0,90 m (0,80 m en parvularios); en dos hojas, 0,60 m cada una',
    aplicaA: ['escolar'],
    alcance: 'Puertas de los recintos docentes y de los hogares estudiantiles',
    dato: 'Ancho de la partida de puertas',
    fuente: pagina(341),
  },
  {
    id: 'puerta-docente-vano',
    tema: 'puertas',
    titulo: 'Alto del vano de las puertas de recintos docentes',
    articulo: 'OGUC art. 4.5.14',
    cita: 'Todas las puertas a que se refiere el presente Capítulo tendrán un vano de altura mínima de 2 m',
    limite: '2,00 m como mínimo',
    aplicaA: ['escolar'],
    alcance: 'Puertas de los locales escolares y hogares estudiantiles (Capítulo 5)',
    dato: 'Alto de la partida de puertas',
    fuente: pagina(341),
  },
  {
    id: 'ventana-minima',
    tema: 'iluminacion',
    titulo: 'Una ventana por local habitable',
    articulo: 'OGUC art. 4.1.2',
    cita: 'Los locales habitables deberán tener, al menos, una ventana que permita la entrada de aire y luz del exterior',
    limite: 'al menos una ventana por local',
    aplicaA: ['vivienda', 'colectiva', 'publico', 'escolar'],
    alcance: 'Locales habitables',
    dato: 'Ventanas asignadas a cada recinto',
    fuente: pagina(241),
  },
  {
    id: 'ventilacion-doceava',
    tema: 'iluminacion',
    titulo: 'Aberturas de ventilación de locales comerciales',
    articulo: 'OGUC art. 4.1.4',
    cita: 'El área mínima de estas aberturas no será inferior a la duodécima parte del área del piso del local',
    limite: '1/12 de la superficie de piso del local',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: {
      colectiva: 'Solo alcanza a los locales comerciales o industriales del edificio (art. 4.1.4), y el plano no distingue los recintos.',
      escolar: 'Solo alcanza a los locales comerciales o industriales (art. 4.1.4), y el plano no distingue los recintos.',
    },
    alcance:
      'Locales habitables de carácter industrial o comercial (tiendas, oficinas, talleres, bodegas y garajes) que se ventilan hacia patios, vías, escotillas o linternas',
    dato: 'Área de ventanas y superficie de piso de cada recinto',
    fuente: pagina(242),
  },
  {
    id: 'pasillo-publico',
    tema: 'accesibilidad',
    titulo: 'Pasillos de la ruta accesible hacia atención de público',
    articulo: 'OGUC art. 4.1.7, numeral 1',
    cita: 'que contemplen atención de público, tendrán un ancho mínimo de 1,50 m',
    limite: '1,50 m',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    reservas: {
      escolar:
        'En un local escolar la ruta accesible conecta salas, servicios y patios (art. 4.5.1); el plano no dice cuáles pasillos llevan a atención de público.',
    },
    alcance:
      'Pasillos de la ruta accesible que conducen a unidades o recintos con atención de público (también en locales escolares, art. 4.5.1)',
    dato: 'Ancho de la partida lineal de pasillos',
    fuente: pagina(246),
  },
  {
    id: 'rampa-accesible',
    tema: 'accesibilidad',
    titulo: 'Pendiente de las rampas accesibles',
    articulo: 'OGUC art. 4.1.7, numeral 2',
    cita: 'La pendiente de la rampa será de un 8%, pudiendo llegar con ésta a 9 m de largo',
    limite: '8 % en tramos de hasta 9 m (hasta 12 % en 1,5 m)',
    aplicaA: ['colectiva', 'publico', 'escolar'],
    alcance: 'Rampas antideslizantes de la ruta accesible de edificios colectivos y de uso público (no las vehiculares)',
    dato: 'Pendiente de una partida de rampas cuyo nombre diga que es accesible',
    fuente: pagina(246),
  },
];

export const reglaPorId = (id: ReglaId): Regla => REGLAS.find((regla) => regla.id === id) as Regla;

/** Number of distinct articles behind the catalog: some articles hold more than one rule (4.1.7 has three, 4.2.11 two). */
export const ARTICULOS: number = new Set(REGLAS.map((regla) => /art\. ([\d.]+)/.exec(regla.articulo)?.[1] ?? regla.articulo)).size;
