import { isCurrency, type Currency } from '../itemizado/money';
import { todayIso, type PublicProject, type Stage } from './model';

/**
 * The ticket that the official documentation prints in its example URLs
 * (https://www.chilecompra.gob.cl/api/). The page does not call it a test ticket and says a ticket is
 * requested with Clave Única, so it is shared and throttled: any failure sends the person to the manual form.
 * A personal ticket goes in `VITE_MP_TICKET`, never in the repository.
 */
export const MP_DOCUMENTED_EXAMPLE_TICKET = 'F8537A18-6766-4DEF-9E59-426B4FEE2844';

const API = 'https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json';

/** "2405-109-LP26": buyer, number, type and year. */
export const CODE_PATTERN = /^\d{1,8}-\d{1,5}-[A-Z]{1,3}\d{2}$/;

export const normalizeCode = (text: string): string => text.trim().toUpperCase();

/**
 * Mercado Público states (CodigoEstado): 5 Publicada, 6 Cerrada, 7 Desierta, 8 Adjudicada, 18 Revocada, 19 Suspendida.
 * Cerrada (waiting for the award) and Suspendida are still a tender: «En licitación».
 * Desierta and Revocada ended without an award.
 */
export function stageFromTender(code: unknown, estado?: unknown): Stage | undefined {
  switch (code) {
    case 5:
    case 6:
    case 19:
      return 'licitacion';
    case 8:
      return 'adjudicado';
    case 7:
    case 18:
      return 'sin_adjudicar';
  }
  if (typeof estado !== 'string') return undefined;
  switch (estado.trim().toLowerCase()) {
    case 'publicada':
    case 'cerrada':
    case 'suspendida':
      return 'licitacion';
    case 'adjudicada':
      return 'adjudicado';
    case 'desierta':
    case 'revocada':
      return 'sin_adjudicar';
  }
  return undefined;
}

export type TenderData = Pick<
  PublicProject,
  'code' | 'name' | 'organismo' | 'region' | 'tenderStage' | 'closesAt' | 'awardedAt' | 'currency' | 'estimatedAmount' | 'awardedAmount' | 'supplier'
>;

export type LookupResult =
  | { ok: true; data: TenderData }
  /** `invalid`: not a code. `not_found`: Mercado Público answered and has no such tender. `unavailable`: no answer we can use. */
  | { ok: false; reason: 'invalid' | 'not_found' | 'unavailable' };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const KEEP_UPPER = new Set(['SPA', 'LTDA', 'EIRL', 'SA', 'S.A.', 'JJ.VV.', 'SERVIU', 'MOP', 'MINVU', 'UF', 'II', 'III', 'IV']);
const SMALL = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'para', 'a']);

