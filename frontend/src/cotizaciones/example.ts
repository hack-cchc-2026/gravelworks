import { addDays, type Day } from './dates';
import { exampleSupplyRequests } from './exampleSupply';
import type { CotizacionesState, Invitee, QuoteItem, QuoteRequest } from './model';

/**
 * Two sample requests for the simulated app (`npm run dev:mock`), with generic texts and no real brands. Dates are
 * counted from `today` so the board always has days left to show. Never used outside the simulation.
 */
export function exampleState(today: Day): CotizacionesState {
  const item = (id: string, description: string, spec: string, unit: string, quantity: number | null): QuoteItem => ({
    id,
    description,
    spec,
    unit,
    quantity,
    link: null,
  });
  const invitee = (
    id: string,
    name: string,
    contact: string,
    status: Invitee['status'],
    receivedAgo: number | null,
    prices: Record<string, number> = {},
    notes = '',
  ): Invitee => ({
    id,
    name,
    contact,
    status,
    receivedAt: receivedAgo === null ? null : addDays(today, -receivedAgo),
    prices,
    ...(notes === '' ? {} : { notes }),
  });
  const specialized = (request: QuoteRequest, specialty: string): QuoteRequest => ({ ...request, invitees: request.invitees.map((each) => ({ ...each, specialty })) });

  const tiles: QuoteItem[] = [
    item('ej-cer-1', 'Cerámica de piso', 'Esmaltada, tráfico alto, 45 x 45 cm', 'm²', 240),
    item('ej-cer-2', 'Adhesivo para cerámica', '', 'saco', 90),
    item('ej-cer-3', 'Fragüe con látex', 'Color gris', 'kg', 180),
    item('ej-cer-4', 'Cruceta de nivelación', '', 'un', 1200),
    item('ej-cer-5', 'Guardapolvo cerámico', 'Misma línea del piso', 'm', 150),
  ];
  const plumbing: QuoteItem[] = [
    item('ej-san-1', 'Red de agua fría y caliente', 'Cobre y polipropileno', 'gl', 1),
    item('ej-san-2', 'Red de alcantarillado', '', 'gl', 1),
    item('ej-san-3', 'Artefactos sanitarios', 'Según planilla de recintos', 'un', 36),
    item('ej-san-4', 'Grifería', '', 'un', 48),
    item('ej-san-5', 'Pruebas de presión y certificación', '', 'gl', 1),
  ];

  return {
    requests: [
      specialized(
        {
        id: 'ej-ceramica',
        kind: 'materiales',
        name: 'Terminaciones: cerámica de piso',
        closingDate: addDays(today, 30),
        confirmBy: addDays(today, 5),
        responseDeadline: addDays(today, 15),
        items: tiles,
        invitees: [
          invitee('ej-cer-a', 'Proveedor Uno', 'ventas@proveedor-uno.example', 'cotizo', 2, {
            'ej-cer-1': 11900,
            'ej-cer-2': 6200,
            'ej-cer-3': 1450,
            'ej-cer-4': 55,
            'ej-cer-5': 2900,
          }, 'Oferta válida por 15 días. Precios considerados con dólar a 950, pueden variar. No incluye flete a obra.'),
          invitee('ej-cer-b', 'Proveedor Dos', 'cotizaciones@proveedor-dos.example', 'cotizo', 1, {
            'ej-cer-1': 12400,
            'ej-cer-2': 5900,
            'ej-cer-3': 1500,
          }, 'Valores netos, IVA no incluido. Validez 30 días corridos. Entrega en 10 días hábiles. 50 % anticipo.'),
          invitee('ej-cer-c', 'Proveedor Tres', '+56 9 0000 0000', 'sin-respuesta', null),
        ],
        },
        'Cerámicos',
      ),
      specialized(
        {
        id: 'ej-sanitarias',
        kind: 'especialidad',
        name: 'Especialidad: instalaciones sanitarias',
        closingDate: addDays(today, 12),
        confirmBy: addDays(today, 1),
        responseDeadline: addDays(today, 2),
        items: plumbing,
        invitees: [
          invitee('ej-san-a', 'Contratista Uno', 'contacto@contratista-uno.example', 'cotizo', 1, {
            'ej-san-1': 18500000,
            'ej-san-2': 9800000,
            'ej-san-3': 145000,
          }, 'La cotización dura 15 días y el precio considerado es 950 el dólar (puede variar).'),
          invitee('ej-san-b', 'Contratista Dos', 'obras@contratista-dos.example', 'confirmo', null),
          invitee('ej-san-c', 'Contratista Tres', '+56 9 0000 0001', 'declino', null),
          invitee('ej-san-d', 'Contratista Cuatro', 'info@contratista-cuatro.example', 'declino', null),
        ],
        },
        'Instalaciones sanitarias',
      ),
      ...exampleSupplyRequests(today),
    ],
  };
}
