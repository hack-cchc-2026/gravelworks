/** The check digit of a Chilean RUT body: "76123456" gives "K" or a digit. */
export function digitoVerificador(body: string): string {
  let sum = 0;
  let factor = 2;
  for (let index = body.length - 1; index >= 0; index -= 1) {
    sum += Number(body[index]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const dv = 11 - (sum % 11);
  return dv === 11 ? '0' : dv === 10 ? 'K' : String(dv);
}

const clean = (rut: string): string => rut.replace(/[.\s-]/g, '').toUpperCase();

/** A RUT with its check digit right. Dots and the dash are optional. */
export function validarRut(rut: string): boolean {
  const value = clean(rut);
  if (!/^\d{7,8}[\dK]$/.test(value)) return false;
  return digitoVerificador(value.slice(0, -1)) === value.slice(-1);
}

/** "76.123.456-K". What does not look like a RUT is returned as it was written. */
export function formatRut(rut: string): string {
  const value = clean(rut);
  if (!/^\d{7,8}[\dK]$/.test(value)) return rut.trim();
  return `${value.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${value.slice(-1)}`;
}
