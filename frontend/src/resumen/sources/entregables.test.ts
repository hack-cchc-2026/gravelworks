import { afterEach, describe, expect, it } from 'vitest';
import { createLocalStorageEntregablesStore, setEntregablesStore } from '../../entregables/store';
import { entregable } from '../../entregables/testData';
import { entregablesSource, entregablesVencidos, summarizeEntregables } from './entregables';

afterEach(() => {
  localStorage.clear();
  setEntregablesStore(null);
});

describe('entregablesSource', () => {
  it('is null while the project has no deliverables: the alert does not show', () => {
    setEntregablesStore(createLocalStorageEntregablesStore(localStorage));
    expect(entregablesSource.read('p-1')).toBeNull();
    expect(summarizeEntregables({ items: [] })).toBeNull();
  });

  it('reads what the tab saved and counts the late ones with the rule of the tab', () => {
    const store = createLocalStorageEntregablesStore(localStorage);
    setEntregablesStore(store);
    store.set('p-1', {
      items: [
        entregable('a', { vencimiento: '2026-12-10' }),
        entregable('b', { vencimiento: '2026-12-10', estado: 'listo' }),
        entregable('c', { vencimiento: '2026-12-10', estado: 'entregado' }),
        entregable('d', { vencimiento: '2026-12-19' }),
        entregable('e', { vencimiento: null }),
      ],
    });
    const data = entregablesSource.read('p-1');
    expect(data?.items).toHaveLength(5);
    expect(entregablesVencidos(data!, '2026-12-19')).toBe(1);
  });
});
