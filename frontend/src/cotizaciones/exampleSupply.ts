import { MOCK_SEED } from '../api/mock';
import { addDays, type Day } from './dates';
import { RENTAL_UNIT, rentalQuantity, type Invitee, type QuoteItem, type QuoteRequest, type RentalTerms } from './model';

/**
 * Sample suppliers, subcontractors and machine lessors by specialty for the simulated app. Every name is invented and
 * says «Ejemplo»; mails end in `.example` and phones are 0000. Quotes arrived in the last month, so the history of a
 * material shows rises and falls, and one quote already lapsed. Prices are invented round numbers, not market prices.
 * Dates count back from `today`. Never used outside the simulation.
 */

type Quote = {
  id: string;
  name: string;
  /** What this company does ("Acero de refuerzo"). */
  specialty: string;
  /** Days ago the prices arrived; `null` while it did not answer. */
  ago: number | null;
  /** Days left of the validity of the prices (negative: already lapsed). `null` is not written. */
  validIn?: number | null;
  /** Unit price by position of the item in the request. */
  prices?: readonly number[];
  status?: Invitee['status'];
};

type Spec = {
  id: string;
  name: string;
  kind: QuoteRequest['kind'];
  /** Days from today to the close of the tender. */
  closesIn: number;
  items: readonly QuoteItem[];
  quotes: readonly Quote[];
};

const item = (id: string, description: string, spec: string, unit: string, quantity: number): QuoteItem => ({ id, description, spec, unit, quantity, link: null });

const machine = (id: string, description: string, spec: string, rental: RentalTerms, link: QuoteItem['link'] = null): QuoteItem => ({
  id,
  description,
  spec,
  unit: RENTAL_UNIT[rental.basis],
  quantity: rentalQuantity(rental),
  link,
  rental,
});

function build(today: Day, spec: Spec): QuoteRequest {
  const invitees = spec.quotes.map((quote): Invitee => {
    const answered = quote.ago !== null && quote.prices !== undefined;
    const prices: Record<string, number> = {};
    if (answered) quote.prices?.forEach((price, index) => (prices[spec.items[index]?.id ?? ''] = price));
    const base: Invitee = {
      id: quote.id,
      name: quote.name,
      contact: `${quote.id}@ejemplo.example`,
      status: quote.status ?? (answered ? 'cotizo' : 'sin-respuesta'),
      receivedAt: answered && quote.ago !== null ? addDays(today, -quote.ago) : null,
      prices,
      specialty: quote.specialty,
    };
    return quote.validIn === undefined || quote.validIn === null ? base : { ...base, validUntil: addDays(today, quote.validIn) };
  });
  const closing = addDays(today, spec.closesIn);
  return {
    id: spec.id,
    kind: spec.kind,
    name: spec.name,
    closingDate: closing,
    confirmBy: addDays(closing, -22),
    responseDeadline: addDays(closing, -8),
    items: [...spec.items],
    invitees,
  };
}

