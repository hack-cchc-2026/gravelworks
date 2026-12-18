import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { PlanViewer } from './PlanViewer';
import { RETRY_DELAYS_MS } from './useImage';

/** jsdom never loads images: the test decides when each one loads or fails. */
class FakeImage {
  static created: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 7200;
  naturalHeight = 4800;
  src = '';
  constructor() {
    FakeImage.created.push(this);
  }
}

const last = () => FakeImage.created[FakeImage.created.length - 1];

async function renderViewer() {
  const client = createMockClient({ seed: true });
  const page = await client.getPage(MOCK_SEED.pageIds[0]);
  render(
    <ApiProvider client={client}>
      <PlanViewer page={page} />
    </ApiProvider>,
  );
  return { client, page };
}

beforeEach(() => {
  FakeImage.created = [];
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
    expect(screen.getByRole('status')).toHaveTextContent('Cargando el plano…');
    expect(screen.getByRole('toolbar', { name: 'Herramientas del plano' })).toBeInTheDocument();
  });

  it('shows the canvas area and the zoom control at 100 % once the image loads', async () => {
    const { page } = await renderViewer();
    act(() => last().onload?.());
    // Without a layout there is no size, so the Konva stage itself is not mounted here.
    expect(screen.getByRole('img', { name: `Plano ${page.name}` })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Zoom del plano' })).toHaveTextContent('100 %');
    expect(screen.getByRole('button', { name: 'Ajustar' })).toBeEnabled();
    expect(screen.getByRole('toolbar', { name: 'Herramientas del plano' })).toBeInTheDocument();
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
    expect(screen.getByRole('status')).toHaveTextContent('Cargando el plano…');
    act(() => last().onload?.());
    expect(screen.getByRole('group', { name: 'Zoom del plano' })).toBeInTheDocument();
  });
});
