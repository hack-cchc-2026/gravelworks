import { describe, expect, it } from 'vitest';
import { boletaPedida, calcularAlertas, resumenCorto, vigenciaBoleta } from './alertas';
import { addDays } from './dates';
import { HOY, conTareas, persona, tarea } from './testData';
import { EMPTY_BOLETA, EMPTY_STATE, type Fechas, type GestionState } from './types';

const fechas = (extra: Partial<Fechas> = {}): Fechas => ({ ...EMPTY_STATE.fechas, ...extra });
const kinds = (state: GestionState) => calcularAlertas(state, HOY).map((alerta) => alerta.kind);

describe('vigenciaBoleta', () => {
  // Cierre 02-01-2027; the bases ask 60 days after it; the boleta lasts 90 days from its emisión.
  const base = fechas({ cierre: '2027-01-02', boleta: { ...EMPTY_BOLETA, vigenciaExigida: 60, duracion: 90, emision: '2026-12-20' } });

  it('is the emisión plus the duration, counted from the cierre', () => {
    // 2026-12-20 + 90 days = 2027-03-20, which is 77 days after the cierre.
    expect(vigenciaBoleta(base)).toEqual({ vence: '2027-03-20', despuesDelCierre: 77, exigida: 60, cumple: true });
  });

  it('fits exactly on the required day and fails one day before', () => {
    const alLimite = fechas({ ...base, boleta: { ...base.boleta, emision: addDays('2027-01-02', 60 - 90) } });
    expect(vigenciaBoleta(alLimite)).toMatchObject({ despuesDelCierre: 60, cumple: true });
    const unDiaMenos = fechas({ ...base, boleta: { ...base.boleta, emision: addDays('2027-01-02', 59 - 90) } });
    expect(vigenciaBoleta(unDiaMenos)).toMatchObject({ despuesDelCierre: 59, cumple: false });
  });

  it('is unknown while a piece is missing', () => {
    expect(vigenciaBoleta(fechas())).toBeNull();
    expect(vigenciaBoleta({ ...base, cierre: null })).toBeNull();
    expect(vigenciaBoleta({ ...base, boleta: { ...base.boleta, emision: null } })).toBeNull();
    expect(vigenciaBoleta({ ...base, boleta: { ...base.boleta, duracion: null } })).toBeNull();
    expect(vigenciaBoleta({ ...base, boleta: { ...base.boleta, vigenciaExigida: null } })).toBeNull();
  });
});

