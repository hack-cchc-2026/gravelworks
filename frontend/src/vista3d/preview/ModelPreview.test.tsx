import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../api/client';
import { ApiProvider } from '../../api/ApiProvider';
import { createMockClient } from '../../api/mock';
import type { Page, Shape } from '../../api/types';
import { createLocalStorageLevelsStore, getLevelsStore, setLevelsStore, suggestLevels } from '../building/store';
import { CONDITIONS, MURO_SHAPE, PILAR_SHAPE, PROJECT_ID, RADIER_SHAPE, makePage } from '../fixtures';
import type { Solid } from '../geometry';
import { ModelPreview } from './ModelPreview';

// jsdom has no WebGL: the scene is replaced by a div that says what it was asked to draw.
vi.mock('../Vista3DScene', () => ({
  Vista3DScene: (props: { solids: Solid[]; showFloor: boolean; still?: boolean; preview?: boolean }) => (
    <div
      data-testid="escena"
      data-solids={props.solids.map((solid) => solid.id).join(',')}
      data-floor={String(props.showFloor)}
      data-still={String(props.still)}
      data-preview={String(props.preview)}
    />
  ),
}));

const FIRST = makePage({ id: 'pg-1', name: 'A-101 Planta primer nivel', page_number: 1 });
const SECOND = makePage({ id: 'pg-2', name: 'A-102 Planta segundo nivel', page_number: 2 });
const PAGES: Page[] = [FIRST, SECOND];
const SHAPES: Shape[] = [MURO_SHAPE, RADIER_SHAPE, PILAR_SHAPE];

function client(shapesOf: (page: Page) => Shape[] = (page) => SHAPES.map((shape) => ({ ...shape, page_id: page.id }))): ApiClient {
  return {
    ...createMockClient(),
    listPages: async () => structuredClone(PAGES),
    listConditions: async () => structuredClone(CONDITIONS),
    getTakeoff: async (pageId) => {
      const page = PAGES.find((item) => item.id === pageId) as Page;
      return { page, shapes: shapesOf(page), measurements: [] };
    },
  };
}

function show(api: ApiClient) {
  const router = createMemoryRouter([{ path: '*', element: <ModelPreview projectId={PROJECT_ID} className="caja" /> }], { initialEntries: ['/resumen'] });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiProvider client={api}>
        <RouterProvider router={router} />
      </ApiProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  setLevelsStore(createLocalStorageLevelsStore(null));
});

afterEach(() => {
  setLevelsStore(null);
});

describe('ModelPreview', () => {
  it('without levels shows the first sheet, still and only turning, with no floor', async () => {
    show(client());
    const scene = await screen.findByTestId('escena');
    expect(scene.dataset.solids?.split(',')).toHaveLength(4);
    expect(scene).toHaveAttribute('data-still', 'true');
    expect(scene).toHaveAttribute('data-preview', 'true');
    expect(scene).toHaveAttribute('data-floor', 'false');
    expect(screen.getByRole('img', { name: 'Modelo 3D de la hoja A-101 Planta primer nivel. Arrastra para girarlo.' })).toHaveClass('caja');
  });

  it('with levels shows the whole building, every level stacked', async () => {
    getLevelsStore().set(PROJECT_ID, { levels: suggestLevels(PAGES) });
    show(client());
    expect(await screen.findByRole('img', { name: 'Modelo 3D del edificio, 2 niveles. Arrastra para girarlo.' })).toBeInTheDocument();
    const ids = screen.getByTestId('escena').dataset.solids?.split(',') ?? [];
    expect(ids).toHaveLength(8);
    expect(new Set(ids.map((id) => id.split(':')[0])).size).toBe(2);
  });

  it('shows nothing while nothing stands, so the card keeps its own text', async () => {
    const { container } = show(client(() => []));
    await vi.waitFor(() => expect(container.querySelector('[aria-busy]')).toBeNull());
    expect(screen.queryByTestId('escena')).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });
});
