import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import type { Page } from '../api/types';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { resetConditionsStore, useConditionsStore } from '../conditions/store';
import { PlanViewer } from './PlanViewer';
import { useToolStore } from './toolStore';
import { RETRY_DELAYS_MS } from './useImage';

/** jsdom never loads images: the test decides when each one loads or fails. */
class FakeImage {
  static created: FakeImage[] = [];
  static natural = { width: 7200, height: 4800 };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = FakeImage.natural.width;
  naturalHeight = FakeImage.natural.height;
  src = '';
  constructor() {
    FakeImage.created.push(this);
  }
}

const last = () => FakeImage.created[FakeImage.created.length - 1];

async function renderViewer(override: Partial<Page> = {}, props: { readOnly?: boolean } = {}) {
  const client = createMockClient({ seed: true });
  const page = { ...(await client.getPage(MOCK_SEED.pageIds[0])), ...override };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider client={client}>
        <PlanViewer page={page} {...props} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { client, page };
}

beforeEach(() => {
  FakeImage.created = [];
  FakeImage.natural = { width: 7200, height: 4800 };
  vi.stubGlobal('Image', FakeImage);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('PlanViewer', () => {
  it('requests the image of the page and shows the toolbar while it loads', async () => {
    const { client, page } = await renderViewer();
    expect(last().src).toBe(client.pageImageUrl(page));
    expect(screen.getByRole('status')).toHaveTextContent('Cargando el plano');
    expect(screen.getByRole('toolbar', { name: 'Herramientas del plano' })).toBeInTheDocument();
  });

  it('shows the canvas area and the zoom control at 100 % once the image loads', async () => {
    const { page } = await renderViewer();
    act(() => last().onload?.());
    // Without a layout there is no size, so the Konva stage itself is not mounted here.
    expect(screen.getByRole('img', { name: `Plano ${page.name}` })).toBeInTheDocument();
    // The zoom is the lower pill of the plan rail, after the tools.
    const toolbar = screen.getByRole('toolbar', { name: 'Herramientas del plano' });
    expect(toolbar).toHaveAttribute('aria-orientation', 'vertical');
    // The rule of the rail: every button in it is one of its 32 × 32 tools.
    for (const button of within(toolbar).getAllByRole('button')) expect(button).toHaveClass('gw-viewer__tool');
    const zoom = within(toolbar).getByRole('group', { name: 'Zoom del plano' });
    expect(zoom).toHaveTextContent('100%');
    expect(within(zoom).getByRole('button', { name: 'Ajustar' })).toBeInTheDocument();
    const names = within(toolbar)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    expect(names[0]).toBe('Seleccionar');
    expect(names).not.toContain('Mover');
    expect(names.indexOf('Deshacer')).toBeLessThan(names.indexOf('Acercar'));
    expect(names.indexOf('Acercar')).toBeLessThan(names.indexOf('Ajustar'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('explains the failure after three attempts and loads again with Reintentar', async () => {
    await renderViewer();
    vi.useFakeTimers();
    for (const delay of [...RETRY_DELAYS_MS, 0]) {
      act(() => last().onerror?.());
      act(() => vi.advanceTimersByTime(delay));
    }
    expect(FakeImage.created).toHaveLength(3);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar la imagen del plano.');

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(FakeImage.created).toHaveLength(4);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando el plano');
    act(() => last().onload?.());
    expect(screen.getByRole('group', { name: 'Zoom del plano' })).toBeInTheDocument();
  });

  it('says so, instead of showing nothing, when neither the page nor the image has a size', async () => {
    FakeImage.natural = { width: 0, height: 0 };
    await renderViewer({ width_px: null, height_px: null });
    act(() => last().onload?.());
    expect(screen.getByRole('alert')).toHaveTextContent('La imagen del plano llegó sin tamaño y no se puede mostrar.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Herramientas del plano' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Zoom del plano' })).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    FakeImage.natural = { width: 7200, height: 4800 };
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    act(() => last().onload?.());
    expect(screen.getByRole('group', { name: 'Zoom del plano' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the sheet with the size of the image when the page has none or has zeros', async () => {
    const { page } = await renderViewer({ width_px: 0, height_px: 0 });
    act(() => last().onload?.());
    expect(screen.getByRole('img', { name: `Plano ${page.name}` })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('read-only (a closed cubicación revision)', () => {
    async function withActiveCondition(readOnly: boolean) {
      resetConditionsStore();
      const client = createMockClient({ seed: true });
      const [condition] = await client.listConditions(MOCK_SEED.projectId);
      useConditionsStore.getState().setActiveCondition(condition.id);
      const view = await renderViewer({}, { readOnly });
      act(() => last().onload?.());
      return { ...view, condition };
    }

    afterEach(() => resetConditionsStore());

    it('offers measuring and undo when it edits', async () => {
      const { condition } = await withActiveCondition(false);
      const toolbar = screen.getByRole('toolbar', { name: 'Herramientas del plano' });
      expect(await within(toolbar).findByRole('button', { name: `Medir «${condition.name}»` })).toBeInTheDocument();
      expect(within(toolbar).getByRole('button', { name: 'Deshacer' })).toBeInTheDocument();
      expect(within(toolbar).getByRole('button', { name: /escala/i })).toBeInTheDocument();
    });

    it('shows the plan with its zoom and layers, but no measuring, undo, redo or scale', async () => {
      useToolStore.getState().setTool('count');
      const { page } = await withActiveCondition(true);
      expect(screen.getByRole('img', { name: `Plano ${page.name}` })).toBeInTheDocument();
      const toolbar = screen.getByRole('toolbar', { name: 'Herramientas del plano' });
      expect(within(toolbar).getByRole('group', { name: 'Zoom del plano' })).toBeInTheDocument();
      // Let the conditions load: the measure button would appear then.
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(within(toolbar).queryByRole('button', { name: /^Medir/ })).not.toBeInTheDocument();
      expect(within(toolbar).queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
      expect(within(toolbar).queryByRole('button', { name: 'Rehacer' })).not.toBeInTheDocument();
      expect(within(toolbar).queryByRole('button', { name: /escala/i })).not.toBeInTheDocument();
      // Nothing stays armed while only looking.
      expect(useToolStore.getState().tool).toBe('select');
    });
  });
});
