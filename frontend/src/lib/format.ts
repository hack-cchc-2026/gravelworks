const dateOptions: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
const dateFormat = new Intl.DateTimeFormat('es-CL', dateOptions);
// A date with no time ("2026-12-18") is a calendar day, not a moment: it is read as UTC midnight,
// so it is also written in UTC, or it would show the day before west of Greenwich.
const dayFormat = new Intl.DateTimeFormat('es-CL', { ...dateOptions, timeZone: 'UTC' });
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** "18 dic 2026". A moment is shown in the local day; a date with no time is shown as it is. Empty for an invalid date. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : (DATE_ONLY.test(iso) ? dayFormat : dateFormat).format(date).replace(/\./g, '');
}

/** "1 hoja" / "3 hojas". */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
