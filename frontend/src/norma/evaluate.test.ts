// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Condition, Measurement } from '../api/types';
import { makeCondition } from '../vista3d/fixtures';
import { evaluar, formatMeters, inchesToMeters, type Estado, type NormaInput, type Resultado } from './evaluate';
import { REGLAS, type Destino, type ReglaId } from './rules';

/** Meters to the inches a partida stores. */
const inches = (meters: number) => meters / 0.0254;

const muro = (alto: number | null, name = 'Muro exterior') =>
  makeCondition({
    id: `c-${name}`,
    name,
    kind: 'linear',
    height_in: alto === null ? null : inches(alto),
    width_in: 8,
  });
const pasillo = (opts: { ancho?: number | null; alto?: number | null; name?: string }) =>
  makeCondition({
    id: `c-${opts.name ?? 'Pasillo'}`,
    name: opts.name ?? 'Pasillo',
    kind: 'linear',
    width_in: opts.ancho == null ? null : inches(opts.ancho),
    height_in: opts.alto == null ? null : inches(opts.alto),
  });
const escalera = (opts: { ancho?: number; kind?: Condition['kind']; name?: string; alto?: number }) =>
  makeCondition({
    id: `c-${opts.name ?? 'Escalera'}`,
    name: opts.name ?? 'Escalera',
    kind: opts.kind ?? 'linear',
    width_in: opts.ancho === undefined ? null : inches(opts.ancho),
    height_in: opts.alto === undefined ? null : inches(opts.alto),
    depth_in: 11,
  });
const rampa = (slope: number, name = 'Rampa de evacuación') => makeCondition({ id: `c-${name}`, name, kind: 'linear', slope_pct: slope });
const puertas = (opts: { ancho?: number | null; alto?: number | null; name?: string }) =>
  makeCondition({
    id: `c-${opts.name ?? 'Puertas'}`,
    name: opts.name ?? 'Puertas',
    kind: 'count',
    width_in: opts.ancho == null ? null : inches(opts.ancho),
    height_in: opts.alto == null ? null : inches(opts.alto),
  });

function revisar(destino: Destino | null, conditions: Condition[], measurements: Measurement[] = []) {
  const input: NormaInput = { destino, conditions, measurements };
  return evaluar(input);
}

function de(id: ReglaId, destino: Destino, conditions: Condition[], measurements: Measurement[] = []): Resultado {
  const result = revisar(destino, conditions, measurements).resultados.find((r) => r.regla.id === id);
  if (!result) throw new Error(`rule ${id} not in the revision`);
  return result;
}

const estadoDe = (id: ReglaId, destino: Destino, conditions: Condition[]): Estado => de(id, destino, conditions).estado;

describe('units', () => {
  it('rounds to the millimeter, so a partida of 35.4331 in is 0,90 m and not 0,8999', () => {
    expect(inchesToMeters(35.4331)).toBe(0.9);
    expect(inchesToMeters(92.126)).toBe(2.34);
    expect(inchesToMeters(78.7402)).toBe(2);
  });

  it('writes meters with a comma and no needless zeros', () => {
    expect(formatMeters(0.9)).toBe('0,90 m');
    expect(formatMeters(2.34)).toBe('2,34 m');
    expect(formatMeters(0.875)).toBe('0,875 m');
    expect(formatMeters(2)).toBe('2,00 m');
  });
});