describe('calcularAlertas', () => {
  it('has nothing to say about an empty project', () => {
    expect(calcularAlertas(EMPTY_STATE, HOY)).toEqual([]);
  });

  it('flags a late task and says how late', () => {
    const [alerta] = calcularAlertas(conTareas([tarea('a', { titulo: 'Balance', fecha: '2026-12-10', area: 'Contabilidad y finanzas' })]), HOY);
    expect(alerta).toMatchObject({ kind: 'vencida', tone: 'danger', tareaId: 'a' });
    expect(alerta.text).toBe('Vencida hace 8 días (10-12-2026): Balance, a cargo de Contabilidad y finanzas.');
  });

  it('flags the tasks due in 3 days or fewer, today included, and not the fourth day', () => {
    const state = conTareas([
      tarea('hoy', { fecha: HOY }),
      tarea('tres', { fecha: addDays(HOY, 3) }),
      tarea('cuatro', { fecha: addDays(HOY, 4) }),
    ]);
    const porVencer = calcularAlertas(state, HOY).filter((alerta) => alerta.kind === 'por-vencer');
    expect(porVencer.map((alerta) => alerta.tareaId)).toEqual(['hoy', 'tres']);
    expect(porVencer[0].text).toMatch(/^Vence hoy/);
    expect(porVencer[1].text).toMatch(/^Vence en 3 días/);
  });

  it('does not flag a delivered task, however late', () => {
    expect(kinds(conTareas([tarea('a', { fecha: '2026-12-01', estado: 'entregada', entregado: 'doc.pdf' })]))).toEqual([]);
  });

  it('keeps flagging a task that only acknowledged receipt: acknowledging is not delivering', () => {
    const state = conTareas([tarea('a', { fecha: '2026-12-10', estado: 'acuso', estadoDesde: HOY }), tarea('b', { fecha: addDays(HOY, 1), estado: 'acuso', estadoDesde: HOY })]);
    expect(kinds(state)).toEqual(['vencida', 'por-vencer']);
  });

  it('flags a task that acknowledged receipt more than 2 days ago and did not move', () => {
    const at = (days: number) => conTareas([tarea('a', { estado: 'acuso', estadoDesde: addDays(HOY, -days), fecha: addDays(HOY, 20) })]);
    expect(kinds(at(2))).toEqual([]);
    expect(kinds(at(3))).toEqual(['acuso-sin-avance']);
    expect(calcularAlertas(at(3), HOY)[0].text).toContain('acusó recibo hace 3 días');
    // The same days in another state say nothing.
    expect(kinds(conTareas([tarea('a', { estado: 'en-curso', estadoDesde: addDays(HOY, -9), fecha: addDays(HOY, 20) })]))).toEqual([]);
  });

  it('sorts the most serious first: boleta, late, about to expire, no progress', () => {
    const state = conTareas(
      [
        tarea('acuso', { estado: 'acuso', estadoDesde: addDays(HOY, -5), fecha: addDays(HOY, 30) }),
        tarea('pronto', { fecha: addDays(HOY, 2) }),
        tarea('tarde', { fecha: addDays(HOY, -2) }),
      ],
      { fechas: fechas({ cierre: addDays(HOY, 5) }) },
    );
    expect(kinds(state)).toEqual(['boleta-pedir', 'vencida', 'por-vencer', 'acuso-sin-avance']);
  });

  describe('the boleta', () => {
    const cierreEn = (days: number) => fechas({ cierre: addDays(HOY, days) });

    it('alerts when its issue date leaves less validity than the bases ask', () => {
      const state = conTareas([], { fechas: fechas({ cierre: '2027-01-02', boleta: { ...EMPTY_BOLETA, vigenciaExigida: 60, duracion: 30, emision: '2026-12-20' } }) });
      const [alerta] = calcularAlertas(state, HOY);
      expect(alerta).toMatchObject({ kind: 'boleta-vigencia', tone: 'danger' });
      expect(alerta.text).toContain('vence el 19-01-2027');
      expect(alerta.text).toContain('17 días después del cierre');
      expect(alerta.text).toContain('piden 60 días');
    });

    it('says «antes del cierre» when it expires before the cierre', () => {
      const state = conTareas([], { fechas: fechas({ cierre: '2027-03-01', boleta: { ...EMPTY_BOLETA, vigenciaExigida: 30, duracion: 10, emision: '2026-12-20' } }) });
      expect(calcularAlertas(state, HOY)[0].text).toContain('antes del cierre');
    });

    it('does not alert when it fits', () => {
      const state = conTareas([], { fechas: fechas({ cierre: '2027-01-02', boleta: { ...EMPTY_BOLETA, vigenciaExigida: 60, duracion: 120, emision: '2026-12-20' } }) });
      expect(calcularAlertas(state, HOY)).toEqual([]);
    });

    it('alerts when it is not asked 10 days before the cierre, and not before', () => {
      const pedir = tarea('pedir', { clave: 'boleta-pedir', fecha: addDays(HOY, 30) });
      expect(kinds(conTareas([pedir], { fechas: cierreEn(11) }))).toEqual([]);
      const alerta = calcularAlertas(conTareas([pedir], { fechas: cierreEn(10) }), HOY)[0];
      expect(alerta).toMatchObject({ kind: 'boleta-pedir', tone: 'danger', tareaId: 'pedir' });
      expect(alerta.text).toContain('Faltan 10 días para el cierre');
    });

    it('also alerts when there is no task for the boleta at all', () => {
      const alerta = calcularAlertas(conTareas([], { fechas: cierreEn(4) }), HOY)[0];
      expect(alerta).toMatchObject({ kind: 'boleta-pedir', tareaId: null });
      expect(alerta.text).toContain('no está pedida');
    });

    it('is quiet once it was asked, delivered, or issued', () => {
      const fechasCierre = cierreEn(4);
      expect(kinds(conTareas([tarea('p', { clave: 'boleta-pedir', estado: 'solicitada', fecha: addDays(HOY, 30) })], { fechas: fechasCierre }))).toEqual([]);
      expect(kinds(conTareas([tarea('t', { clave: 'boleta-tener', estado: 'entregada', entregado: 'boleta.pdf', fecha: addDays(HOY, 30) })], { fechas: fechasCierre }))).toEqual([]);
      expect(kinds(conTareas([], { fechas: { ...fechasCierre, boleta: { ...EMPTY_BOLETA, emision: addDays(HOY, -1) } } }))).toEqual([]);
    });

    it('does not ask once the cierre has passed', () => {
      expect(kinds(conTareas([], { fechas: cierreEn(-1) }))).toEqual([]);
    });

    it('counts a boleta whose emisión is still in the future as not asked', () => {
      expect(boletaPedida(conTareas([], { fechas: { ...cierreEn(4), boleta: { ...EMPTY_BOLETA, emision: addDays(HOY, 2) } } }), HOY)).toBe(false);
    });
  });
});

