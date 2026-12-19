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

export function sheetFileName(projectName: string | undefined, sheetName: string | undefined, extension: 'pdf' | 'dxf' | 'ifc' = 'pdf'): string {
  return `${slug(projectName ?? '', 'proyecto')}-${slug(sheetName ?? '', 'hoja')}.${extension}`;
}

/** `<project>-<sheet>-maqueta-1-100.stl`: the printable model of a sheet, with its scale in the name. */
export function maquetaFileName(projectName: string | undefined, sheetName: string | undefined, denominator: number, extension: 'stl' | '3mf'): string {
  return `${slug(projectName ?? '', 'proyecto')}-${slug(sheetName ?? '', 'hoja')}-maqueta-1-${denominator}.${extension}`;
}
