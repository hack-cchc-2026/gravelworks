import { describe, expect, it } from 'vitest';
import { textoSolicitud } from './solicitud';
import { HOY, conTareas, persona, tarea } from './testData';

describe('textoSolicitud', () => {
  const equipo = [
    persona('estudio', 'Responsable del estudio', 'Estudios', { responsableEstudio: true, contacto: 'estudios@ejemplo.cl' }),
    persona('conta', 'Responsable de contabilidad', 'Contabilidad y finanzas'),
  ];
  const t = tarea('t', { titulo: 'Balance y estado de resultados', sobre: 'Administrativo', responsableId: 'conta', fecha: '2026-12-21', nota: 'Auditado.' });

  it('says what is needed, for which envelope, by when and to whom to return it', () => {
    const text = textoSolicitud(conTareas([t], { equipo }), t, 'Edificio Las Araucarias', HOY);
    expect(text).toBe(
      [
        'Asunto: Balance y estado de resultados para la licitación «Edificio Las Araucarias»',
        '',
        'Hola Responsable de contabilidad,',
        '',
        'Para la licitación «Edificio Las Araucarias» necesitamos lo siguiente.',
        '',
        'Qué se necesita: Balance y estado de resultados',
        'Para el sobre: Administrativo',
        'Fecha límite: 21-12-2026 (en 3 días)',
        'Detalle: Auditado.',
        '',
        'Por favor responde este correo cuando lo recibas, para saber que está en curso, y envía el documento a Responsable del estudio (estudios@ejemplo.cl).',
        '',
        'Gracias.',
      ].join('\n'),
    );
  });

  it('copes with a task without person, date, note, contact or study lead', () => {
    const lone = tarea('x', { titulo: 'Flujo de caja', sobre: 'Económico' });
    const text = textoSolicitud(conTareas([lone]), lone, '', HOY);
    expect(text).toContain('Hola,');
    expect(text).toContain('para la licitación\n');
    expect(text).toContain('Fecha límite: por confirmar');
    expect(text).not.toContain('Detalle:');
    expect(text).toContain('envía el documento a la persona que lleva el estudio.');
  });

  it('writes only the name when the study lead has no contact', () => {
    const state = conTareas([t], { equipo: [persona('estudio', 'Ana', 'Estudios', { responsableEstudio: true }), equipo[1]] });
    expect(textoSolicitud(state, t, 'X', HOY)).toContain('envía el documento a Ana.');
  });
});
