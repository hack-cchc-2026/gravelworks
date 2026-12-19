/**
 * What the subgerente proposes in a project. The proposals come from another module (src/subgerente); this one only
 * knows their shape and where to ask for them, so the panel works the same with none. The module registers itself
 * with `registrarProveedorAcciones`; until then the list is empty and the panel shows no «Lo que propongo aquí».
 */
export type AccionPropuesta = {
  id: string;
  titulo: string;
  /** Why it is proposed: the figure or the fact that triggers it. */
  porque: string;
  /** Where to go to do it. Without it, the proposal is only information. */
  to?: string;
};

export type ProveedorAcciones = (projectId: string) => AccionPropuesta[];

export const MAX_PROPUESTAS = 3;

const NINGUNO: ProveedorAcciones = () => [];

let proveedor: ProveedorAcciones = NINGUNO;

/** Connects the source of proposals. `null` goes back to none. */
export function registrarProveedorAcciones(next: ProveedorAcciones | null): void {
  proveedor = next ?? NINGUNO;
}

/** Up to three proposals for the project. A source that fails proposes nothing: it never breaks the panel. */
export function propuestasDe(projectId: string): AccionPropuesta[] {
  if (projectId === '') return [];
  try {
    return proveedor(projectId).slice(0, MAX_PROPUESTAS);
  } catch {
    return [];
  }
}
