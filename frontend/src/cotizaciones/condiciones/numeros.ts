import { addDays, type Day } from '../dates';

/** Chilean numbers: `.` groups thousands and `,` is the decimal mark. «1.020» is 1020 and «950,5» is 950.5. */
export const NUMERO = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`;

/** The number written in `texto` in Chilean format, or `null`. A lone dot before one or two digits is taken as a decimal mark («1.5»). */
export function leerNumero(texto: string): number | null {
  const limpio = texto.replace(/[\s$]/g, '');
  let valor: number;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(limpio)) valor = Number(limpio.replace(/\./g, '').replace(',', '.'));
  else if (/^\d+(,\d+)?$/.test(limpio)) valor = Number(limpio.replace(',', '.'));
  else if (/^\d+\.\d{1,2}$/.test(limpio)) valor = Number(limpio);
  else return null;
  return Number.isFinite(valor) ? valor : null;
}

/** «1.020» or «950,5»: the number the way it is written in Chile, with at most `decimales` decimals. */
export function formatNumero(valor: number, decimales = 2): string {
  const fijo = valor.toFixed(decimales);
  const [entero, resto] = fijo.split('.');
  const agrupado = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const decimalesUtiles = (resto ?? '').replace(/0+$/, '');
  return decimalesUtiles === '' ? agrupado : `${agrupado},${decimalesUtiles}`;
}

/** «$412.000», or «-$412.000» below zero. */
export function formatPesos(valor: number): string {
  return `${valor < 0 ? '-' : ''}$${formatNumero(Math.abs(valor), 0)}`;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MESES_PATRON = `${MESES.join('|')}|setiembre`;

const dos = (valor: number) => String(valor).padStart(2, '0');

function dayOf(anio: number, mes: number, dia: number): Day | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const candidata = `${anio}-${dos(mes)}-${dos(dia)}`;
  const fecha = new Date(`${candidata}T00:00:00Z`);
  return Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== candidata ? null : candidata;
}

/**
 * A date as people write it in a quote: «31-12-2026», «31/12/26», «31.12», «31 de diciembre de 2026». Without a year it is the next
 * time that day comes from `desde`. `texto` is already folded (lowercase, no accents).
 */
export function leerFecha(texto: string, desde: Day): Day | null {
  const numerica = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?$/.exec(texto.trim());
  const escrita = new RegExp(`^(\\d{1,2})\\s+de\\s+(${MESES_PATRON})(?:\\s+(?:de|del)\\s+(\\d{4}))?$`).exec(texto.trim());
  let dia: number;
  let mes: number;
  let anioTexto: string | undefined;
  if (numerica) {
    dia = Number(numerica[1]);
    mes = Number(numerica[2]);
    anioTexto = numerica[3];
  } else if (escrita) {
    dia = Number(escrita[1]);
    mes = escrita[2] === 'setiembre' ? 9 : MESES.indexOf(escrita[2]) + 1;
    anioTexto = escrita[3];
  } else return null;
  if (anioTexto !== undefined) return dayOf(anioTexto.length === 2 ? 2000 + Number(anioTexto) : Number(anioTexto), mes, dia);
  const anioDesde = Number(desde.slice(0, 4));
  const esteAnio = dayOf(anioDesde, mes, dia);
  if (esteAnio !== null && esteAnio >= desde) return esteAnio;
  return dayOf(anioDesde + 1, mes, dia);
}

function weekday(day: Day): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** The day that is `count` business days after `desde`: Saturdays and Sundays are skipped, holidays are not known. */
export function addBusinessDays(desde: Day, count: number): Day {
  let day = desde;
  let left = count;
  while (left > 0) {
    day = addDays(day, 1);
    const w = weekday(day);
    if (w !== 0 && w !== 6) left -= 1;
  }
  return day;
}

/** «03-01»: day and month, the way the quotes are written. */
export function formatDiaMes(day: Day): string {
  return `${day.slice(8, 10)}-${day.slice(5, 7)}`;
}

/** «31-12-2026». */
export function formatFechaCompleta(day: Day): string {
  return `${day.slice(8, 10)}-${day.slice(5, 7)}-${day.slice(0, 4)}`;
}
