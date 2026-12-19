import { describe, expect, it } from 'vitest';
import { diffDays } from '../gestion/dates';
import { ejemploGestion } from '../gestion/ejemplo';
import { HOY } from '../gestion/testData';
import { alertasBoletas } from './alertas';
import { ejemploBoleta } from './ejemplo';
import { vencimientoEfectivo, vigencia } from './model';

describe('the sample boleta of Edificio Las Araucarias', () => {
  const cierre = '2027-01-02';
  const boleta = ejemploBoleta(HOY, cierre);

  it('is a seriedad boleta issued 6 days ago, with an extension for the postponed cierre', () => {
    expect(boleta).toMatchObject({ tipo: 'seriedad', estado: 'emitida', banco: 'Banco Estado', moneda: 'CLP', monto: 4_200_000 });
    expect(diffDays(boleta.emision ?? '', HOY)).toBe(6);
    expect(boleta.extensiones).toHaveLength(1);
    expect(boleta.extensiones[0]).toMatchObject({ motivo: 'Postergación del cierre por aclaración N°3', estado: 'solicitada' });
  });

  it('expires before the minimum validity, which the extension asked would fix', () => {
    expect(vigencia(boleta, cierre)).toMatchObject({ cumple: false, holgura: -5 });
    const aprobada = { ...boleta, extensiones: boleta.extensiones.map((item) => ({ ...item, estado: 'aprobada' as const })) };
    expect(vencimientoEfectivo(aprobada)).toBe(boleta.extensiones[0].nuevoVencimiento);
    expect(vigencia(aprobada, cierre)?.cumple).toBe(true);
  });

  it('has the three documents, the letter being the one of the extension', () => {
    expect(boleta.documentos.map((doc) => doc.tipo)).toEqual(['solicitud', 'boleta', 'extension']);
    expect(boleta.documentos[2].extensionId).toBe(boleta.extensiones[0].id);
  });

  it('is part of the sample tender, and leaves one warning only', () => {
    const state = ejemploGestion(HOY);
    expect(state.boletas).toEqual([ejemploBoleta(HOY, state.fechas.cierre ?? '')]);
    const alertas = alertasBoletas(state.boletas, state.fechas.cierre, HOY);
    expect(alertas.map((alerta) => [alerta.kind, alerta.tone])).toEqual([['boleta-vigencia', 'warning']]);
  });
});