describe('resumenCorto', () => {
  it('counts the late ones, those of the week and the boleta', () => {
    const state = conTareas(
      [
        tarea('a', { fecha: addDays(HOY, -1) }),
        tarea('b', { fecha: addDays(HOY, 2) }),
        tarea('c', { fecha: addDays(HOY, 7) }),
        tarea('d', { fecha: addDays(HOY, 8) }),
        tarea('e', { fecha: addDays(HOY, 4), clave: 'boleta-pedir' }),
        tarea('f', { fecha: addDays(HOY, 1), estado: 'entregada', entregado: 'x' }),
      ],
      { equipo: [persona('p', 'Ana', 'Legal')] },
    );
    // a is late; b, c and e are inside the week; the boleta is the earliest of its tasks: 4 days.
    expect(resumenCorto(state, HOY)).toBe('1 vencida · 3 vencen esta semana · boleta en 4 días');
  });

  it('reads as the example of the head: «3 vencen esta semana · boleta en 4 días»', () => {
    const state = conTareas([
      tarea('a', { fecha: addDays(HOY, 1) }),
      tarea('b', { fecha: addDays(HOY, 3) }),
      tarea('c', { fecha: addDays(HOY, 4), clave: 'boleta-pedir' }),
    ]);
    expect(resumenCorto(state, HOY)).toBe('3 vencen esta semana · boleta en 4 días');
  });

  it('uses the singular and says when the boleta is late or for today', () => {
    expect(resumenCorto(conTareas([tarea('a', { fecha: addDays(HOY, 1), clave: 'boleta-tener' })]), HOY)).toBe('1 vence esta semana · boleta en 1 día');
    expect(resumenCorto(conTareas([tarea('a', { fecha: addDays(HOY, -3), clave: 'boleta-pedir' })]), HOY)).toBe('1 vencida · boleta atrasada');
    expect(resumenCorto(conTareas([tarea('a', { fecha: HOY, clave: 'boleta-pedir' })]), HOY)).toBe('1 vence esta semana · boleta para hoy');
  });

  it('forgets the boleta once it is delivered', () => {
    expect(resumenCorto(conTareas([tarea('a', { fecha: addDays(HOY, 2), clave: 'boleta-tener', estado: 'entregada', entregado: 'b.pdf' })]), HOY)).toBe('Todo entregado');
  });

  it('falls back to the cierre, or to nothing', () => {
    expect(resumenCorto(EMPTY_STATE, HOY)).toBe('Sin tareas');
    expect(resumenCorto(conTareas([], { fechas: fechas({ cierre: addDays(HOY, 15) }) }), HOY)).toBe('Cierre en 15 días');
    expect(resumenCorto(conTareas([tarea('a', { fecha: addDays(HOY, 40) })]), HOY)).toBe('Sin plazos cerca');
  });
});
