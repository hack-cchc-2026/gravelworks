// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { contadorCampana } from './campana';
import { HOY, tarea } from './datosPrueba';
import { icsParaPersona, mailtoHref, plegarLinea, resumenParaPersona } from './resumen';
import type { TareaAsignada } from './carga';

const asignada = (id: string, extra: Parameters<typeof tarea>[1] = {}, proyecto = 'Edificio Norte'): TareaAsignada => ({ projectId: 'p1', proyecto, tarea: tarea(id, { titulo: `Tarea ${id}`, ...extra }) });

describe('resumenParaPersona', () => {
  const tareas = [
    asignada('otra', { fecha: '2027-01-10', estado: 'pendiente' }),
    asignada('sinfecha', { fecha: null }),
    asignada('semana', { fecha: '2026-12-20', estado: 'solicitada' }),
    asignada('vencida2', { fecha: '2026-12-16', estado: 'en-curso' }),
    asignada('vencida1', { fecha: '2026-12-10', estado: 'bloqueada' }, 'Bodega Sur'),
    asignada('entregada', { fecha: '2026-12-01', estado: 'entregada', entregado: 'x.pdf' }),
    asignada('propuesta', { fecha: '2026-12-02', propuesta: true }),
  ];

  it('puts the late ones first, then this week, then the rest, with project, date and state', () => {
    const resumen = resumenParaPersona('Ana Pérez', tareas, HOY);
    const cuerpo = resumen.cuerpo;

    expect(resumen).toMatchObject({ vacio: false, total: 5, vencidas: 2, semana: 1, resto: 2 });
    const orden = ['VENCIDAS (2)', 'Tarea vencida1', 'Tarea vencida2', 'VENCEN ESTA SEMANA', 'Tarea semana', 'OTRAS PENDIENTES (2)', 'Tarea otra', 'Tarea sinfecha'].map((trozo) => cuerpo.indexOf(trozo));
    expect(orden.every((index) => index >= 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(cuerpo).toContain('- Tarea vencida1 · Bodega Sur · 10-12-2026 (hace 8 días) · Bloqueada');
    expect(cuerpo).toContain('- Tarea semana · Edificio Norte · 20-12-2026 (en 2 días) · Solicitada');
    expect(cuerpo).toContain('- Tarea sinfecha · Edificio Norte · sin fecha · Pendiente');
    expect(cuerpo.startsWith('Hola Ana Pérez,')).toBe(true);
    expect(resumen.asunto).toBe('Tus tareas pendientes: 5, 2 vencidas');
  });

  it('leaves out what is delivered or only proposed, and invents nothing', () => {
    const { cuerpo } = resumenParaPersona('Ana', tareas, HOY);
    expect(cuerpo).not.toContain('Tarea entregada');
    expect(cuerpo).not.toContain('Tarea propuesta');
  });

  it('writes the titles in bold for WhatsApp', () => {
    expect(resumenParaPersona('Ana', tareas, HOY).whatsapp).toContain('*Vencidas (2)*');
  });

  it('says there is nothing when nothing is assigned and pending', () => {
    const vacio = resumenParaPersona('Ana', [asignada('e', { estado: 'entregada', entregado: 'x' })], HOY);
    expect(vacio.vacio).toBe(true);
    expect(vacio.total).toBe(0);
    expect(vacio.cuerpo).toBe('Hola Ana,\n\nHoy no tienes tareas asignadas y pendientes.\n\nGracias.');
    expect(resumenParaPersona('Ana', [], HOY).vacio).toBe(true);
  });

  it('does not put a late count in the subject when nothing is late', () => {
    expect(resumenParaPersona('Ana', [asignada('a', { fecha: '2026-12-25' })], HOY).asunto).toBe('Tus tareas pendientes: 1');
  });
});

describe('mailtoHref', () => {
  it('encodes the subject and the body, with %20 and not +, and email line breaks', () => {
    const href = mailtoHref(' ana@empresa.cl ', 'Tus tareas: 5, 2 vencidas', 'Hola Ana,\n\n- Tarea · ñandú & café = 100%');
    expect(href.startsWith('mailto:ana@empresa.cl?subject=')).toBe(true);
    expect(href).toContain('subject=Tus%20tareas%3A%205%2C%202%20vencidas');
    expect(href).toContain('&body=Hola%20Ana%2C%0D%0A%0D%0A-%20Tarea%20%C2%B7%20%C3%B1and%C3%BA%20%26%20caf%C3%A9%20%3D%20100%25');
    expect(href).not.toContain('+');
    expect(href).not.toContain(' ');
    const url = new URL(href);
    expect(decodeURIComponent(url.search.split('body=')[1])).toBe('Hola Ana,\r\n\r\n- Tarea · ñandú & café = 100%');
  });
});

describe('icsParaPersona', () => {
  const now = new Date('2026-12-18T15:30:00Z');

  it('makes a valid calendar with one all-day event per dated task', () => {
    const ics = icsParaPersona('Ana', [asignada('a', { fecha: '2026-12-20', estado: 'en-curso', nota: 'Con firma; y timbre, hoy' }), asignada('b', { fecha: null }), asignada('c', { fecha: '2026-12-31' })], now) as string;

    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261220\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20261221\r\n');
    // The end of the month: the day after the 31st is the 1st of the next year.
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n');
    expect(ics).toContain('DTSTAMP:20261218T153000Z\r\n');
    expect(ics).toContain('UID:p1-a@gravelworks\r\n');
    expect(ics).toContain('SUMMARY:Tarea a (Edificio Norte)');
    expect(ics).toContain('DESCRIPTION:Estado: En curso\\nCon firma\\; y timbre\\, hoy');
    // No task without a date is in the file, and no line is bare LF.
    expect(ics).not.toContain('Tarea b');
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('is empty when no task has a date', () => {
    expect(icsParaPersona('Ana', [asignada('b', { fecha: null })], now)).toBeNull();
    expect(icsParaPersona('Ana', [], now)).toBeNull();
  });

  it('folds long lines to 75 bytes and keeps the text', () => {
    const lines = plegarLinea(`SUMMARY:${'ñ'.repeat(100)}`);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(lines.map((line, index) => (index === 0 ? line : line.slice(1))).join('')).toBe(`SUMMARY:${'ñ'.repeat(100)}`);
  });
});

describe('contadorCampana', () => {
  it('counts the late tasks and the ones due today, and nothing else', () => {
    const contador = contadorCampana(
      [
        asignada('v1', { fecha: '2026-12-01' }),
        asignada('v2', { fecha: '2026-12-17', estado: 'bloqueada' }),
        asignada('h', { fecha: HOY }),
        asignada('m', { fecha: '2026-12-19' }),
        asignada('s', { fecha: null }),
        asignada('e', { fecha: '2026-12-01', estado: 'entregada', entregado: 'x' }),
        asignada('p', { fecha: '2026-12-01', propuesta: true }),
      ],
      HOY,
    );
    expect(contador).toEqual({ vencidas: 2, hoy: 1, total: 3 });
  });

  it('is zero when there is nothing to do', () => {
    expect(contadorCampana([], HOY)).toEqual({ vencidas: 0, hoy: 0, total: 0 });
  });
});