export function exampleSupplyRequests(today: Day): QuoteRequest[] {
  const concrete = (id: string) => item(id, 'Hormigón premezclado', 'H25', 'm³', 380);
  const steel = (id: string) => item(id, 'Acero de refuerzo', 'A630-420H', 'kg', 36000);
  const specs: Spec[] = [
    {
      id: 'ej-hormigon-1',
      name: 'Hormigón premezclado: ronda inicial',
      kind: 'materiales',
      closesIn: -20,
      items: [concrete('ej-hor1-1')],
      quotes: [
        { id: 'ej-hor1-a', name: 'Hormigones Ejemplo Uno', specialty: 'Hormigón premezclado', ago: 30, prices: [98000] },
        { id: 'ej-hor1-b', name: 'Hormigones Ejemplo Dos', specialty: 'Hormigón premezclado', ago: 28, prices: [101500] },
        { id: 'ej-hor1-c', name: 'Premezclados Ejemplo Tres', specialty: 'Hormigón premezclado', ago: 26, prices: [99500] },
      ],
    },
    {
      id: 'ej-hormigon-2',
      name: 'Hormigón premezclado: actualización',
      kind: 'materiales',
      closesIn: 8,
      items: [concrete('ej-hor2-1')],
      quotes: [
        { id: 'ej-hor2-a', name: 'Hormigones Ejemplo Uno', specialty: 'Hormigón premezclado', ago: 6, validIn: 12, prices: [103000] },
        { id: 'ej-hor2-b', name: 'Hormigones Ejemplo Dos', specialty: 'Hormigón premezclado', ago: 4, validIn: 10, prices: [106500] },
        { id: 'ej-hor2-c', name: 'Premezclados Ejemplo Tres', specialty: 'Hormigón premezclado', ago: 9, validIn: -2, prices: [104000] },
      ],
    },
    {
      id: 'ej-acero-1',
      name: 'Acero de refuerzo: ronda inicial',
      kind: 'materiales',
      closesIn: -18,
      items: [steel('ej-ace1-1')],
      quotes: [
        { id: 'ej-ace1-a', name: 'Aceros Ejemplo Uno', specialty: 'Acero de refuerzo', ago: 29, prices: [980] },
        { id: 'ej-ace1-b', name: 'Fierros Ejemplo Dos', specialty: 'Acero de refuerzo', ago: 26, prices: [1010] },
      ],
    },
    {
      id: 'ej-acero-2',
      name: 'Acero de refuerzo: actualización por alza',
      kind: 'materiales',
      closesIn: 10,
      items: [steel('ej-ace2-1')],
      quotes: [
        { id: 'ej-ace2-a', name: 'Aceros Ejemplo Uno', specialty: 'Acero de refuerzo', ago: 6, validIn: 9, prices: [1090] },
        { id: 'ej-ace2-b', name: 'Fierros Ejemplo Dos', specialty: 'Acero de refuerzo', ago: 4, validIn: 7, prices: [1120] },
        { id: 'ej-ace2-c', name: 'Enfierraduras Ejemplo Tres', specialty: 'Acero de refuerzo', ago: 2, validIn: 14, prices: [1150] },
      ],
    },
    {
      id: 'ej-moldaje',
      name: 'Moldajes de obra gruesa',
      kind: 'materiales',
      closesIn: 14,
      items: [item('ej-mol-1', 'Moldaje', 'Fenólico 18 mm', 'm²', 1900)],
      quotes: [
        { id: 'ej-mol-a', name: 'Moldajes Ejemplo Uno', specialty: 'Moldajes', ago: 20, validIn: 20, prices: [8200] },
        { id: 'ej-mol-b', name: 'Encofrados Ejemplo Dos', specialty: 'Moldajes', ago: 18, validIn: 25, prices: [7900] },
        { id: 'ej-mol-c', name: 'Moldajes Ejemplo Tres', specialty: 'Moldajes', ago: null },
      ],
    },
    {
      id: 'ej-terminaciones',
      name: 'Terminaciones: yeso cartón y pintura',
      kind: 'materiales',
      closesIn: 16,
      items: [
        item('ej-ter-1', 'Placa de yeso cartón', 'Genérica · ST 12,5 mm · Blanco', 'm²', 3600),
        item('ej-ter-2', 'Pintura látex', 'Genérica · Látex interior · Blanco', 'L', 900),
      ],
      quotes: [
        { id: 'ej-ter-a', name: 'Tabiques Ejemplo Uno', specialty: 'Yeso cartón y pinturas', ago: 12, validIn: -2, prices: [5100, 6800] },
        { id: 'ej-ter-b', name: 'Pinturas Ejemplo Dos', specialty: 'Yeso cartón y pinturas', ago: 7, validIn: 18, prices: [4950, 7200] },
      ],
    },
    {
      id: 'ej-albanileria',
      name: 'Especialidad: albañilería',
      kind: 'especialidad',
      closesIn: 18,
      items: [item('ej-alb-1', 'Muro de albañilería armada', 'Ladrillo fiscal, e=15 cm', 'm²', 620), item('ej-alb-2', 'Dinteles y pilarejos', '', 'un', 140)],
      quotes: [
        { id: 'ej-alb-a', name: 'Albañilería Ejemplo Uno', specialty: 'Albañilería', ago: 8, validIn: 20, prices: [38000, 52000] },
        { id: 'ej-alb-b', name: 'Albañiles Ejemplo Dos', specialty: 'Albañilería', ago: 5, validIn: 25, prices: [36500, 55000] },
      ],
    },
    {
      id: 'ej-tabiqueria',
      name: 'Especialidad: tabiquería de yeso cartón',
      kind: 'especialidad',
      closesIn: 20,
      items: [item('ej-tab-1', 'Tabique de yeso cartón instalado', 'Doble placa, aislación de lana mineral', 'm²', 1800)],
      quotes: [
        { id: 'ej-tab-a', name: 'Tabiques Ejemplo Uno', specialty: 'Tabiquería de yeso cartón', ago: 11, validIn: 15, prices: [15000] },
        { id: 'ej-tab-b', name: 'Instalaciones Ejemplo Dos', specialty: 'Tabiquería de yeso cartón', ago: 9, validIn: 20, prices: [14200] },
        { id: 'ej-tab-c', name: 'Yeseros Ejemplo Tres', specialty: 'Tabiquería de yeso cartón', ago: null, status: 'declino' },
      ],
    },
    {
      id: 'ej-ventanas',
      name: 'Especialidad: ventanas de aluminio',
      kind: 'especialidad',
      closesIn: 22,
      items: [item('ej-ven-1', 'Ventana de aluminio corredera', 'Termopanel, 120 x 120 cm', 'un', 84)],
      quotes: [
        { id: 'ej-ven-a', name: 'Aluminios Ejemplo Uno', specialty: 'Ventanas de aluminio', ago: 16, validIn: 10, prices: [118000] },
        { id: 'ej-ven-b', name: 'Cristales Ejemplo Dos', specialty: 'Ventanas de aluminio', ago: 13, validIn: 12, prices: [124500] },
        { id: 'ej-ven-c', name: 'Ventanas Ejemplo Tres', specialty: 'Ventanas de aluminio', ago: 6, validIn: -1, prices: [112000] },
      ],
    },
    {
      id: 'ej-cubierta',
      name: 'Especialidad: cubierta',
      kind: 'especialidad',
      closesIn: 24,
      items: [item('ej-cub-1', 'Cubierta metálica con aislación', 'Panel de acero prepintado', 'm²', 950)],
      quotes: [
        { id: 'ej-cub-a', name: 'Cubiertas Ejemplo Uno', specialty: 'Cubierta', ago: 14, validIn: 16, prices: [31500] },
        { id: 'ej-cub-b', name: 'Techumbres Ejemplo Dos', specialty: 'Cubierta', ago: 12, validIn: 18, prices: [29800] },
      ],
    },
    {
      id: 'ej-maq-grua',
      name: 'Maquinaria: grúa torre',
      kind: 'maquinaria',
      closesIn: 20,
      items: [machine('ej-gru-1', 'Grúa torre', 'Pluma 50 m, 1,5 t en punta', { basis: 'mes', operator: true, equipment: 1, period: 8 })],
      quotes: [
        { id: 'ej-gru-a', name: 'Arriendos Ejemplo Uno', specialty: 'Grúas torre', ago: 20, validIn: 5, prices: [6900000] },
        { id: 'ej-gru-b', name: 'Grúas Ejemplo Dos', specialty: 'Grúas torre', ago: 14, validIn: 9, prices: [7450000] },
        { id: 'ej-gru-c', name: 'Equipos Ejemplo Tres', specialty: 'Grúas torre', ago: 3, validIn: 20, prices: [7100000] },
      ],
    },
    {
      id: 'ej-maq-movimiento',
      name: 'Maquinaria: retroexcavadora y camión pluma',
      kind: 'maquinaria',
      closesIn: 14,
      items: [
        machine('ej-mov-1', 'Retroexcavadora', '', { basis: 'dia', operator: true, equipment: 1, period: 45 }),
        machine('ej-mov-2', 'Camión pluma (alzaplumas)', '12 t', { basis: 'dia', operator: true, equipment: 1, period: 30 }),
      ],
      quotes: [
        { id: 'ej-mov-a', name: 'Arriendos Ejemplo Uno', specialty: 'Movimiento de tierras e izaje', ago: 18, validIn: 4, prices: [215000, 255000] },
        { id: 'ej-mov-b', name: 'Maquinarias Ejemplo Dos', specialty: 'Movimiento de tierras e izaje', ago: 11, validIn: 12, prices: [232000, 249000] },
      ],
    },
    {
      id: 'ej-maq-betonera',
      name: 'Maquinaria: betonera',
      kind: 'maquinaria',
      closesIn: 12,
      items: [
        machine(
          'ej-bet-1',
          'Betonera',
          '350 L',
          { basis: 'dia', operator: false, equipment: 2, period: 120 },
          { conditionId: MOCK_SEED.buildingConditionIds.losa, qkey: 'volume.M3', partida: 'Losa e=15 cm', kind: 'Volumen' },
        ),
      ],
      quotes: [
        { id: 'ej-bet-a', name: 'Arriendos Ejemplo Uno', specialty: 'Betoneras y herramientas', ago: 16, validIn: 6, prices: [17500] },
        { id: 'ej-bet-b', name: 'Maquinarias Ejemplo Dos', specialty: 'Betoneras y herramientas', ago: 9, validIn: 15, prices: [19200] },
        { id: 'ej-bet-c', name: 'Herramientas Ejemplo Tres', specialty: 'Betoneras y herramientas', ago: 2, validIn: 25, prices: [18400] },
      ],
    },
  ];
  return specs.map((spec) => build(today, spec));
}
