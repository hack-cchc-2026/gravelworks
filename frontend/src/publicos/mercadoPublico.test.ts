// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { lookupTender, parseTender, stageFromTender, tidy, tenderUrl, withTender, type Fetcher } from './mercadoPublico';
import { type PublicProject } from './model';

describe('stageFromTender', () => {
  it.each([
    [5, 'licitacion'],
    [6, 'licitacion'],
    [19, 'licitacion'],
    [8, 'adjudicado'],
    [7, 'sin_adjudicar'],
    [18, 'sin_adjudicar'],
  ])('maps the code %i to %s', (code, stage) => {
    expect(stageFromTender(code)).toBe(stage);
  });

  it('maps by name when there is no code', () => {
    expect(stageFromTender(undefined, 'Publicada')).toBe('licitacion');
    expect(stageFromTender(undefined, 'Adjudicada')).toBe('adjudicado');
    expect(stageFromTender(undefined, 'Desierta')).toBe('sin_adjudicar');
    expect(stageFromTender(undefined, 'Revocada')).toBe('sin_adjudicar');
    expect(stageFromTender(undefined, 'Suspendida')).toBe('licitacion');
  });

  it('does not guess a stage it does not know', () => {
    expect(stageFromTender(99, 'Otra')).toBeUndefined();
    expect(stageFromTender(undefined, undefined)).toBeUndefined();
  });
});

// Shapes of the real answers, cut to the fields the app reads.
const awarded = {
  Cantidad: 1,
  Listado: [
    {
      CodigoExterno: '2405-109-LP26',
      Nombre: 'CONSTRUCCIÓN SEDE SOCIAL Y ENTORNO JJ.VV. HUANTAJAYA I IQUIQUE',
      CodigoEstado: 8,
      Estado: 'Adjudicada',
      Comprador: { NombreOrganismo: 'I MUNICIPALIDAD DE IQUIQUE', RegionUnidad: 'Región de Tarapacá  ' },
      Moneda: 'CLP',
      MontoEstimado: 175449993,
      Fechas: { FechaCierre: '2026-08-17T15:01:00', FechaAdjudicacion: '2026-10-15T18:22:31.533' },
      Adjudicacion: { Fecha: '2026-10-13T00:00:00' },
      Items: { Listado: [{ Adjudicacion: { NombreProveedor: 'ZUVA SPA', Cantidad: 1, MontoUnitario: 143574187 } }] },
    },
  ],
};

const published = {
  Cantidad: 1,
  Listado: [
    {
      CodigoExterno: '2591-230-LP26',
      Nombre: 'CONEXION SANITARIA CONJUNTO HABITACIONAL SOL TARAPACA I',
      CodigoEstado: 5,
      Estado: 'Publicada',
      Comprador: { NombreOrganismo: 'ILUSTRE MUNICIPALIDAD DE POZO ALMONTE', RegionUnidad: 'Región de Tarapacá' },
      Moneda: 'CLP',
      MontoEstimado: null,
      // On a tender still open, this is only the estimated award date.
      Fechas: { FechaCierre: '2027-01-20T15:10:00', FechaAdjudicacion: '2027-02-19T18:00:00' },
      Adjudicacion: null,
      Items: { Listado: [{ Adjudicacion: null }] },
    },
  ],
};

describe('parseTender', () => {
  it('reads an awarded tender: stage, dates, supplier and awarded amount', () => {
    expect(parseTender(awarded)).toEqual({
      code: '2405-109-LP26',
      name: 'Construcción Sede Social y Entorno JJ.VV. Huantajaya I Iquique',
      organismo: 'I Municipalidad de Iquique',
      region: 'Región de Tarapacá',
      tenderStage: 'adjudicado',
      closesAt: '2026-08-17',
      awardedAt: '2026-10-13',
      currency: 'CLP',
      estimatedAmount: 175449993,
      awardedAmount: 143574187,
      supplier: 'Zuva SPA',
    });
  });

  it('does not show an award date, an amount or a supplier for a tender still open', () => {
    const data = parseTender(published);
    expect(data).toMatchObject({ tenderStage: 'licitacion', closesAt: '2027-01-20' });
    expect(data?.awardedAt).toBeUndefined();
    expect(data?.estimatedAmount).toBeUndefined();
    expect(data?.awardedAmount).toBeUndefined();
    expect(data?.supplier).toBeUndefined();
    expect(data?.currency).toBeUndefined();
  });

  it('adds up several suppliers and keeps each name once', () => {
    const body = structuredClone(awarded);
    body.Listado[0].Items.Listado.push(
      { Adjudicacion: { NombreProveedor: 'ZUVA SPA', Cantidad: 2, MontoUnitario: 10 } },
      { Adjudicacion: { NombreProveedor: 'OTRA LTDA', Cantidad: 1, MontoUnitario: 5 } },
    );
    expect(parseTender(body)).toMatchObject({ awardedAmount: 143574187 + 20 + 5, supplier: 'Zuva SPA, Otra LTDA' });
  });

  it('is null for what is not a tender', () => {
    expect(parseTender({ Codigo: 203, Mensaje: 'Ticket no válido.' })).toBeNull();
    expect(parseTender({ Cantidad: 0, Listado: [] })).toBeNull();
    expect(parseTender(null)).toBeNull();
    expect(parseTender('x')).toBeNull();
  });
});

