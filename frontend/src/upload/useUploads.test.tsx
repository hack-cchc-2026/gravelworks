import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import { createMockClient } from '../api/mock';
import { queryKeys } from '../api/queries';
import { useUploads } from './useUploads';

const entry = () => ({
  file: new File([new Uint8Array(100)], 'planos.pdf', { type: 'application/pdf' }),
  mime: 'application/pdf',
});

async function setup() {
  const client = createMockClient({ pdfPages: 2 });
  const project = await client.createProject('Obra');
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>{children}</ApiProvider>
    </QueryClientProvider>
  );
  // Strict mode mounts, unmounts and mounts again, as the app does in development.
  const hook = renderHook(() => useUploads(project.id), { wrapper, reactStrictMode: true });
  return { client, project, queryClient, ...hook };
}

const advance = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useUploads', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uploads under strict mode and refreshes the sheets of the project as they get ready', async () => {
    const { project, queryClient, result } = await setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    expect(result.current).toMatchObject({ items: [], active: false });

    act(() => result.current.add([entry()]));
    await advance();
    expect(result.current.active).toBe(true);
    expect(result.current.items).toMatchObject([{ name: 'planos.pdf', phase: 'processing' }]);
    expect(invalidate).toHaveBeenLastCalledWith({ queryKey: queryKeys.pages(project.id) });
    expect(invalidate).toHaveBeenCalledTimes(1);

    await advance(1000);
    expect(result.current.items).toMatchObject([{ phase: 'processing', pagesReady: 1, pageCount: 2 }]);
    expect(invalidate).toHaveBeenCalledTimes(2);

    await advance(1000);
    expect(result.current).toMatchObject({ active: false, items: [{ phase: 'done', pagesReady: 2 }] });
    expect(invalidate).toHaveBeenCalledTimes(3);

    act(() => result.current.dismiss());
    expect(result.current.items).toEqual([]);
  });

  it('stops polling when the screen is left', async () => {
    const { client, result, unmount } = await setup();
    const getUpload = vi.spyOn(client, 'getUpload');

    act(() => result.current.add([entry()]));
    await advance(1000);
    expect(getUpload).toHaveBeenCalledTimes(1);

    unmount();
    await advance(5000);
    expect(getUpload).toHaveBeenCalledTimes(1);
  });
});
