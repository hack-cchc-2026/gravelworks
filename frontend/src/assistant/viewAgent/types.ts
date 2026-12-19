import { AGENT_NAME } from './roles';
/**
 * The agent of a view. Each view of the project registers what it knows (its name, the questions it can answer and
 * the functions that answer them from the data the view already has). The panel reads that context: it never fetches
 * data of its own and it never changes data without the person confirming.
 */

/**
 * Something the person can do from an answer. Nothing runs when the answer is built: it runs on a click, and a
 * change of data (`apply`) asks once more before it runs.
 */
export type AgentAction =
  /** Go to a place of the app (a row, a task, a sheet). */
  | { kind: 'link'; label: string; to: string }
  /** Open a dialog the view already has («Agregar tarea», «Crear solicitud»). The dialog itself asks for the data. */
  | { kind: 'open'; label: string; command: string }
  /** Change data. The panel shows `question` with `confirmLabel` and «Cancelar» and only then calls `run`. */
  | { kind: 'apply'; label: string; question: string; confirmLabel: string; done: string; run: () => void };

/** What the agent says: text (a small Markdown: lists and **bold**) and the actions that go with it. */
export type AgentAnswer = { text: string; actions?: readonly AgentAction[] };

export type AgentQuestion = {
  id: string;
  /** The question as it is suggested. Writing exactly this always matches. */
  label: string;
  /**
   * Phrases that also match it: a phrase matches when every stem in it starts a word of the text (accents and
   * capitals ignored). The phrase with the most stems wins, so the more specific question is chosen.
   */
  match: readonly (readonly string[])[];
  answer: () => AgentAnswer;
};

export type ViewAgentContext = {
  /** Stable id of the view: `itemizado`, `cotizaciones`, `editor`... */
  id: string;
  /** What the panel helps with: the title is the specialist of the view, with «Agente» above it, and the line under it «Te ayudo con Cotizaciones». */
  name: string;
  /** Replaces <name> after «Te ayudo con» when it does not read well there («esta hoja»). */
  subject?: string;
  projectId: string;
  /** 3 to 5 questions. They are also the suggestions of the panel. */
  questions: readonly AgentQuestion[];
  /** Dialogs of the view that an `open` action can call, by the name the action gives. */
  commands?: Readonly<Record<string, () => void>>;
};

/** What the panel needs to render the head and the suggestions; it only changes when the view changes. */
export type ViewSummary = {
  id: string;
  name: string;
  /** The specialist in charge of the view: «Cubicador». */
  title: string;
  /** «Te ayudo con Cotizaciones». */
  heading: string;
  projectId: string;
  labels: readonly string[];
};

/** The panel is always «Agente»: the role of the view stays internal (it shapes what the agent does, not its name). */
export const titleOf = (_context: Pick<ViewAgentContext, 'id'>): string => AGENT_NAME;
export const headingOf = (context: Pick<ViewAgentContext, 'name' | 'subject'>): string => `Te ayudo con ${context.subject ?? context.name}`;
