import { describe, expect, it } from 'vitest';
import { parseAmount, parsePriceCsv, savedPrices, toDefinitions } from './csv';

describe('parseAmount', () => {
  it.each([
    ['0,043', '0.043'],
    ['1.234,56', '1234.56'],
    ['1,234.56', '1234.56'],
    ['1234.5', '1234.5'],
    ['$ 1500', '1500'],
    ['12 UF', '12'],
  ])('reads %s as %s', (raw, out) => expect(parseAmount(raw)).toBe(out));

  it.each(['', '0', '-3', 'abc', '1,2,3'])('rejects %j', (raw) => expect(parseAmount(raw)).toBeNull());
});

describe('parsePriceCsv', () => {
  it('reads an Excel CSV in Spanish: «;», decimal comma, accents and BOM in the header', () => {
    const csv = '\uFEFFCódigo;Descripción;Unidad;P.U.\r\n1.2;"Excavación; a mano";m3;0,85\r\n4.11;Radier;m2;1,2\r\n';
    const out = parsePriceCsv(csv);
    expect(out.missingColumns).toEqual([]);
    expect(out.errors).toEqual([]);
    expect(out.rows).toEqual([
      { line: 2, code: '1.2', description: 'Excavación; a mano', unit: 'm3', amount: '0.85', currency: 'UF' },
      { line: 3, code: '4.11', description: 'Radier', unit: 'm2', amount: '1.2', currency: 'UF' },
    ]);
  });

  it('keeps the good lines and says why each other one is left out', () => {
    const csv = 'codigo,descripcion,unidad,pu,moneda\n1,A,m2,10,CLP\n2,B,m2,cero,UF\n1,C,m2,5,UF\n3,D,,4,UF\n4,E,m,4,USD\n\n';
    const out = parsePriceCsv(csv);
    expect(out.rows.map((r) => [r.code, r.currency])).toEqual([['1', 'CLP']]);
    expect(out.errors.map((e) => e.line)).toEqual([3, 4, 5, 6]);
    expect(out.errors[1].reason).toContain('línea 2');
  });

  it('names the columns the header lacks', () => {
    expect(parsePriceCsv('codigo;unidad\n1;m2').missingColumns).toEqual(['descripcion', 'pu']);
  });
});

it('ties each price to the itemizado and to its line of the CSV', () => {
  const [row] = parsePriceCsv('codigo;descripcion;unidad;pu\n4.11;Radier;m2;1,2').rows;
  expect(toDefinitions([row], '01_Presupuesto_B', 'pu.csv')).toEqual([
    {
      reference: '01_Presupuesto_B|4.11',
      description: 'Radier',
      unit: 'm2',
      currency: 'UF',
      amount: '1.2',
      source: { document: 'pu.csv', locator: 'línea 2', detail: 'Precio unitario cargado desde un CSV en la app.' },
    },
  ]);
});

describe('savedPrices', () => {
  const price = (reference: string, version: number, amount: string) => ({
    id: `${reference}v${version}`,
    version,
    reference,
    description: 'd',
    unit: 'm2',
    currency: 'UF' as const,
    amount,
    source: { document: 'pu.csv', locator: 'línea 2', detail: 'x' },
    observed_on: null,
    specification: null,
    inclusions: null,
    cost_basis: null,
    created_at: '2026-12-20T00:00:00Z',
  });

  it('keeps the latest version of each code of this itemizado only, in code order', () => {
    const out = savedPrices(
      [price('B|1.10', 1, '3'), price('B|1.2', 1, '1'), price('B|1.2', 2, '2'), price('A|1.1', 1, '9')],
      'B',
    );
    expect(out.map((p) => [p.code, p.amount, p.source])).toEqual([
      ['1.2', '2', 'pu.csv'],
      ['1.10', '3', 'pu.csv'],
    ]);
  });
});
