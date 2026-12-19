import { addDays, daysBetween, type Day } from './dates';

/** Days from today to the confirmation of participation. */
export const CONFIRM_DAYS_FROM_TODAY = 5;
/** Days between the deadline for the quotes and the close of the tender, kept to review them. */
export const QUOTE_DAYS_BEFORE_CLOSE = 15;
/** With this many days left or fewer, and items still without price, the board warns. */
export const URGENT_DAYS = 3;

export type Deadlines = {
  /** Last day to confirm participation. */
  confirmBy: Day;
  /** Last day to answer with prices. */
  responseDeadline: Day;
};

export type DeadlinePlan = Deadlines & {
  /** Days between the answers deadline and the close: the room left to review the quotes. */
  reviewDays: number;
  /** Why the proposal could not keep the usual margins, or `null`. */
  warning: string | null;
};

/**
 * Dates proposed counting backwards from the close of the tender: confirmation 5 days from today, quotes 15 days
 * before the close and the rest to review. When the close is too near the margins shrink but never invert the order
 * (confirmation, answers, close), and `warning` says so. The person can edit every date afterwards.
 */
export function planDeadlines(closingDate: Day, today: Day): DeadlinePlan {
  if (daysBetween(today, closingDate) < 0) {
    return { confirmBy: closingDate, responseDeadline: closingDate, reviewDays: 0, warning: 'La fecha de cierre ya pasó.' };
  }
  const confirmBy = minDay(addDays(today, CONFIRM_DAYS_FROM_TODAY), closingDate);
  const ideal = addDays(closingDate, -QUOTE_DAYS_BEFORE_CLOSE);
  const responseDeadline = daysBetween(ideal, confirmBy) > 0 ? confirmBy : ideal;
  const reviewDays = daysBetween(responseDeadline, closingDate);
  const warning =
    reviewDays < QUOTE_DAYS_BEFORE_CLOSE ? `El cierre queda cerca: solo hay ${reviewDays} días para revisar las cotizaciones.` : null;
  return { confirmBy, responseDeadline, reviewDays, warning };
}

function minDay(a: Day, b: Day): Day {
  return daysBetween(a, b) < 0 ? b : a;
}

export type DeadlineErrors = Partial<Record<'closingDate' | 'confirmBy' | 'responseDeadline', string>>;

/** Dates that contradict each other. Empty when the three are present and in order. */
export function checkDeadlines(input: { closingDate: Day | ''; confirmBy: Day | ''; responseDeadline: Day | '' }): DeadlineErrors {
  const errors: DeadlineErrors = {};
  if (input.closingDate === '') errors.closingDate = 'Falta la fecha de cierre.';
  if (input.confirmBy === '') errors.confirmBy = 'Falta la fecha de confirmación.';
  if (input.responseDeadline === '') errors.responseDeadline = 'Falta la fecha límite de respuesta.';
  if (!errors.responseDeadline && !errors.closingDate && daysBetween(input.responseDeadline as Day, input.closingDate as Day) < 0) {
    errors.responseDeadline = 'La fecha límite no puede ser posterior al cierre.';
  }
  if (!errors.confirmBy && !errors.responseDeadline && daysBetween(input.confirmBy as Day, input.responseDeadline as Day) < 0) {
    errors.confirmBy = 'La confirmación no puede ser posterior a la fecha límite.';
  }
  return errors;
}
