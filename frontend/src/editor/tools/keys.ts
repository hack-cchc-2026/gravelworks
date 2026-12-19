export type Shortcut = 'undo' | 'redo' | 'delete' | 'backspace' | 'escape' | 'hole';

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/** Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl+Y redo; Supr and Retroceso delete; H draws a hole. */
export function shortcutOf(event: KeyLike): Shortcut | null {
  const key = event.key.toLowerCase();
  const command = event.ctrlKey || event.metaKey;
  if (command && !event.altKey) {
    if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
    if (key === 'y' && !event.shiftKey) return 'redo';
    return null;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  if (event.key === 'Delete') return 'delete';
  if (event.key === 'Backspace') return 'backspace';
  if (event.key === 'Escape') return 'escape';
  if (key === 'h' && !event.shiftKey) return 'hole';
  return null;
}

/** How each shortcut is written next to its action, as in the toolbar's tooltips. */
export const SHORTCUT_LABEL: Record<Shortcut, string> = {
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
  delete: 'Supr',
  backspace: 'Retroceso',
  escape: 'Esc',
  hole: 'H',
};

/** The menu key, or Shift+F10: opens the menu of the plan from the keyboard. */
export function isMenuKey(event: KeyLike): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
}

/**
 * The keys belong to someone else: a field being typed in, a dialog (open or focused) or a
 * floating panel such as the assistant. Undo in a text field must undo the text, not a shape,
 * and Esc in a confirmation closes the confirmation, not the line being drawn.
 */
export function keysBelongElsewhere(target: EventTarget | null, doc: Document = document): boolean {
  if (target instanceof Element) {
    if (target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return true;
    if (target.closest('dialog, [role="dialog"], [role="alertdialog"], .gw-panel')) return true;
  }
  return doc.querySelector('dialog[open], [aria-modal="true"]') !== null;
}