describe('what the building is', () => {
  it('leaves every rule not verifiable until the kind of building is said', () => {
    const { resultados, resumen } = revisar(null, [muro(2.34)]);
    expect(resultados.every((r) => r.estado === 'no_verificable')).toBe(true);
    expect(resultados[0].detalle).toContain('tipo de edificación');
    expect(resultados.every((r) => r.resolver === null)).toBe(true);
    expect(resumen).toMatchObject({
      total: REGLAS.length,
      verificables: 0,
      cumplen: 0,
      noCumplen: 0,
      noVerificables: REGLAS.length,
    });
  });

  it('marks as not applicable the articles the building is outside of', () => {
    const result = de('altura-docente', 'colectiva', [muro(2.1)]);
    expect(result.estado).toBe('no_aplica');
    expect(result.detalle).toContain('Edificio colectivo de viviendas');
    expect(estadoDe('pasillo-ancho', 'vivienda', [pasillo({ ancho: 0.8 })])).toBe('no_aplica');
  });

  it('in a school the general rule that Chapter 5 replaces stays not verifiable, with the reason, never not applicable', () => {
    const pasillos = de('pasillo-ancho', 'escolar', [pasillo({ ancho: 0.8 })]);
    expect(pasillos.estado).toBe('no_verificable');
    expect(pasillos.detalle).toContain('art. 4.5.9');
    expect(de('escalera-ancho', 'escolar', [escalera({ ancho: 1 })]).detalle).toContain('art. 4.5.10');
    const habitable = de('altura-habitable', 'escolar', [muro(2.1)]);
    expect(habitable.detalle).toContain('art. 4.5.6');
    // Art. 4.1.1 does not name schools, so the rule does not say the other rooms follow it.
    expect(habitable.detalle).not.toContain('siguen este artículo');
    expect(habitable.detalle).toContain('no nombra a los locales escolares');
    expect(estadoDe('puerta-escape', 'escolar', [puertas({ ancho: 0.9, alto: 2 })])).toBe('no_verificable');
  });

  it('art. 4.1.7 reaches schools (art. 4.5.1): its rules are judged there', () => {
    expect(estadoDe('puerta-libre', 'escolar', [puertas({ ancho: 0.9 })])).toBe('no_verificable');
    expect(de('puerta-libre', 'escolar', [puertas({ ancho: 0.8, name: 'Puerta de acceso al edificio' })]).estado).toBe('no_cumple');
    expect(estadoDe('rampa-accesible', 'escolar', [rampa(13, 'Rampa accesible')])).toBe('no_cumple');
    expect(estadoDe('rampa-accesible', 'escolar', [rampa(7, 'Rampa accesible')])).toBe('cumple');
  });

  it('art. 4.1.4 only reaches the commercial or industrial rooms of a collective building: not verifiable, not applicable', () => {
    expect(de('ventilacion-doceava', 'colectiva', []).detalle).toContain('locales comerciales o industriales');
    expect(estadoDe('ventilacion-doceava', 'vivienda', [])).toBe('no_aplica');
  });

  it('counts only what applies: not applicable rules are in neither Y nor the not verifiable', () => {
    const { resumen } = revisar('vivienda', [muro(2.4)]);
    expect(resumen.aplican).toBe(REGLAS.filter((r) => r.aplicaA.includes('vivienda')).length);
    expect(resumen.noAplican).toBe(REGLAS.length - resumen.aplican);
    expect(resumen.cumplen + resumen.noCumplen + resumen.noVerificables).toBe(resumen.aplican);
    expect(resumen.verificables).toBe(resumen.cumplen + resumen.noCumplen);
  });
});

describe('alturas', () => {
  it('altura-habitable: the height of the partida is shown, never judged as floor to ceiling', () => {
    for (const alto of [2.34, 2.3, 2.2, 1.9]) {
      const result = de('altura-habitable', 'colectiva', [muro(alto)]);
      expect(result.estado).toBe('no_verificable');
      expect(result.resolver).toBeNull();
      expect(result.medido).toBe(`${formatMeters(alto)} en «Muro exterior»`);
      expect(result.detalle).toContain(`dice ${formatMeters(alto)}`);
      expect(result.detalle).toContain('altura de piso a cielo');
    }
    expect(de('altura-habitable', 'colectiva', [muro(null)]).detalle).toBe('Falta el alto de «Muro exterior».');
    expect(de('altura-habitable', 'colectiva', []).detalle).toBe('La hoja no tiene una partida de muros.');
  });

  it('altura-habitable: walls that enclose no room (cierros, antepechos) are not even shown', () => {
    const cierro = muro(1.8, 'Cierro perimetral');
    const antepecho = muro(0.9, 'Antepecho de terraza');
    expect(de('altura-habitable', 'colectiva', [muro(2.4), cierro, antepecho]).medido).toBe('2,40 m en «Muro exterior»');
    expect(de('altura-habitable', 'colectiva', [cierro]).detalle).toBe('La hoja no tiene una partida de muros.');
  });

  it('altura-habitable: with several walls it shows the lowest one', () => {
    const result = de('altura-habitable', 'publico', [muro(2.5, 'Muro exterior'), muro(2.25, 'Tabique interior')]);
    expect(result.estado).toBe('no_verificable');
    expect(result.medido).toBe('2,25 m en «Tabique interior»');
    expect(result.detalle).toContain('la menor de 2 partidas');
  });

  it('altura-docente: the same, 2,20 m in schools: the partida says it, the plan does not prove it', () => {
    for (const alto of [2.2, 2.19]) {
      const result = de('altura-docente', 'escolar', [muro(alto)]);
      expect(result.estado).toBe('no_verificable');
      expect(result.medido).toBe(`${formatMeters(alto)} en «Muro exterior»`);
    }
    expect(estadoDe('altura-docente', 'escolar', [])).toBe('no_verificable');
  });

  it('altura-evacuacion: reads the corridors, not the walls, and does not prove the clear height', () => {
    expect(de('altura-evacuacion', 'colectiva', [muro(2.4)]).detalle).toBe('La hoja no tiene una partida de pasillos.');
    for (const alto of [2.4, 2.05]) {
      const result = de('altura-evacuacion', 'publico', [pasillo({ alto })]);
      expect(result.estado).toBe('no_verificable');
      expect(result.medido).toBe(`${formatMeters(alto)} en «Pasillo»`);
      expect(result.detalle).toContain('vigas');
    }
    expect(estadoDe('altura-evacuacion', 'colectiva', [pasillo({ alto: null })])).toBe('no_verificable');
  });
});

