import { describe, expect, it, vi } from 'vitest';
import { detectPendientes } from '../detect';
import { buildList } from '../list';
import { PENDING_CONDITIONS, PENDING_PAGES, PENDING_TAKEOFFS, PENDING_TOTALS } from '../testData';
import { answersByQuery } from './answers';
import { aclaracionesKey, createLocalStorageAclaracionesStore, type NewAclaracion } from './store';

const input = (patch: Partial<NewAclaracion> = {}): NewAclaracion => ({
  reference: '14',
  date: '2026-12-10',
  text: 'La losa es de 18 cm.',
  origin: 'otro',
  queryId: null,
  queryLabel: null,
  stillOpen: false,
  links: [{ conditionId: 'c-losa', conditionName: 'Losa', cambio: { kind: 'dimension', column: 'height_in', to: 7.2 }, applied: null }],
  ...patch,
});

describe('aclaraciones store', () => {
  it('saves under gw:aclaraciones:<projectId> and reads it back', () => {
    const storage = window.localStorage;
    storage.clear();
    const store = createLocalStorageAclaracionesStore(storage);
    const saved = store.add('p-1', input());
    expect(storage.getItem('gw:aclaraciones:p-1')).toContain('"reference":"14"');
    expect(storage.getItem(aclaracionesKey('p-2'))).toBeNull();
    // Another store over the same storage (another visit) sees it.
    expect(createLocalStorageAclaracionesStore(storage).get('p-1').items).toEqual([saved]);
    expect(store.get('p-2').items).toEqual([]);
  });

  it('returns the same object until something changes and tells its listeners', () => {
    const store = createLocalStorageAclaracionesStore(window.localStorage);
    window.localStorage.clear();
    const first = store.get('p-1');
    expect(store.get('p-1')).toBe(first);
    const listener = vi.fn();
    const stop = store.subscribe('p-1', listener);
    const saved = store.add('p-1', input());
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get('p-1')).not.toBe(first);
    store.markApplied('p-1', saved.id, 0, { at: '2026-12-18T10:00:00.000Z', from: 6, rows: [{ qkey: 'volume.M3', before: 30, after: 36 }] });
    expect(store.get('p-1').items[0].links[0].applied?.from).toBe(6);
    store.remove('p-1', saved.id);
    expect(store.get('p-1').items).toEqual([]);
    stop();
    store.add('p-1', input());
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('ignores a link that does not exist and keeps working when the browser refuses to save', () => {
    const blocked = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    } as unknown as Storage;
    const store = createLocalStorageAclaracionesStore(blocked);
    const saved = store.add('p-1', input());
    store.markApplied('p-1', saved.id, 5, { at: 'x', from: null, rows: [] });
    expect(store.get('p-1').items).toEqual([saved]);
  });

  it('drops what is broken instead of failing', () => {
    window.localStorage.setItem(aclaracionesKey('p-1'), 'no es json');
    expect(createLocalStorageAclaracionesStore(window.localStorage).get('p-1').items).toEqual([]);
    window.localStorage.setItem(
      aclaracionesKey('p-1'),
      JSON.stringify({
        items: [
          { id: 'a', reference: '1', date: '2026-12-01', text: 't', origin: 'otro', links: [{ conditionId: 'c', cambio: { kind: 'dimension', column: 'nope', to: 1 } }, { conditionId: 'c', cambio: { kind: 'revisar' } }] },
          { id: 'b', reference: 2 },
          'x',
        ],
      }),
    );
    const [only, ...rest] = createLocalStorageAclaracionesStore(window.localStorage).get('p-1').items;
    expect(rest).toEqual([]);
    expect(only.links).toEqual([{ conditionId: 'c', conditionName: '', cambio: { kind: 'revisar' }, applied: null }]);
    window.localStorage.clear();
  });
});

describe('answers in the list of consultas', () => {
  const detected = detectPendientes({
    pages: PENDING_PAGES,
    conditions: PENDING_CONDITIONS,
    totals: PENDING_TOTALS,
    takeoffs: new Map(Object.entries(PENDING_TAKEOFFS)),
  });
  const own = { edits: {}, resolved: [], custom: [{ id: 'propia:x', text: '¿Qué altura tienen los tabiques?' }] };
  const saved = (patch: Partial<NewAclaracion>) => ({ ...input(patch), id: 'acl:1', createdAt: '2026-12-10T00:00:00Z' });

  it('closes an own consulta as answered, with the reference, and lists it as resolved', () => {
    const answers = answersByQuery([saved({ queryId: 'propia:x' })]);
    const { active, resolved } = buildList(detected, own, answers);
    expect(active.some((item) => item.id === 'propia:x')).toBe(false);
    const item = resolved.find((entry) => entry.id === 'propia:x')!;
    expect(item.closedByAnswer).toBe(true);
    expect(item.answeredBy).toEqual([{ id: 'acl:1', reference: '14', stillOpen: false }]);
  });

  it('keeps an own consulta open when the answer says a definition is still missing', () => {
    const answers = answersByQuery([saved({ queryId: 'propia:x', stillOpen: true })]);
    const item = buildList(detected, own, answers).active.find((entry) => entry.id === 'propia:x')!;
    expect(item.closedByAnswer).toBe(false);
    expect(item.resolved).toBe(false);
    expect(item.answeredBy).toHaveLength(1);
  });

  it('keeps a detected pending open, with the reference, while it is still detected', () => {
    const id = detected.find((pending) => pending.id.startsWith('cantidad:c-muro'))!.id;
    const answers = answersByQuery([saved({ queryId: id })]);
    const item = buildList(detected, own, answers).active.find((entry) => entry.id === id)!;
    expect(item.resolved).toBe(false);
    expect(item.closedByAnswer).toBe(false);
    expect(item.answeredBy).toEqual([{ id: 'acl:1', reference: '14', stillOpen: false }]);
  });

  it('is the same list as before when nothing answers', () => {
    const plain = buildList(detected, own);
    expect(plain.active.every((item) => item.answeredBy.length === 0 && !item.closedByAnswer)).toBe(true);
    expect(answersByQuery([saved({ queryId: null })]).size).toBe(0);
  });
});
