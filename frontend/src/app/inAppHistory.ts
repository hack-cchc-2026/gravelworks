import { createContext, useContext } from 'react';

/**
 * The entries of the browser history that this app has seen since the page loaded, by location key, and which one the
 * person is on. It tells the back button whether the screen that led here is an entry of the app it can go back to,
 * or whether the person came in from outside (a link, a typed URL, a reload, a new tab) and there is nothing to go
 * back to.
 */
export class InAppHistory {
  private keys: string[] = [];
  private index = -1;
  /** The back target of the screen shown at each entry, by location key: entries with the same one are one screen. */
  private backTargets = new Map<string, string>();

  /** Follows a change of location. Calling it again with the same key does nothing. */
  visit(key: string, type: 'POP' | 'PUSH' | 'REPLACE') {
    if (this.keys[this.index] === key) return;
    if (type === 'PUSH' && this.index >= 0) {
      this.keys.splice(this.index + 1, this.keys.length, key);
      this.index += 1;
    } else if (type === 'REPLACE' && this.index >= 0) {
      this.keys[this.index] = key;
    } else {
      const found = this.keys.indexOf(key);
      // An entry it has not seen (the first one, or one from before a reload): nothing behind it is known.
      if (found >= 0) this.index = found;
      else {
        this.keys = [key];
        this.index = 0;
      }
    }
  }

  /** Notes that the entry `key` shows a back button to `backTo`. */
  mark(key: string, backTo: string) {
    this.backTargets.set(key, backTo);
  }

  /**
   * How many entries back is the screen the person came from, skipping the entries of this same screen (the tabs of a
   * project, the sheets of the editor: they share the back target). `null` when that screen is not an entry of the app.
   */
  stepsBack(key: string, backTo: string): number | null {
    if (this.keys[this.index] !== key) return null;
    let previous = this.index - 1;
    while (previous >= 0 && this.backTargets.get(this.keys[previous] ?? '') === backTo) previous -= 1;
    return previous >= 0 ? this.index - previous : null;
  }
}

export const InAppHistoryContext = createContext<InAppHistory | null>(null);

/** The history of the app, or `null` outside of `InAppHistoryProvider`. */
export function useInAppHistory(): InAppHistory | null {
  return useContext(InAppHistoryContext);
}