describe('circulaciones', () => {
  it('pasillo-ancho: the width is shown, but without the occupant load it is never a cumple or a no cumple', () => {
    for (const ancho of [1.1, 1.6, 1]) {
      const result = de('pasillo-ancho', 'colectiva', [pasillo({ ancho })]);
      expect(result.estado).toBe('no_verificable');
      expect(result.medido).toBe(`${formatMeters(ancho)} en «Pasillo»`);
      expect(result.detalle).toContain('carga de ocupación');
    }
    expect(estadoDe('pasillo-ancho', 'colectiva', [pasillo({ ancho: null })])).toBe('no_verificable');
    expect(de('pasillo-ancho', 'colectiva', []).detalle).toBe('La hoja no tiene una partida de pasillos.');
  });

  it('escalera-ancho: the width is shown, but without the occupant load it is never a cumple or a no cumple', () => {
    for (const ancho of [1.2, 1]) {
      const result = de('escalera-ancho', 'colectiva', [escalera({ ancho })]);
      expect(result.estado).toBe('no_verificable');
      expect(result.medido).toBe(`${formatMeters(ancho)} en «Escalera»`);
      expect(result.detalle).toContain('carga de ocupación');
      expect(result.detalle).toContain('50 personas');
    }
    expect(estadoDe('escalera-ancho', 'colectiva', [escalera({})])).toBe('no_verificable');
    // A slab named «Losa escalera» (an area, 15 cm thick) is not a stair.
    expect(de('escalera-ancho', 'colectiva', [escalera({ ancho: 0.15, kind: 'area', name: 'Losa escalera' })]).medido).toBeNull();
  });

  it('escalera-huella and contrahuella: no field of the app means them, so they are never answered', () => {
    // «Alto» and «profundidad» of a partida are the size of the piece, not the rise and the tread of a step.
    const partidas = [escalera({ ancho: 1.2, alto: 0.17 })];
    for (const id of ['escalera-huella', 'escalera-contrahuella'] as const) {
      const result = de(id, 'colectiva', partidas);
      expect(result.estado).toBe('no_verificable');
      expect(result.detalle).toContain('huella ni la contrahuella');
    }
  });

  it('rampa-evacuacion: 12 % at most, and a rampa with no slope is not a rampa at 0 %', () => {
    expect(estadoDe('rampa-evacuacion', 'colectiva', [rampa(8)])).toBe('cumple');
    expect(estadoDe('rampa-evacuacion', 'colectiva', [rampa(12)])).toBe('cumple');
    const falla = de('rampa-evacuacion', 'publico', [rampa(15)]);
    expect(falla.estado).toBe('no_cumple');
    expect(falla.resolver).toBe('Baja la pendiente de la rampa «Rampa de evacuación» a 12 % o menos.');
    expect(de('rampa-evacuacion', 'colectiva', [rampa(0)]).detalle).toBe('Falta la pendiente de «Rampa de evacuación».');
    expect(de('rampa-evacuacion', 'colectiva', []).detalle).toBe('La hoja no tiene una partida de rampas.');
  });

  it('rampa-evacuacion: a vehicular ramp, or a ramp whose name does not say evacuation, is not judged', () => {
    for (const name of ['Rampa vehicular', 'Rampa de estacionamiento', 'Rampa', 'Rampa evacuación vehicular']) {
      const result = de('rampa-evacuacion', 'colectiva', [rampa(18, name)]);
      expect(result.estado).toBe('no_verificable');
      expect(result.resolver).toBeNull();
      expect(result.detalle).toContain('dice 18 %');
      expect(result.detalle).toContain('vehiculares');
    }
    // The ramp that says it is of evacuation is judged next to the vehicular one.
    const juntas = de('rampa-evacuacion', 'colectiva', [rampa(18, 'Rampa vehicular'), rampa(10, 'Rampa de escape')]);
    expect(juntas.estado).toBe('cumple');
    expect(juntas.medido).toBe('10 % en «Rampa de escape»');
  });
});

