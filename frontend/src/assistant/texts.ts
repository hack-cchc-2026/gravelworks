/** Every string of the assistant panel, in Spanish, in one place. */
import type { Affected, AssistantErrorInfo, ConfirmationStatus, ReceiptSummary } from '../api/assistant';

export const TEXTS = {
  toggle: 'Preguntar',
  title: 'Pregúntale a GravelWorks',
  newConversation: 'Nueva conversación',
  resetQuestion: '¿Empezar una conversación nueva? La actual se borra.',
  resetConfirm: 'Borrar y empezar',
  close: 'Cerrar',
  loading: 'Cargando la conversación',
  retry: 'Reintentar',
  reloadConversation: 'Recargar conversación',
  loadFailed: 'No pudimos cargar la conversación. Inténtalo de nuevo.',
  connectionLost: 'Se perdió la conexión con el asistente. Vuelve a cargar la conversación.',
  emptyTitle: '¿En qué te ayudo?',
  suggestions: 'Ejemplos',
  stageSuggestions: (stage: string) => `Ejemplos de la etapa ${stage}`,
  messageLabel: 'Mensaje',
  placeholder: 'Pregunta o pide una medición',
  send: 'Enviar',
  stop: 'Detener',
  stopBusy: 'Detener',
  note: 'Respuestas de IA: revísalas antes de usarlas.',
  /** The panel of the views of the project has no model: everything it says is computed from the data. */
  proposals: 'Lo que propongo aquí',
  noteLocal: 'Respuestas calculadas con los datos del proyecto',
  placeholderLocal: 'Pregunta sobre esta vista',
  localCaption: 'Calculado con los datos del proyecto',
  viewSuggestions: (name: string) => `Preguntas sobre ${name}`,
  moreQuestions: 'Otras preguntas de esta vista',
  unavailable: 'Esta pregunta necesita el asistente con modelo, que no está activado. Prueba con:',
  noViewQuestions: 'Esta vista todavía no tiene preguntas propias. Abre una pestaña del proyecto para preguntarle al agente.',
  dictate: 'Dictar',
  stopDictation: 'Detener dictado',
  capReached: 'Esta conversación llegó a su tope de gasto. Inicia una nueva.',
  thinking: 'Pensando',
  writing: 'Escribiendo',
  stopping: 'Deteniendo',
  reconnecting: 'Reconectando',
  cancel: 'Cancelar',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado · no cambió nada',
  expired: 'Venció · no cambió nada',
  stale: 'Quedó desactualizado · no cambió nada',
  undo: 'Deshacer',
  undone: 'Se deshicieron los cambios de este mensaje.',
  undoNotLatest: 'Solo se puede deshacer el último mensaje que cambió la cubicación.',
  undoUnavailable: 'Deshacer todavía no está disponible en este ambiente.',
  reversible: 'podrás deshacerlo después',
  irreversible: 'no se puede deshacer',
  receiptFallback: 'Se aplicaron cambios',
  stopFailed: 'No pudimos detener la respuesta. Inténtalo de nuevo.',
  resetFailed: 'No pudimos reiniciar la conversación. Inténtalo de nuevo.',
  failed: 'El asistente no pudo completar la solicitud.',
  failedSaved: 'Lo que ya se guardó se conserva. Escribe «Continúa» para seguir.',
  interrupted: 'El asistente se interrumpió. Lo que ya se guardó se conserva.',
  usageLimit: 'Esta conversación llegó a su tope de gasto.',
} as const;

export const DEFAULT_ACTIVITY = 'Trabajando en la cubicación';

/**
 * What the backend sends in `display_text` of `agent.activity`, mapped to Spanish.
 * The keys are wire values (reference spec 006 §14.4), not texts of this app.
 */
const ACTIVITY_TEXTS: Record<string, string> = {
  'Finding project sheets': 'Buscando las hojas del proyecto',
  'Reviewing the plan': 'Revisando el plano',
  'Reviewing the takeoff': 'Revisando la cubicación',
  'Checking dimensions': 'Revisando medidas',
  'Setting the plan scale': 'Fijando la escala del plano',
  'Updating conditions': 'Actualizando partidas',
  'Drawing and adjusting geometry': 'Dibujando y ajustando mediciones',
  'Removing geometry': 'Borrando mediciones',
  'Loading trade guidance': 'Cargando la guía de la especialidad',
  'Working on the takeoff': DEFAULT_ACTIVITY,
};

export function activityText(displayText: string): string {
  return ACTIVITY_TEXTS[displayText] ?? DEFAULT_ACTIVITY;
}

/** One line for the running activities: two at most, then «y N más». */
export function joinActivities(texts: string[]): string {
  const unique = [...new Set(texts)];
  const shown = unique.slice(0, 2).join(' · ');
  return unique.length > 2 ? `${shown} y ${unique.length - 2} más` : shown;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function affectedText(affected: Affected[]): string[] {
  return affected
    .filter((a) => a.count > 0)
    .map((a) => {
      if (a.kind === 'condition') return plural(a.count, 'partida', 'partidas');
      if (a.kind === 'measurement') return plural(a.count, 'medición', 'mediciones');
      return plural(a.count, 'escala', 'escalas');
    });
}

export function confirmationSubline(card: { quantity?: string | null; affected?: Affected[]; reversible?: boolean }): string {
  return [card.quantity, ...affectedText(card.affected ?? []), card.reversible ? TEXTS.reversible : TEXTS.irreversible]
    .filter(Boolean)
    .join(' · ');
}

export function resolutionText(status: Exclude<ConfirmationStatus, 'pending'>): string {
  return TEXTS[status];
}

export function receiptText(receipt: ReceiptSummary): string {
  const scales = receipt.scale_pages.length;
  const parts = [
    receipt.created.conditions > 0 && plural(receipt.created.conditions, 'partida creada', 'partidas creadas'),
    receipt.created.shapes > 0 && plural(receipt.created.shapes, 'medición dibujada', 'mediciones dibujadas'),
    receipt.updated.conditions > 0 && plural(receipt.updated.conditions, 'partida editada', 'partidas editadas'),
    receipt.updated.shapes > 0 && plural(receipt.updated.shapes, 'medición editada', 'mediciones editadas'),
    receipt.deleted.shapes > 0 && plural(receipt.deleted.shapes, 'medición borrada', 'mediciones borradas'),
    scales > 0 && plural(scales, 'escala fijada', 'escalas fijadas'),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : TEXTS.receiptFallback;
}

/** Message for an `operation.failed` event. The backend text is English and generic, so it is replaced. */
export function failureText(error: AssistantErrorInfo | undefined): string {
  if (!error) return TEXTS.failed;
  if (error.code === 'assistant_connection_interrupted') return TEXTS.interrupted;
  if (error.code === 'usage_limit') return TEXTS.usageLimit;
  return error.next_step ? `${TEXTS.failed} ${TEXTS.failedSaved}` : TEXTS.failed;
}

const usd = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatUsd(value: number): string {
  return `US$ ${usd.format(value)}`;
}

export function usageText(spent: number, cap: number): string {
  return `${formatUsd(spent)} de ${formatUsd(cap)} usados`;
}

/** Seconds as `m:ss`. */
export function clock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
