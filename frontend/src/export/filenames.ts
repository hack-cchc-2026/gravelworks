/** Lowercase text without accents or spaces, safe inside a file name: "Liceo Maipú" becomes "liceo-maipu". */
export function slug(text: string, fallback = 'archivo'): string {
  const clean = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return clean || fallback;
}

export function quantitiesFileName(projectName: string | undefined, extension: 'xlsx' | 'csv'): string {
  return `${slug(projectName ?? '', 'proyecto')}-cantidades.${extension}`;
}

export function sheetFileName(projectName: string | undefined, sheetName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-${slug(sheetName ?? '', 'hoja')}.pdf`;
}

export function ifcFileName(projectName: string | undefined, sheetName: string | undefined): string {
  return `${slug(projectName ?? '', 'proyecto')}-${slug(sheetName ?? '', 'hoja')}.ifc`;
}