/** Buyers and suppliers come in capitals; a text that is all capitals is written as a title. Mixed-case text is left as it is. */
export function tidy(value: string): string {
  if (value !== value.toUpperCase() || value === value.toLowerCase()) return value;
  return value
    .toLowerCase()
    .split(/\s+/)
    .map((word, index) => {
      if (KEEP_UPPER.has(word.toUpperCase())) return word.toUpperCase();
      if (index > 0 && SMALL.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

const text = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed === '' ? undefined : trimmed;
};
const tidyText = (value: unknown): string | undefined => {
  const found = text(value);
  return found === undefined ? undefined : tidy(found);
};
const day = (value: unknown): string | undefined => {
  const match = typeof value === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(value) : null;
  return match?.[1];
};

/** What the API returned for one tender, or `null` if the body is not a tender. */
export function parseTender(body: unknown): TenderData | null {
  if (!isRecord(body) || !Array.isArray(body.Listado) || body.Listado.length === 0) return null;
  const tender = body.Listado[0];
  if (!isRecord(tender)) return null;
  const name = tidyText(tender.Nombre);
  if (!name) return null;

  const tenderStage = stageFromTender(tender.CodigoEstado, tender.Estado);
  const awarded = tenderStage === 'adjudicado';
  const buyer = isRecord(tender.Comprador) ? tender.Comprador : {};
  const dates = isRecord(tender.Fechas) ? tender.Fechas : {};
  const award = isRecord(tender.Adjudicacion) ? tender.Adjudicacion : {};
  const currency: Currency | undefined = isCurrency(tender.Moneda) ? tender.Moneda : undefined;

  // On a published tender the award date is only an estimate: it is shown once the tender is awarded.
  const awardedAt = awarded ? (day(award.Fecha) ?? day(dates.FechaAdjudicacion)) : undefined;

  // The awarded amount and the suppliers live in the items: quantity times unit price, one per supplier.
  let awardedAmount = 0;
  const suppliers: string[] = [];
  if (awarded && isRecord(tender.Items) && Array.isArray(tender.Items.Listado)) {
    for (const item of tender.Items.Listado) {
      const adj = isRecord(item) && isRecord(item.Adjudicacion) ? item.Adjudicacion : null;
      if (!adj) continue;
      if (typeof adj.Cantidad === 'number' && typeof adj.MontoUnitario === 'number') awardedAmount += adj.Cantidad * adj.MontoUnitario;
      const supplier = tidyText(adj.NombreProveedor);
      if (supplier && !suppliers.includes(supplier)) suppliers.push(supplier);
    }
  }
  const estimated = typeof tender.MontoEstimado === 'number' && tender.MontoEstimado > 0 ? tender.MontoEstimado : undefined;
  const hasAmounts = estimated !== undefined || awardedAmount > 0;

  return {
    code: text(tender.CodigoExterno),
    name,
    organismo: tidyText(buyer.NombreOrganismo),
    region: text(buyer.RegionUnidad),
    tenderStage,
    closesAt: day(dates.FechaCierre),
    awardedAt,
    currency: hasAmounts ? currency : undefined,
    estimatedAmount: currency ? estimated : undefined,
    awardedAmount: currency && awardedAmount > 0 ? Math.round(awardedAmount) : undefined,
    supplier: suppliers.length > 0 ? suppliers.join(', ') : undefined,
  };
}

export type Fetcher = (url: string, init?: { signal?: AbortSignal }) => Promise<Pick<Response, 'json'>>;

export function tenderUrl(code: string, ticket: string): string {
  return `${API}?codigo=${encodeURIComponent(code)}&ticket=${encodeURIComponent(ticket)}`;
}

/**
 * Reads one tender by its code. A plain GET with no headers (the API answers no preflight).
 * It answers 200 even for errors, with `Codigo` and `Mensaje` in the body, so the body decides, not the status.
 */
export async function lookupTender(
  rawCode: string,
  options: { fetcher?: Fetcher; ticket?: string; timeoutMs?: number } = {},
): Promise<LookupResult> {
  const code = normalizeCode(rawCode);
  if (!CODE_PATTERN.test(code)) return { ok: false, reason: 'invalid' };
  const fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  const ticket = options.ticket ?? (import.meta.env.VITE_MP_TICKET || MP_DOCUMENTED_EXAMPLE_TICKET);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10000);
  try {
    const response = await fetcher(tenderUrl(code, ticket), { signal: controller.signal });
    const body: unknown = await response.json();
    if (isRecord(body) && body.Cantidad === 0) return { ok: false, reason: 'not_found' };
    const data = parseTender(body);
    if (!data) return { ok: false, reason: 'unavailable' };
    return { ok: true, data: { ...data, code: data.code ?? code } };
  } catch {
    return { ok: false, reason: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

/** The saved project with the tender data read again. What a person wrote by hand is kept. */
export function withTender(project: PublicProject, data: TenderData, today: string = todayIso()): PublicProject {
  // A tender stage chosen by hand gives way to the tender's own; a work stage (construction, finished) stays.
  const manualStage = project.manualStage === 'construccion' || project.manualStage === 'terminado' ? project.manualStage : undefined;
  const next: PublicProject = {
    ...project,
    name: data.name,
    organismo: data.organismo,
    region: data.region,
    tenderStage: data.tenderStage,
    manualStage,
    closesAt: data.closesAt,
    awardedAt: data.awardedAt,
    currency: data.currency,
    estimatedAmount: data.estimatedAmount,
    awardedAmount: data.awardedAmount,
    supplier: data.supplier,
    fetchedAt: today,
  };
  return Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as PublicProject;
}