describe('accesibilidad', () => {
  it('rampa-accesible: 8 % passes the slope, over 12 % fails, in between depends on the length', () => {
    const cumple = de('rampa-accesible', 'publico', [rampa(8, 'Rampa accesible')]);
    expect(cumple.estado).toBe('cumple');
    expect(cumple.detalle).toContain('9 m');
    expect(estadoDe('rampa-accesible', 'publico', [rampa(13, 'Rampa accesible')])).toBe('no_cumple');
    const medio = de('rampa-accesible', 'publico', [rampa(10, 'Rampa accesible')]);
    expect(medio.estado).toBe('no_verificable');
    expect(medio.detalle).toContain('5,25 m');
    expect(estadoDe('rampa-accesible', 'publico', [])).toBe('no_verificable');
  });

  it('rampa-accesible: a vehicular ramp, or one that does not say it is accessible, is not judged', () => {
    for (const name of ['Rampa vehicular', 'Rampa de acceso de autos', 'Rampa', 'Rampa de evacuación']) {
      const result = de('rampa-accesible', 'publico', [rampa(15, name)]);
      expect(result.estado).toBe('no_verificable');
      expect(result.resolver).toBeNull();
      expect(result.detalle).toContain('dice 15 %');
    }
    expect(estadoDe('rampa-accesible', 'publico', [rampa(15, 'Rampa vehicular accesible')])).toBe('no_verificable');
    expect(estadoDe('rampa-accesible', 'publico', [rampa(15, 'Rampa universal')])).toBe('no_cumple');
  });

  it('pasillo-publico: 1,50 m only for the corridors the name says lead to the public, else it cannot tell', () => {
    // Wide is not proof: no partida is named as a corridor of public service, so the rule cannot be answered.
    const ancho = de('pasillo-publico', 'publico', [pasillo({ ancho: 1.6 })]);
    expect(ancho.estado).toBe('no_verificable');
    expect(ancho.detalle).toBe(
      'Ninguna partida se llama pasillo de atención al público. Si los hay, cumplen: todos miden al menos 1,50 m de ancho.',
    );
    expect(ancho.resolver).toBeNull();
    const nombrado = de('pasillo-publico', 'publico', [pasillo({ ancho: 1.6, name: 'Pasillo atención al público' }), pasillo({ ancho: 1.2 })]);
    expect(nombrado.estado).toBe('cumple');
    expect(nombrado.medido).toBe('1,60 m en «Pasillo atención al público»');
    expect(estadoDe('pasillo-publico', 'publico', [pasillo({ ancho: 1.6, name: 'Pasillo atención de público' })])).toBe('cumple');
    // «público» alone is not «atención de público».
    expect(estadoDe('pasillo-publico', 'publico', [pasillo({ ancho: 1.2, name: 'Pasillo público' })])).toBe('no_verificable');
    expect(estadoDe('pasillo-publico', 'publico', [pasillo({ ancho: 1.2, name: 'Pasillo atención al público' })])).toBe('no_cumple');
    const sinNombre = de('pasillo-publico', 'publico', [pasillo({ ancho: 1.2 })]);
    expect(sinNombre.estado).toBe('no_verificable');
    expect(sinNombre.detalle).toContain('atención de público');
    expect(sinNombre.detalle).toContain('La partida «Pasillo» dice 1,20 m');
    const directo = de('pasillo-publico', 'publico', [pasillo({ ancho: 1.2, name: 'Pasillo atención de público' })]);
    expect(directo.estado).toBe('no_cumple');
    expect(directo.resolver).toBe('Ensancha el pasillo «Pasillo atención de público» a 1,50 m como mínimo.');
    expect(estadoDe('pasillo-publico', 'colectiva', [pasillo({ ancho: 1.2 })])).toBe('no_verificable');
    expect(estadoDe('pasillo-publico', 'vivienda', [pasillo({ ancho: 1.2 })])).toBe('no_aplica');
  });

  it('pasillo-publico: a name that denies the term («sin», «no») is not proof of public service', () => {
    for (const name of ['Pasillo sin atención de público', 'Pasillo no público', 'Pasillo sin público']) {
      const result = de('pasillo-publico', 'publico', [pasillo({ ancho: 1.2, name })]);
      expect(result.estado, name).toBe('no_verificable');
      expect(result.resolver, name).toBeNull();
    }
    expect(estadoDe('pasillo-publico', 'publico', [pasillo({ ancho: 1.2, name: 'Pasillo de atención de público' })])).toBe('no_cumple');
  });

  it('pasillo-publico: an «accesible» corridor of 1,20 m is not a failure: accessible does not mean it leads to the public', () => {
    const accesible = de('pasillo-publico', 'publico', [pasillo({ ancho: 1.2, name: 'Pasillo accesible' })]);
    expect(accesible.estado).toBe('no_verificable');
    expect(accesible.resolver).toBeNull();
    expect(accesible.medido).toBe('1,20 m en «Pasillo accesible»');
    expect(accesible.detalle).toContain('que sea accesible no basta');
  });
});

