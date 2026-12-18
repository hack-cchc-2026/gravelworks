import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { PlanViewer } from './PlanViewer';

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
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider client={client}>
        <PlanViewer page={page} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { client, page };
}

beforeEach(() => {
  FakeImage.created = [];
  vi.stubGlobal('Image', FakeImage);
});

afterEach(() => {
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
    const user = userEvent.setup();
    await renderViewer();
    for (let attempt = 0; attempt < 3; attempt += 1) act(() => last().onerror?.());
    expect(FakeImage.created).toHaveLength(3);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar la imagen del plano.');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(screen.getByRole('status')).toHaveTextContent('Cargando el plano…');
    act(() => last().onload?.());
    expect(screen.getByRole('group', { name: 'Zoom del plano' })).toBeInTheDocument();
  });
});