describe('tidy', () => {
  it('writes capitals as a title and leaves mixed-case text alone', () => {
    expect(tidy('ILUSTRE MUNICIPALIDAD DE POZO ALMONTE')).toBe('Ilustre Municipalidad de Pozo Almonte');
    expect(tidy('CONSTRUCCIONES ARIAS SPA')).toBe('Construcciones Arias SPA');
    expect(tidy('Conexión sanitaria')).toBe('Conexión sanitaria');
  });
});

const answering = (body: unknown): Fetcher => vi.fn(async () => ({ json: async () => body }));

describe('lookupTender', () => {
  it('returns the data of a tender', async () => {
    const result = await lookupTender('2405-109-lp26', { fetcher: answering(awarded), ticket: 'T' });
    expect(result).toMatchObject({ ok: true, data: { code: '2405-109-LP26', tenderStage: 'adjudicado' } });
  });

  it('asks with the code in capitals and a plain GET', async () => {
    const fetcher = answering(awarded);
    await lookupTender(' 2405-109-lp26 ', { fetcher, ticket: 'T' });
    expect(fetcher).toHaveBeenCalledWith(tenderUrl('2405-109-LP26', 'T'), expect.objectContaining({ signal: expect.anything() }));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not ask for what is not a code', async () => {
    const fetcher = answering(awarded);
    expect(await lookupTender('hola', { fetcher })).toEqual({ ok: false, reason: 'invalid' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('says not found when Mercado Público has no such tender', async () => {
    expect(await lookupTender('1-1-LP26', { fetcher: answering({ Cantidad: 0, Listado: [] }) })).toEqual({ ok: false, reason: 'not_found' });
  });

  it('is unavailable when the answer is an error with status 200, or the call fails', async () => {
    const error = await lookupTender('1-1-LP26', { fetcher: answering({ Codigo: 10500, Mensaje: 'Lo sentimos. Hemos detectado que existen peticiones simultáneas.' }) });
    expect(error).toEqual({ ok: false, reason: 'unavailable' });
    const down: Fetcher = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await lookupTender('1-1-LP26', { fetcher: down })).toEqual({ ok: false, reason: 'unavailable' });
    const notJson: Fetcher = async () => ({
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    });
    expect(await lookupTender('1-1-LP26', { fetcher: notJson })).toEqual({ ok: false, reason: 'unavailable' });
  });
});

describe('withTender', () => {
  const saved: PublicProject = { id: 'p', name: 'Viejo', code: '2405-109-LP26', tenderStage: 'licitacion', manualStage: 'construccion', progress: 40, updatedAt: '2026-12-01' };
  const data = parseTender(awarded)!;

  it('refreshes the tender and keeps the work stage, the progress and their date', () => {
    expect(withTender(saved, data, '2026-12-20')).toMatchObject({
      name: 'Construcción Sede Social y Entorno JJ.VV. Huantajaya I Iquique',
      tenderStage: 'adjudicado',
      manualStage: 'construccion',
      progress: 40,
      updatedAt: '2026-12-01',
      fetchedAt: '2026-12-20',
      supplier: 'Zuva SPA',
    });
  });

  it('lets the tender move a project that follows it', () => {
    const following: PublicProject = { ...saved, manualStage: 'licitacion', progress: undefined };
    expect(withTender(following, data, '2026-12-20').manualStage).toBeUndefined();
  });
});