describe('puertas', () => {
  it('puerta-libre: a nominal width over 0,90 m does not prove the free width of passage', () => {
    const result = de('puerta-libre', 'colectiva', [puertas({ ancho: 0.9, alto: 2 })]);
    expect(result.estado).toBe('no_verificable');
    expect(result.detalle).toContain('no el ancho libre de paso');
    expect(estadoDe('puerta-libre', 'colectiva', [puertas({ ancho: 1.2 })])).toBe('no_verificable');
  });

  it('puerta-libre: «dormitorio principal» is not the main entrance', () => {
    const result = de('puerta-libre', 'colectiva', [puertas({ ancho: 0.8, name: 'Puerta dormitorio principal' })]);
    expect(result.estado).toBe('no_verificable');
  });

  it('puerta-libre: a door named as the entrance under 0,90 m is a certain no cumple, a generic one is not', () => {
    const acceso = de('puerta-libre', 'publico', [puertas({ ancho: 0.8, name: 'Puerta de acceso al edificio' })]);
    expect(acceso.estado).toBe('no_cumple');
    expect(acceso.resolver).toBe('Ensancha la puerta «Puerta de acceso al edificio» a 0,90 m libre de paso como mínimo.');
    const generica = de('puerta-libre', 'publico', [puertas({ ancho: 0.8 })]);
    expect(generica.estado).toBe('no_verificable');
    expect(generica.detalle).toContain('el plano no dice cuáles son las puertas de acceso o de escape');
    expect(estadoDe('puerta-libre', 'colectiva', [])).toBe('no_verificable');
    expect(estadoDe('puerta-libre', 'colectiva', [puertas({ alto: 2 })])).toBe('no_verificable');
  });

  it('puerta-libre: «acceso», «ingreso» or «entrada» alone are not the door of the rule: they need principal, al edificio or a unit', () => {
    for (const name of ['Puerta de acceso a cocina', 'Puerta acceso dormitorio', 'Puerta de acceso', 'Puerta ingreso', 'Puerta entrada']) {
      const result = de('puerta-libre', 'publico', [puertas({ ancho: 0.8, name })]);
      expect(result.estado, name).toBe('no_verificable');
      expect(result.resolver, name).toBeNull();
    }
    for (const name of [
      'Puerta principal',
      'Puerta de acceso al edificio',
      'Puerta acceso principal',
      'Puerta de ingreso a la vivienda',
      'Puerta entrada a unidad',
      'Puerta de acceso a departamento',
      'Puerta ingreso al edificio',
      'Puerta acceso a local',
    ]) {
      expect(estadoDe('puerta-libre', 'publico', [puertas({ ancho: 0.8, name })]), name).toBe('no_cumple');
    }
  });

  it('puerta-libre: escape doors and sliding doors follow the same 0,90 m (art. 4.1.7, numeral 4)', () => {
    for (const name of ['Puerta de escape', 'Puerta corredera de acceso al edificio', 'Puerta deslizante acceso principal', 'Puerta de emergencia']) {
      const result = de('puerta-libre', 'publico', [puertas({ ancho: 0.86, name })]);
      expect(result.estado).toBe('no_cumple');
      expect(result.resolver).toBe(`Ensancha la puerta «${name}» a 0,90 m libre de paso como mínimo.`);
    }
    // At 0,90 m the nominal width leaves the free width open, escape or not.
    expect(estadoDe('puerta-libre', 'publico', [puertas({ ancho: 0.9, name: 'Puerta corredera de acceso al edificio' })])).toBe('no_verificable');
  });

  it('puerta-libre: «corredera» or «deslizante» alone are not proof: a closet door slides too', () => {
    for (const name of ['Puerta corredera clóset', 'Puerta corredera', 'Puerta deslizante']) {
      const result = de('puerta-libre', 'publico', [puertas({ ancho: 0.7, name })]);
      expect(result.estado, name).toBe('no_verificable');
      expect(result.resolver, name).toBeNull();
    }
  });

  it('«salida» alone is not an escape: a door «salida a balcón» or a ramp «salida subterráneo» is not judged', () => {
    for (const regla of ['puerta-escape', 'puerta-libre'] as const) {
      const result = de(regla, 'publico', [puertas({ ancho: 0.7, alto: 2, name: 'Puerta salida a balcón' })]);
      expect(result.estado, regla).toBe('no_verificable');
      expect(result.resolver, regla).toBeNull();
    }
    const rampaSalida = de('rampa-evacuacion', 'publico', [rampa(18, 'Rampa salida subterráneo')]);
    expect(rampaSalida.estado).toBe('no_verificable');
    expect(rampaSalida.resolver).toBeNull();
  });

  it('«salida» counts as an escape next to evacuación, emergencia or escape, or as «salida de escalera» and «salida del edificio»', () => {
    for (const name of [
      'Puerta salida de escalera',
      'Puerta salida del edificio',
      'Puerta salida de emergencia',
      'Puerta salida evacuación',
    ]) {
      const result = de('puerta-escape', 'publico', [puertas({ ancho: 0.8, alto: 2, name })]);
      expect(result.estado, name).toBe('no_cumple');
    }
    expect(de('rampa-evacuacion', 'publico', [rampa(18, 'Rampa salida del edificio')]).estado).toBe('no_cumple');
    expect(de('rampa-evacuacion', 'publico', [rampa(18, 'Rampa de salida de emergencia')]).estado).toBe('no_cumple');
  });

  it('a name of a room or space of a dwelling (closet, bathroom, bedroom, kitchen, patio...) is never the door or ramp of a rule', () => {
    const lugares = ['clóset', 'baño', 'ducha', 'bodega', 'balcón', 'terraza', 'patio', 'logia'];
    lugares.push('dormitorio', 'cocina', 'living', 'comedor', 'pieza', 'habitación', 'lavadero', 'despensa');
    for (const lugar of lugares) {
      const puerta = de('puerta-libre', 'publico', [puertas({ ancho: 0.7, name: `Puerta principal ${lugar}` })]);
      expect(puerta.estado, lugar).toBe('no_verificable');
      expect(puerta.resolver, lugar).toBeNull();
      const escape = de('puerta-escape', 'publico', [puertas({ ancho: 0.7, alto: 2, name: `Puerta de escape ${lugar}` })]);
      expect(escape.estado, lugar).toBe('no_verificable');
      const rampaDe = de('rampa-accesible', 'publico', [rampa(18, `Rampa accesible ${lugar}`)]);
      expect(rampaDe.estado, lugar).toBe('no_verificable');
    }
  });

  it('puerta-docente: from 1,20 m it passes with one or two leaves; between 0,80 and 1,20 m it depends on the level and the leaves', () => {
    expect(estadoDe('puerta-docente', 'escolar', [puertas({ ancho: 1.2, name: 'Puerta sala de clases' })])).toBe('cumple');
    for (const ancho of [0.8, 0.9, 1.1]) {
      const result = de('puerta-docente', 'escolar', [puertas({ ancho, name: 'Puerta sala de clases' })]);
      expect(result.estado, String(ancho)).toBe('no_verificable');
      expect(result.detalle).toContain('dos hojas');
      expect(result.detalle).toContain('0,60 m cada una');
    }
    expect(de('puerta-docente', 'escolar', [puertas({ ancho: 0.79, name: 'Puerta aula' })]).estado).toBe('no_cumple');
  });

  it('puerta-escape: from 0,90 m of leaf and 2,00 m of height the escape doors meet it, whichever it is', () => {
    const cumple = de('puerta-escape', 'colectiva', [puertas({ ancho: 0.9, alto: 2, name: 'Puerta de escape' })]);
    expect(cumple.estado).toBe('cumple');
    expect(cumple.detalle).toContain('«Puerta de escape» cumple.');
    expect(cumple.detalle).toContain('Se toman el ancho y el alto de la partida como los de la hoja.');
    expect(cumple.detalle).toContain('ancho libre de salida');
  });

  it('puerta-escape: with no partida named as an escape door it never says cumple, however wide the doors are', () => {
    const generica = de('puerta-escape', 'colectiva', [puertas({ ancho: 0.9, alto: 2 })]);
    expect(generica.estado).toBe('no_verificable');
    expect(generica.resolver).toBeNull();
    expect(generica.detalle).toBe('Ninguna partida se llama puerta de escape. Si las hay, cumplen: todas miden al menos 0,90 m de ancho y 2,00 m de alto.');
    expect(generica.medido).toBe('ancho 0,90 m, alto 2,00 m');
  });

  it('puerta-escape: 0,86 m is enough for an escape door but not for the exit door of the stair (0,90 m): not a cumple', () => {
    for (const ancho of [0.85, 0.86, 0.89]) {
      const generica = de('puerta-escape', 'colectiva', [puertas({ ancho, alto: 2 })]);
      expect(generica.estado).toBe('no_verificable');
      expect(generica.resolver).toBeNull();
      expect(generica.medido).toBe(`ancho ${formatMeters(ancho)}, alto 2,00 m`);
      expect(generica.detalle).toContain('puerta de salida de la escalera');
      expect(generica.detalle).toContain('0,90 m');
      const escape = de('puerta-escape', 'colectiva', [puertas({ ancho, alto: 2, name: 'Puerta de escape' })]);
      expect(escape.estado).toBe('no_verificable');
    }
  });

  it('puerta-escape: a short generic door cannot be called an escape door; a named one can', () => {
    const generica = de('puerta-escape', 'publico', [puertas({ ancho: 0.8, alto: 2 })]);
    expect(generica.estado).toBe('no_verificable');
    expect(generica.detalle).toContain('La partida «Puertas» dice 0,80 m');
    expect(generica.detalle).toContain('el plano no dice cuáles son las puertas de escape');
    const escape = de('puerta-escape', 'publico', [puertas({ ancho: 0.8, alto: 2, name: 'Puerta de escape' })]);
    expect(escape.estado).toBe('no_cumple');
    expect(escape.resolver).toBe('Lleva la puerta «Puerta de escape» a 0,85 m de ancho de hoja como mínimo.');
    const baja = de('puerta-escape', 'publico', [puertas({ ancho: 0.9, alto: 1.9, name: 'Puerta de escape' })]);
    expect(baja.estado).toBe('no_cumple');
    expect(baja.resolver).toContain('2,00 m de alto');
  });

  it('puerta-escape: a named escape door passes even when another door of the plan is narrow', () => {
    const result = de('puerta-escape', 'colectiva', [
      puertas({ ancho: 0.9, alto: 2, name: 'Puerta de escape' }),
      puertas({ ancho: 0.7, alto: 2, name: 'Puerta de bodega' }),
    ]);
    expect(result.estado).toBe('cumple');
  });

  it('puerta-escape: a door without its height is not verifiable', () => {
    const result = de('puerta-escape', 'colectiva', [puertas({ ancho: 0.9 })]);
    expect(result.estado).toBe('no_verificable');
    expect(result.detalle).toBe('Falta el alto de «Puertas».');
  });

  it('puerta-docente: 0,90 m of leaf in a school', () => {
    expect(de('puerta-docente', 'escolar', [puertas({ ancho: 0.75, name: 'Puerta sala de clases' })]).estado).toBe('no_cumple');
    // 0,85 m is enough for a parvulario (0,80 m) and not for the other levels: the plan does not say which.
    const justa = de('puerta-docente', 'escolar', [puertas({ ancho: 0.85, name: 'Puerta sala de clases' })]);
    expect(justa.estado).toBe('no_verificable');
    expect(justa.detalle).toContain('parvulario');
    expect(estadoDe('puerta-docente', 'escolar', [puertas({ ancho: 0.75 })])).toBe('no_verificable');
    expect(estadoDe('puerta-docente', 'colectiva', [puertas({ ancho: 0.9 })])).toBe('no_aplica');
  });

  it('puerta-docente: «sala» alone is not a classroom: boiler, machine, garbage or staff rooms and a «jaula» are not judged', () => {
    for (const lugar of ['sala de calderas', 'sala de máquinas', 'sala de basura', 'sala de profesores', 'jaula']) {
      const ancho = de('puerta-docente', 'escolar', [puertas({ ancho: 0.7, alto: 1.9, name: `Puerta ${lugar}` })]);
      expect(ancho.estado, lugar).toBe('no_verificable');
      expect(ancho.resolver, lugar).toBeNull();
      const vano = de('puerta-docente-vano', 'escolar', [puertas({ ancho: 0.7, alto: 1.9, name: `Puerta ${lugar}` })]);
      expect(vano.estado, lugar).toBe('no_verificable');
      expect(vano.resolver, lugar).toBeNull();
    }
    for (const lugar of ['Sala de clases', 'Sala de clase', 'Aula 1', 'Aulas', 'Sala de actividades', 'Sala cuna', 'Taller', 'Talleres', 'Laboratorio', 'Biblioteca', 'Sala docente']) {
      expect(de('puerta-docente', 'escolar', [puertas({ ancho: 0.7, alto: 1.9, name: `Puerta ${lugar}` })]).estado, lugar).toBe('no_cumple');
      expect(de('puerta-docente-vano', 'escolar', [puertas({ ancho: 0.7, alto: 1.9, name: `Puerta ${lugar}` })]).estado, lugar).toBe('no_cumple');
    }
  });

  it('puerta-docente-vano: 2,00 m of opening in a school', () => {
    const generica = de('puerta-docente-vano', 'escolar', [puertas({ alto: 2 })]);
    expect(generica.estado).toBe('no_verificable');
    expect(generica.detalle).toBe(
      'Ninguna partida se llama puerta de sala de clases, aula, taller ni laboratorio. Si las hay, cumplen: todas miden al menos 2,00 m de alto.',
    );
    expect(estadoDe('puerta-docente-vano', 'escolar', [puertas({ alto: 2, name: 'Puerta aula' })])).toBe('cumple');
    const falla = de('puerta-docente-vano', 'escolar', [puertas({ alto: 1.9, name: 'Puerta aula' })]);
    expect(falla.estado).toBe('no_cumple');
    expect(falla.resolver).toBe('Sube el vano de la puerta «Puerta aula» a 2,00 m de alto como mínimo.');
    expect(estadoDe('puerta-docente-vano', 'escolar', [puertas({ alto: 1.9 })])).toBe('no_verificable');
  });
});

