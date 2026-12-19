import { afterEach, describe, expect, it } from 'vitest';
import { keysBelongElsewhere, shortcutOf } from './keys';

const key = (k: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('shortcutOf', () => {
  it('reads undo and redo with Ctrl or Cmd', () => {
    expect(shortcutOf(key('z', { ctrlKey: true }))).toBe('undo');
    expect(shortcutOf(key('z', { metaKey: true }))).toBe('undo');
    expect(shortcutOf(key('Z', { ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(shortcutOf(key('Z', { metaKey: true, shiftKey: true }))).toBe('redo');
    expect(shortcutOf(key('y', { ctrlKey: true }))).toBe('redo');
  });

  it('reads Supr, Retroceso and Esc without modifiers', () => {
    expect(shortcutOf(key('Delete'))).toBe('delete');
    expect(shortcutOf(key('Backspace'))).toBe('backspace');
    expect(shortcutOf(key('Escape'))).toBe('escape');
  });

  it('ignores everything else', () => {
    expect(shortcutOf(key('z'))).toBeNull();
    expect(shortcutOf(key('c', { ctrlKey: true }))).toBeNull();
    expect(shortcutOf(key('Delete', { ctrlKey: true }))).toBeNull();
    expect(shortcutOf(key('z', { ctrlKey: true, altKey: true }))).toBeNull();
  });
});

describe('keysBelongElsewhere', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('gives the keys to fields', () => {
    document.body.innerHTML = '<input id="a" /><textarea id="b"></textarea><select id="c"></select><button id="d"></button>';
    for (const id of ['a', 'b', 'c']) expect(keysBelongElsewhere(document.getElementById(id))).toBe(true);
    expect(keysBelongElsewhere(document.getElementById('d'))).toBe(false);
    expect(keysBelongElsewhere(document.body)).toBe(false);
  });

  it('gives the keys to an open dialog', () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"><button id="x"></button></div>';
    expect(keysBelongElsewhere(document.getElementById('x'))).toBe(true);
    expect(keysBelongElsewhere(document.body)).toBe(true);
  });
});
