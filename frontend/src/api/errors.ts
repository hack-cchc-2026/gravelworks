/** Error body of the API: `{ code, message, details }`. */
export type ApiErrorBody = { code: string; message: string; details?: Record<string, unknown> };

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.code === 'string' && typeof v.message === 'string';
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** status 0 = the request never reached the server. */
export function networkError(cause?: unknown): ApiError {
  const error = new ApiError(0, 'network_error', 'No se pudo conectar con el servidor.');
  if (cause !== undefined) (error as { cause?: unknown }).cause = cause;
  return error;
}

const MESSAGES: Record<string, string> = {
  // Companies and roles (spec 014). The 401 and `not_a_member` also stop the whole app (`empresa/AccessGate.tsx`).
  unauthenticated: 'Tu sesión venció. Vuelve a cargar la página para entrar de nuevo.',
  not_a_member: 'No perteneces a esta empresa. Pide acceso a un administrador.',
  role_required: 'Tu rol en esta empresa no permite hacer esto. Pídeselo a un administrador.',
  forbidden: 'No tienes permiso para hacer esto en esta empresa.',
  member_exists: 'Esa persona ya es miembro de la empresa.',
  last_owner: 'La empresa no puede quedar sin dueño. Nombra a otro dueño antes.',
  network_error: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
  not_found: 'No encontramos lo que buscas.',
  file_too_large: 'El archivo supera los 200 MB.',
  empty_file: 'El archivo está vacío.',
  unsupported_file_type: 'Ese tipo de archivo no se admite. Sube un PDF, JPG o PNG.',
  dwg_conversion_failed: 'No se pudo convertir el DWG.',
  upload_incomplete: 'La subida quedó incompleta. Vuelve a subir el archivo.',
  upload_already_completed: 'Ese archivo ya se había subido.',
  page_not_ready: 'La hoja todavía se está procesando.',
  duplicate_condition: 'Ya existe una partida de ese tipo con ese nombre.',
  invalid_quantities: 'Esa combinación de cantidad y unidad no es válida para este tipo de partida.',
  invalid_shape: 'Esa forma no es válida.',
  id_conflict: 'Esa forma ya existe en otra hoja.',
  validation_error: 'Hay datos que no son válidos.',
  project_busy: 'El asistente todavía está respondiendo en este proyecto. Espera a que termine o detenlo.',
  message_conflict: 'Ese mensaje choca con uno ya guardado. Vuelve a escribirlo.',
  not_pending: 'Ese cambio ya no está esperando una decisión. No se cambió nada.',
  assistant_busy: 'El asistente está ocupado ahora. Inténtalo de nuevo en un momento.',
  // The study routes answer it for a package they cannot read (an empty, encrypted or broken ZIP), among others.
  invalid_study: 'El paquete no se pudo preparar. Revisa que sea un ZIP válido, sin contraseña ni rutas repetidas.',
  cubicacion_busy: 'Ya hay una cubicación en curso en este proyecto. Espera a que termine.',
  revision_not_completed: 'Solo se puede editar o refinar una revisión completa.',
  revision_not_draft: 'Esta revisión ya no está en borrador: se cerró antes. Vuelve a la cubicación para verla.',
  invalid_result: 'La revisión no se pudo cerrar porque el resultado no pasó la validación. Sigue en borrador: revisa tus correcciones.',
  idempotency_conflict: 'Ese pedido choca con uno anterior. Vuelve a intentarlo.',
  // Manifest of antecedents (contract 03 v1.2).
  manifest_preparing: 'Hay antecedentes que todavía se están preparando. Espera a que terminen para pedir la cubicación.',
  partial_scope_required:
    'Hay antecedentes que no se pueden leer o falta revisarlos. Cargamos su estado actual: decide si cubicar sin ellos (alcance parcial) y vuelve a pedirla.',
  manifest_stale: 'Los antecedentes cambiaron mientras decidías. Cargamos su estado actual: revísalo y vuelve a pedir la cubicación.',
  invalid_scope: 'El alcance parcial incluye documentos que ya no lo necesitan. Cargamos el estado actual de los antecedentes: revísalo y vuelve a intentarlo.',
  manifest_empty: 'El proyecto no tiene antecedentes para cubicar.',
  document_not_failed: 'Ese documento ya no está con error. Cargamos su estado actual.',
  // Working budget and offers of the study.
  budget_version_changed: 'El presupuesto cambió mientras lo editabas. Cargamos la versión actual: revisa y vuelve a guardar.',
  offer_incomplete: 'La oferta todavía tiene partidas sin decidir o sin valorizar. Resuélvelas antes de cerrarla.',
  offer_request_reused: 'Ese cierre choca con uno anterior. Vuelve a intentarlo.',
  price_catalog_changed: 'El catálogo de precios cambió mientras guardabas. Vuelve a intentarlo.',
  assistant_unconfigured: 'El asistente no está configurado en este ambiente.',
  // Copiloto of a cubicación revision (spec 012).
  copilot_busy: 'El copiloto todavía está respondiendo en esta revisión. Espera un momento y vuelve a enviar.',
  stale_version: 'Cambió mientras tanto; pídele una propuesta nueva.',
  reviewer_required: 'Escribe tu nombre: se guarda como revisor de la decisión.',
  proposal_not_pending: 'Esta propuesta ya no aplica; pídele al copiloto una nueva.',
  proposal_mismatch: 'Esta propuesta no corresponde a la revisión abierta. No se guardó nada.',
  copiloto_unavailable: 'El copiloto no está disponible en este ambiente. Puedes seguir revisando la tabla y corregir a mano.',
  UNDO_NOT_LATEST: 'Solo se puede deshacer el último mensaje que cambió la cubicación.',
  UNDO_ATTEMPTED: 'Ya se intentó deshacer este mensaje. Revisa la cubicación.',
  UNDO_CHANGED: 'La cubicación cambió después de este mensaje; deshacer pisaría una edición posterior.',
  UNDO_UNSUPPORTED: 'Este mensaje incluye cambios que todavía no se pueden deshacer.',
};

/** Message to show a person, in Spanish. Falls back to a generic sentence. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // Own keys only: a code called "constructor" or "toString" is an unknown code.
    if (Object.hasOwn(MESSAGES, error.code)) return MESSAGES[error.code];
    if (error.status === 404) return MESSAGES.not_found;
    if (error.status === 401) return MESSAGES.unauthenticated;
    if (error.status === 403) return MESSAGES.forbidden;
    if (error.status >= 500) return 'El servidor tuvo un problema. Inténtalo de nuevo en un momento.';
  }
  return 'Algo salió mal. Inténtalo de nuevo.';
}