describe('iluminación y ventilación', () => {
  const ventanas = makeCondition({
    id: 'c-vent',
    name: 'Ventanas',
    kind: 'linear',
    height_in: 47,
  });
  const losa = makeCondition({
    id: 'c-losa',
    name: 'Losa o radier',
    kind: 'area',
    height_in: 4,
  });
  const medidas: Measurement[] = [
    {
      condition_id: 'c-vent',
      qkey: 'surfaceAreaSingleSide.SM',
      value: 6.5,
      reason: null,
      warnings: [],
    },
    {
      condition_id: 'c-losa',
      qkey: 'areaNoBackouts.SM',
      value: 52,
      reason: null,
      warnings: [],
    },
  ];

  it('ventana-minima: the plan has no rooms, so it is never verifiable', () => {
    const result = de('ventana-minima', 'vivienda', [ventanas]);
    expect(result.estado).toBe('no_verificable');
    expect(result.detalle).toBe('El plano no asigna ventanas a recintos: no se puede saber si cada local habitable tiene una.');
  });

  it('ventilacion-doceava: never answers from the totals of the sheet, but shows them', () => {
    const result = de('ventilacion-doceava', 'publico', [ventanas, losa], medidas);
    expect(result.estado).toBe('no_verificable');
    expect(result.detalle).toContain('6,50 m²');
    expect(result.detalle).toContain('52,00 m²');
    expect(de('ventilacion-doceava', 'publico', [ventanas, losa]).detalle).not.toContain('m²');
    expect(estadoDe('ventilacion-doceava', 'vivienda', [ventanas])).toBe('no_aplica');
  });
});

describe('the demo project (Quinta Monroy)', () => {
  // The partidas the backend seeds: Muro exterior 92,126 in, Puertas 35,4331 x 78,7402 in.
  const quinta = [
    makeCondition({
      id: 'qm-muro',
      name: 'Muro exterior',
      kind: 'linear',
      height_in: 92.126,
      width_in: 6.6929,
    }),
    makeCondition({
      id: 'qm-tabique',
      name: 'Tabique o muro interior',
      kind: 'linear',
      height_in: 92.126,
      width_in: 3.937,
    }),
    makeCondition({
      id: 'qm-puertas',
      name: 'Puertas',
      kind: 'count',
      height_in: 78.7402,
      width_in: 35.4331,
    }),
    makeCondition({
      id: 'qm-vent',
      name: 'Ventanas',
      kind: 'linear',
      height_in: 47.2441,
    }),
    makeCondition({
      id: 'qm-losa',
      name: 'Losa o radier',
      kind: 'area',
      height_in: 3.937,
    }),
  ];

  it('answers no rule for a collective building, and says why it cannot answer any', () => {
    const { resultados, resumen } = revisar('colectiva', quinta);
    const cumplen = resultados.filter((r) => r.estado === 'cumple').map((r) => r.regla.id);
    // The door is a generic «Puertas» of 0,90 x 2,00 m: no partida is named as an escape door, so nothing is proven.
    expect(cumplen).toEqual([]);
    expect(resumen.noCumplen).toBe(0);
    expect(resumen.verificables).toBe(0);
    expect(resultados.find((r) => r.regla.id === 'puerta-escape')?.estado).toBe('no_verificable');
    // The height of the wall is shown as what the partida says, not as a height of floor to ceiling.
    const altura = resultados.find((r) => r.regla.id === 'altura-habitable');
    expect(altura?.estado).toBe('no_verificable');
    expect(altura?.medido).toBe('2,34 m en «Muro exterior»');
    // The door of 0,90 m is a nominal width: the free width of 4.1.7 stays open.
    expect(resultados.find((r) => r.regla.id === 'puerta-libre')?.estado).toBe('no_verificable');
  });
});
