import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import { createMockClient } from '../api/mock';
import { simulateMeasurements } from '../api/mockQuantities';
import type { Condition, Page, Shape, TakeoffResponse } from '../api/types';
import { paths } from '../app/paths';
import { COMPACT_BAR_QUERY } from '../app/useMediaQuery';
import { openMenu, optionsOf } from '../test/menus';
import { renderApp } from '../test/utils';
import { CONDITIONS, MURO_SHAPE, PILAR_SHAPE, PROJECT_ID, RADIER_SHAPE, makeCondition, makePage, makeShape } from './fixtures';
import type { PixelRect } from './compare';
import type { Solid } from './geometry';
import type { Stage } from './stages';

// jsdom has no WebGL: the scene is replaced by a div that says what it was asked to draw.
vi.mock('./Vista3DScene', () => ({
  Vista3DScene: (props: {
    solids: Solid[];
    showFloor: boolean;
    floorImage?: string | null;
    recenter: number;
    riseKey?: string;
    stage?: Stage;
    stages?: Record<string, Stage>;
    onStage?: (stage: Stage) => void;
    still?: boolean;
    bird?: boolean;
    diorama?: boolean;
    compare?: boolean;
    onCompareRect?: (rect: PixelRect | null) => void;
    recording?: boolean;
    onRecorded?: (video: Blob) => void;
    onRecordError?: (message: string) => void;
  }) => (
    <div
      data-testid="escena"
      data-bird={String(props.bird)}
      data-diorama={String(props.diorama)}
      data-compare={String(props.compare)}
      data-recording={String(props.recording)}
      data-floor={String(props.showFloor)}
      data-image={props.floorImage ?? ''}
      data-recenter={String(props.recenter)}
      data-rise-key={props.riseKey ?? ''}
      data-stage={props.stage}
      data-still={String(props.still)}
      data-stages={JSON.stringify(props.stages)}
      data-solids={props.solids.map((solid) => solid.id).join(',')}
    >
      <button type="button" onClick={() => props.onCompareRect?.({ left: 20, top: 10, width: 400, height: 250 })}>
        simular la hoja en el lienzo
      </button>
      <button type="button" onClick={() => props.onStage?.('walls')}>
        simular avance a muros
      </button>
      <button type="button" onClick={() => props.onRecorded?.(new Blob(['video'], { type: 'video/webm' }))}>
        simular fin de la grabación
      </button>
      <button type="button" onClick={() => props.onRecordError?.('La grabación salió vacía. Intenta de nuevo.')}>
        simular error de la grabación
      </button>
    </div>
  ),
}));

// The download is a click on a link: it is replaced by a spy.
const downloads = vi.hoisted(() => ({ names: [] as string[] }));
vi.mock('./recording', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./recording')>()),
  downloadBlob: (_blob: Blob, name: string) => {
    downloads.names.push(name);
  },
}));

const SIN_ALTO = makeCondition({
  id: 'c-sin-alto',
  name: 'Tabique sin alto',
  kind: 'linear',
  color: '#862E9C',
  width_in: 4,
  sort_index: 3,
  quantities: [{ type: 'lineLength', uom: 'LM' }],
});
const SIN_ESPESOR = makeCondition({
  id: 'c-sin-espesor',
  name: 'Muro delgado',
  kind: 'linear',
  color: '#E67700',
  height_in: 100,
  sort_index: 4,
  quantities: [{ type: 'lineLength', uom: 'LM' }],
});
const ALL_CONDITIONS: Condition[] = [...CONDITIONS, SIN_ALTO, SIN_ESPESOR];

const PAGE_OK = makePage({ id: 'pg-ok', name: 'A-101', page_number: 1 });
const PAGE_NO_SCALE = makePage({ id: 'pg-sin-escala', name: 'A-102', page_number: 2, scale: null });
const PAGE_EMPTY = makePage({ id: 'pg-vacia', name: 'A-103', page_number: 3 });
const PAGE_PENDING = makePage({ id: 'pg-pendiente', name: 'A-104', page_number: 4 });
const PAGE_PROCESSING: Page = makePage({ id: 'pg-procesando', name: 'A-105', page_number: 5, status: 'pending', width_px: null, height_px: null, dpi: null });
const PAGES = [PAGE_OK, PAGE_NO_SCALE, PAGE_EMPTY, PAGE_PENDING, PAGE_PROCESSING];

const onPage = (page: Page, shape: Shape): Shape => ({ ...shape, page_id: page.id });
const shapesOf: Record<string, Shape[]> = {
  'pg-ok': [onPage(PAGE_OK, MURO_SHAPE), onPage(PAGE_OK, RADIER_SHAPE), onPage(PAGE_OK, PILAR_SHAPE)],
  'pg-sin-escala': [onPage(PAGE_NO_SCALE, MURO_SHAPE)],
  'pg-vacia': [],
  'pg-pendiente': [
    makeShape({ id: 's-sin-alto', condition_id: 'c-sin-alto', type: 'line', points: MURO_SHAPE.points, page_id: 'pg-pendiente' }),
    makeShape({ id: 's-sin-espesor', condition_id: 'c-sin-espesor', type: 'line', points: PILAR_SHAPE.points.concat({ x: 0.9, y: 0.5 }), page_id: 'pg-pendiente' }),
  ],
};

function takeoff(page: Page): TakeoffResponse {
  const shapes = shapesOf[page.id] ?? [];
  const measurements = ALL_CONDITIONS.flatMap((condition) =>
    simulateMeasurements(
      page,
      condition,
      shapes.filter((shape) => shape.condition_id === condition.id),
    ),
  );
  return { page, shapes, measurements };
}

function client(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    ...createMockClient(),
    getProject: async () => ({ id: PROJECT_ID, name: 'Edificio Pudahuel', created_at: '2026-12-18T15:00:00Z' }),
    listPages: async () => structuredClone(PAGES),
    listConditions: async () => structuredClone(ALL_CONDITIONS),
    getTakeoff: async (pageId) => takeoff(PAGES.find((page) => page.id === pageId) as Page),
    ...overrides,
  };
}

async function open(overrides: Partial<ApiClient> = {}) {
  const view = renderApp(paths.vista3d(PROJECT_ID), { client: client(overrides) });
  return { ...view, user: userEvent.setup() };
}

/** What a browser with MediaRecorder looks like to the screen. */
function withMediaRecorder() {
  vi.stubGlobal('MediaRecorder', class {});
  Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', { value: () => ({}), configurable: true });
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (HTMLCanvasElement.prototype as { captureStream?: unknown }).captureStream;
  downloads.names.length = 0;
});

const solidsInScene = async () => (await screen.findByTestId('escena')).dataset.solids?.split(',').filter(Boolean) ?? [];

describe('Vista3DScreen', () => {
  it('lists the partidas lifted on the sheet with the total the backend measured', async () => {
    await open();
    const list = await screen.findByRole('complementary', { name: 'Partidas de la hoja' });

    const muro = within(list).getByRole('checkbox', { name: 'Mostrar Muro perimetral' });
    expect(muro).toBeChecked();
    // 12,7 m + 10,16 m of wall, from the quantities and not from the screen.
    expect(within(list).getByText('22,86')).toBeInTheDocument();
    expect(within(list).getByText('2 tramos.')).toBeInTheDocument();
    expect(within(list).getByRole('checkbox', { name: 'Mostrar Radier' })).toBeInTheDocument();
    expect(within(list).getByText('123,87')).toBeInTheDocument();
    expect(within(list).getByRole('checkbox', { name: 'Mostrar Pilar' })).toBeInTheDocument();
    expect(within(list).queryByRole('checkbox', { name: /Tabique/ })).not.toBeInTheDocument();
  });

  it('draws every solid of the sheet, with the floor, and says it shows what was measured', async () => {
    await open();
    expect(await solidsInScene()).toEqual(['s-muro:0', 's-muro:1', 's-radier', 's-pilar']);
    expect(screen.getByTestId('escena')).toHaveAttribute('data-floor', 'true');
    expect(screen.getByText(/Muestra lo que mediste en el plano/)).toBeInTheDocument();
    // The floor wears the image of the sheet.
    expect(screen.getByTestId('escena').dataset.image).toBe(createMockClient().pageImageUrl(PAGE_OK));
    expect(screen.getByRole('img', { name: 'Vista 3D de la hoja A-101' })).toBeInTheDocument();
  });

  it('hides and shows a partida with its checkbox', async () => {
    const { user } = await open();
    await solidsInScene();
    await user.click(screen.getByRole('checkbox', { name: 'Mostrar Muro perimetral' }));
    expect(await solidsInScene()).toEqual(['s-radier', 's-pilar']);
    await user.click(screen.getByRole('checkbox', { name: 'Mostrar Muro perimetral' }));
    expect(await solidsInScene()).toEqual(['s-muro:0', 's-muro:1', 's-radier', 's-pilar']);
  });

  it('takes the floor out when asked', async () => {
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('checkbox', { name: 'Plano de piso' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-floor', 'false');
  });

  it('asks the scene to frame the model again with "Centrar"', async () => {
    const { user } = await open();
    expect(await screen.findByTestId('escena')).toHaveAttribute('data-recenter', '0');
    await user.click(screen.getByRole('button', { name: 'Centrar' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recenter', '1');
  });

  it('raises the model from the plan when the view opens and again with "Levantar desde el plano"', async () => {
    const { user } = await open();
    const scene = await screen.findByTestId('escena');
    expect(scene).toHaveAttribute('data-rise-key', 'pg-ok:0');
    await user.click((await optionsOf(user)).getByRole('button', { name: 'Levantar desde el plano' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-rise-key', 'pg-ok:1');
    await user.click((await optionsOf(user)).getByRole('button', { name: 'Levantar desde el plano' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-rise-key', 'pg-ok:2');
    // It is a replay, not a re-frame: "Centrar" is untouched.
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recenter', '0');
  });

  it('plays the rise on the aerial view\'s way back to the usual framing: the button leaves the aerial view', async () => {
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: 'Vista de pájaro' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-bird', 'true');
    await user.click((await optionsOf(user)).getByRole('button', { name: 'Levantar desde el plano' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-bird', 'false');
  });

  it('asks for a new rise when the sheet changes', async () => {
    const { user } = await open();
    await solidsInScene();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Hoja' }), 'pg-pendiente');
    await screen.findByRole('complementary', { name: 'Partidas de la hoja' });
    expect(screen.getByTestId('escena')).toHaveAttribute('data-rise-key', 'pg-pendiente:0');
  });

  it('does not offer to raise the model while the orbit is recorded', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' }));
    expect((await optionsOf(user)).getByRole('button', { name: 'Levantar desde el plano' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect((await optionsOf(user)).getByRole('button', { name: 'Levantar desde el plano' })).toBeEnabled();
  });

  it('offers the four construction stages, with the whole model standing at the start', async () => {
    await open();
    const bar = await screen.findByRole('radiogroup', { name: 'Etapas de obra' });
    const options = within(bar).getAllByRole('radio');
    expect(options.map((option) => option.textContent?.replace(/^\d/, ''))).toEqual(['Estructura', 'Muros', 'Techo', 'Terminado']);
    expect(within(bar).getByRole('radio', { name: /Terminado/ })).toBeChecked();
    expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'finish');
    // Where each partida goes, from its name and kind.
    expect(JSON.parse(screen.getByTestId('escena').dataset.stages ?? '{}')).toMatchObject({ 'c-muro': 'walls', 'c-radier': 'structure', 'c-pilar': 'structure' });
  });

  it('shows a stage with a click on it, and its predecessors', async () => {
    const { user } = await open();
    await user.click(await screen.findByRole('radio', { name: /Muros/ }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'walls');
    expect(screen.getByRole('radio', { name: /Muros/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Terminado/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Estructura/ })).toHaveAttribute('data-reached', 'true');
    expect(screen.getByRole('radio', { name: /Techo/ })).toHaveAttribute('data-reached', 'false');
    // The partidas and the totals do not change with the stage: only how the solids are drawn.
    expect(await solidsInScene()).toEqual(['s-muro:0', 's-muro:1', 's-radier', 's-pilar']);
  });

  it('moves between stages with the arrows, Home and End', async () => {
    const { user } = await open();
    const finish = await screen.findByRole('radio', { name: /Terminado/ });
    finish.focus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: /Techo/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Techo/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('radio', { name: /Estructura/ })).toBeChecked();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: /Estructura/ })).toBeChecked();
    await user.keyboard('{End}');
    expect(screen.getByRole('radio', { name: /Terminado/ })).toBeChecked();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: /Terminado/ })).toBeChecked();
    expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'finish');
  });

  it('keeps only the chosen stage in the tab order', async () => {
    await open();
    await screen.findByRole('radiogroup', { name: 'Etapas de obra' });
    expect(screen.getByRole('radio', { name: /Terminado/ })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: /Estructura/ })).toHaveAttribute('tabindex', '-1');
  });

  it('follows the stage the rise is on, and "Levantar desde el plano" goes back to the last one', async () => {
    const { user } = await open();
    await user.click(await screen.findByRole('button', { name: 'simular avance a muros' }));
    expect(screen.getByRole('radio', { name: /Muros/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Estructura/ }));
    await user.click((await optionsOf(user)).getByRole('button', { name: 'Levantar desde el plano' }));
    expect(screen.getByRole('radio', { name: /Terminado/ })).toBeChecked();
    expect(screen.getByTestId('escena')).toHaveAttribute('data-rise-key', 'pg-ok:1');
  });

  it('opens each sheet on the last stage', async () => {
    const { user } = await open();
    await user.click(await screen.findByRole('radio', { name: /Estructura/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Hoja' }), 'pg-pendiente');
    await screen.findByRole('complementary', { name: 'Partidas de la hoja' });
    expect(screen.getByRole('radio', { name: /Terminado/ })).toBeChecked();
  });

  it('says in the list which stage each partida goes to', async () => {
    await open();
    const list = await screen.findByRole('complementary', { name: 'Partidas de la hoja' });
    const rowOf = (name: string) => within(list).getByRole('checkbox', { name: `Mostrar ${name}` }).closest('li') as HTMLElement;
    expect(within(rowOf('Muro perimetral')).getByText(/Etapa: Muros\./)).toBeInTheDocument();
    expect(within(rowOf('Radier')).getByText(/Etapa: Estructura\./)).toBeInTheDocument();
    expect(within(rowOf('Pilar')).getByText(/Etapa: Estructura\./)).toBeInTheDocument();
  });

  it('disables the stages with the reason while the orbit is recorded', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' }));
    const bar = screen.getByRole('radiogroup', { name: 'Etapas de obra' });
    expect(bar).toHaveAttribute('aria-disabled', 'true');
    for (const option of within(bar).getAllByRole('radio')) expect(option).toBeDisabled();
    expect(screen.getByText('No se puede cambiar de etapa mientras se graba el recorrido.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('radiogroup', { name: 'Etapas de obra' })).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByRole('radio', { name: /Muros/ })).toBeEnabled();
  });

  it('keeps the bar in one row over the canvas, with only the main controls', async () => {
    const { user } = await open();
    const centre = await screen.findByRole('button', { name: 'Centrar' });
    const row = centre.parentElement as HTMLElement;
    const bar = row.parentElement as HTMLElement;
    expect(bar).toHaveClass('gw-vista3d__toolbar');
    // One row, in the flow before the canvas: it floats over nothing.
    expect(bar.children).toHaveLength(1);
    expect(bar.nextElementSibling).toHaveClass('gw-vista3d__view');
    expect(within(row).getByRole('group', { name: 'Qué mostrar' })).toBeInTheDocument();
    expect(within(row).getByRole('combobox', { name: 'Hoja' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Vista de pájaro' })).toBeEnabled();
    expect(within(row).getByRole('switch', { name: 'Comparar con el plano' })).toBeEnabled();
    expect(within(row).getByRole('button', { name: /Opciones/ })).toHaveAttribute('aria-expanded', 'false');
    // The rest is not in the row until Opciones opens.
    for (const name of ['Levantar desde el plano', 'Grabar recorrido']) expect(within(row).queryByRole('button', { name })).not.toBeInTheDocument();
    expect(within(row).queryByRole('checkbox', { name: 'Plano de piso' })).not.toBeInTheDocument();
    expect(within(row).queryByRole('switch', { name: 'Modo maqueta' })).not.toBeInTheDocument();
    expect(within(row).queryByRole('link', { name: 'Abrir en el editor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Opciones de la vista' })).not.toBeInTheDocument();

    const panel = await optionsOf(user);
    expect(panel.getByRole('checkbox', { name: 'Plano de piso' })).toBeChecked();
    expect(panel.getByRole('switch', { name: 'Modo maqueta' })).not.toBeChecked();
    expect(panel.getByRole('button', { name: 'Levantar desde el plano' })).toBeEnabled();
    expect(panel.getByRole('link', { name: 'Abrir en el editor' })).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-ok'));
    expect(panel.getByRole('button', { name: 'Grabar recorrido' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: /Opciones/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('gives the neighbor buttons of the row different emphasis: text, outlined, contained', async () => {
    await open();
    const centre = await screen.findByRole('button', { name: 'Centrar' });
    const bird = screen.getByRole('button', { name: 'Vista de pájaro' });
    const compare = screen.getByRole('switch', { name: 'Comparar con el plano' });
    expect(centre).toHaveClass('gw-btn--text');
    expect(bird).toHaveClass('gw-btn');
    expect(bird).not.toHaveClass('gw-btn--text', 'gw-btn--primary');
    expect(compare).toHaveClass('gw-btn--primary');
  });

  it('opens and closes Opciones with the keyboard: Escape and Tab out close it and the focus goes back to the button', async () => {
    const { user } = await open();
    const button = await screen.findByRole('button', { name: /Opciones/ });
    button.focus();
    await user.keyboard('{Enter}');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    // The panel comes right after the button: Tab reaches its first control.
    await user.tab();
    expect(screen.getByRole('checkbox', { name: 'Plano de piso' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Opciones de la vista' })).not.toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    await user.click(document.body);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes Opciones after an action that happens once, and keeps it open for the checkboxes', async () => {
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('checkbox', { name: 'Plano de piso' }));
    expect(screen.getByRole('group', { name: 'Opciones de la vista' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('group', { name: 'Opciones de la vista' })).getByRole('button', { name: 'Levantar desde el plano' }));
    expect(screen.queryByRole('group', { name: 'Opciones de la vista' })).not.toBeInTheDocument();
    expect(screen.getByTestId('escena')).toHaveAttribute('data-rise-key', 'pg-ok:1');
  });

  it('keeps the counter and the cancel in the row while recording, and takes "Grabar recorrido" out of Opciones', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click((await optionsOf(user)).getByRole('button', { name: 'Grabar recorrido' }));
    const row = screen.getByRole('button', { name: 'Centrar' }).parentElement as HTMLElement;
    expect(within(row).getByRole('status')).toHaveTextContent('Grabando, 15 s');
    expect(within(row).getByRole('status')).toHaveTextContent('0 / 15 s');
    expect(within(row).getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Vista de pájaro' })).toBeDisabled();
    expect(within(row).getByRole('switch', { name: 'Comparar con el plano' })).toBeDisabled();
    expect((await optionsOf(user)).queryByRole('button', { name: 'Grabar recorrido' })).not.toBeInTheDocument();
    expect((await optionsOf(user)).getByRole('switch', { name: 'Modo maqueta' })).toBeDisabled();
    await user.click(within(row).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'false');
    expect(downloads.names).toEqual([]);
  });

  it('disables "Grabar recorrido" and explains why when the browser has no MediaRecorder', async () => {
    // jsdom has none.
    const { user } = await open();
    const record = await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' });
    expect(record).toBeDisabled();
    expect(record).toHaveAttribute('title', expect.stringMatching(/no puede grabar video/));
    expect(screen.queryByText(/Grabando/)).not.toBeInTheDocument();
  });

  it('records the orbit: shows the counter, can be cancelled and downloads nothing', async () => {
    withMediaRecorder();
    const { user } = await open();
    const record = await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' });
    expect(record).toBeEnabled();
    await user.click(record);

    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Grabando, 15 s');
    expect((await optionsOf(user)).queryByRole('button', { name: 'Grabar recorrido' })).not.toBeInTheDocument();
    // The views cannot change while the camera turns.
    expect(screen.getByRole('button', { name: 'Vista de pájaro' })).toBeDisabled();
    expect((await optionsOf(user)).getByRole('switch', { name: 'Modo maqueta' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'false');
    expect((await optionsOf(user)).getByRole('button', { name: 'Grabar recorrido' })).toBeEnabled();
    expect(downloads.names).toEqual([]);
  });

  it('downloads recorrido-<proyecto>.webm when the scene hands over the video', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' }));
    await user.click(screen.getByRole('button', { name: 'simular fin de la grabación' }));
    expect(downloads.names).toEqual(['recorrido-edificio-pudahuel.webm']);
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'false');
    expect((await optionsOf(user)).getByRole('button', { name: 'Grabar recorrido' })).toBeEnabled();
  });

  it('says so when the recording fails, and downloads nothing', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' }));
    await user.click(screen.getByRole('button', { name: 'simular error de la grabación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La grabación salió vacía');
    expect(downloads.names).toEqual([]);
    expect((await optionsOf(user)).getByRole('button', { name: 'Grabar recorrido' })).toBeEnabled();
  });

  it('stops recording when the sheet changes', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Hoja' }), 'pg-pendiente');
    expect(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' })).toBeEnabled();
    expect(downloads.names).toEqual([]);
  });

  it('puts the camera in the aerial view and back with "Vista de pájaro" and "Centrar"', async () => {
    const { user } = await open();
    const bird = await screen.findByRole('button', { name: 'Vista de pájaro' });
    expect(bird).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('escena')).toHaveAttribute('data-bird', 'false');
    await user.click(bird);
    expect(bird).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('escena')).toHaveAttribute('data-bird', 'true');
    await user.click(screen.getByRole('button', { name: 'Centrar' }));
    expect(bird).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('escena')).toHaveAttribute('data-bird', 'false');
  });

  it('turns the maqueta on and off, and it replaces the floor of the sheet', async () => {
    const { user } = await open();
    const maqueta = await (await optionsOf(user)).findByRole('switch', { name: 'Modo maqueta' });
    await user.click(maqueta);
    expect(maqueta).toBeChecked();
    expect(screen.getByTestId('escena')).toHaveAttribute('data-diorama', 'true');
    expect((await optionsOf(user)).getByRole('checkbox', { name: 'Plano de piso' })).toBeDisabled();
    // The partidas and their totals are the same: the maqueta only changes how the model is drawn.
    expect(await solidsInScene()).toEqual(['s-muro:0', 's-muro:1', 's-radier', 's-pilar']);
    expect(screen.getByText('22,86')).toBeInTheDocument();
    await user.click(maqueta);
    expect(screen.getByTestId('escena')).toHaveAttribute('data-diorama', 'false');
    expect((await optionsOf(user)).getByRole('checkbox', { name: 'Plano de piso' })).toBeEnabled();
  });

  it('keeps the controls over the canvas under the one shared project head', async () => {
    const { user } = await open();
    expect(await (await optionsOf(user)).findByRole('checkbox', { name: 'Plano de piso' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryAllByRole('link', { name: '3D' })).toHaveLength(0); // the 3D tab is hidden (6ca1491); its route stays
  });

  it('offers the ready sheets only', async () => {
    await open();
    const select = await screen.findByRole('combobox', { name: 'Hoja' });
    expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['A-101', 'A-102', 'A-103', 'A-104']);
  });

  it('warns that a sheet without scale cannot be lifted and links to it', async () => {
    const { user } = await open();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Hoja' }), 'pg-sin-escala');
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.getByText(/La hoja no tiene escala\./)).toBeInTheDocument();
    expect(screen.getByText(/Muro perimetral/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir la hoja y fijar la escala' })).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-sin-escala'));
    expect(screen.queryByTestId('escena')).not.toBeInTheDocument();
  });

  it('says so when the sheet has nothing measured yet', async () => {
    const { user } = await open();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Hoja' }), 'pg-vacia');
    expect(await screen.findByText(/Todavía no mediste nada en A-103/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir la hoja' })).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-vacia'));
  });

  it('draws what lacks a dimension flat or flagged and lists the missing one under "No se pudo levantar"', async () => {
    const { user } = await open();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Hoja' }), 'pg-pendiente');

    const list = await screen.findByRole('complementary', { name: 'Partidas de la hoja' });
    expect(within(list).getByText('No se pudo levantar')).toBeInTheDocument();
    const pending = within(list).getByText('No se pudo levantar').parentElement as HTMLElement;
    expect(within(pending).getByText('Tabique sin alto')).toBeInTheDocument();
    expect(within(pending).getByText('Falta el alto de la partida: se dibuja plana.')).toBeInTheDocument();
    expect(within(pending).getByRole('link', { name: 'Abrir la hoja' })).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-pendiente'));
    // The wall without thickness is lifted with an assumed one, and says so.
    expect(within(list).getByText('1 tramo. Espesor supuesto de 15 cm.')).toBeInTheDocument();
    expect(await solidsInScene()).toEqual(['s-sin-alto:0', 's-sin-alto:1', 's-sin-espesor:0']);
  });

  it('shows the error of the API and retries', async () => {
    let calls = 0;
    const { user } = await open({
      listConditions: async () => {
        calls += 1;
        if (calls === 1) throw new Error('boom');
        return structuredClone(ALL_CONDITIONS);
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('complementary', { name: 'Partidas de la hoja' })).toBeInTheDocument();
  });

  it('invites to upload when the project has no ready sheet', async () => {
    await open({ listPages: async () => [PAGE_PROCESSING] });
    expect(await screen.findByText('Todavía no hay hojas para ver en 3D.')).toBeInTheDocument();
  });
  describe('Comparar con el plano', () => {
    const SWITCH = { name: 'Comparar con el plano' };

    it('offers the switch off, and turns the scene to the top view when it is on', async () => {
      const { user } = await open();
      const toggle = await screen.findByRole('switch', SWITCH);
      expect(toggle).toBeEnabled();
      expect(toggle).not.toBeChecked();
      expect(screen.getByTestId('escena')).toHaveAttribute('data-compare', 'false');
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();

      await user.click(toggle);
      expect(toggle).toBeChecked();
      expect(screen.getByTestId('escena')).toHaveAttribute('data-compare', 'true');
      expect(screen.getByRole('slider', { name: 'Divisor entre el plano y el modelo 3D' })).toBeInTheDocument();
      expect(screen.getByText('Plano')).toBeInTheDocument();
      expect(screen.getByText('Modelo 3D')).toBeInTheDocument();

      await user.click(toggle);
      expect(screen.getByTestId('escena')).toHaveAttribute('data-compare', 'false');
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    });

    it('lays the image of the sheet on the rectangle the scene reports, and not before', async () => {
      const { user } = await open();
      await user.click(await screen.findByRole('switch', SWITCH));
      const layer = document.querySelector('.gw-vista3d__plan') as HTMLElement;
      // The scene has not said where the sheet is: nothing is drawn yet.
      expect(layer.querySelector('img')).toBeNull();

      await user.click(screen.getByRole('button', { name: 'simular la hoja en el lienzo' }));
      const image = layer.querySelector('img') as HTMLImageElement;
      expect(image).toHaveAttribute('src', createMockClient().pageImageUrl(PAGE_OK));
      expect(image.style.left).toBe('20px');
      expect(image.style.top).toBe('10px');
      expect(image.style.width).toBe('400px');
      expect(image.style.height).toBe('250px');
    });

    it('has a divider that starts at 50 % and clips the plan to its left', async () => {
      const { user } = await open();
      await user.click(await screen.findByRole('switch', SWITCH));
      const slider = screen.getByRole('slider');
      expect(slider).toHaveAttribute('aria-valuemin', '0');
      expect(slider).toHaveAttribute('aria-valuemax', '100');
      expect(slider).toHaveAttribute('aria-valuenow', '50');
      expect(slider).toHaveAttribute('aria-valuetext', 'Plano 50 %, modelo 3D 50 %');
      expect(slider).toHaveAttribute('tabindex', '0');
      expect((document.querySelector('.gw-vista3d__plan') as HTMLElement).style.clipPath).toMatch(/^inset\(0(px)? 50% 0(px)? 0(px)?\)$/);
    });

    it('moves the divider with the arrows, shift, Home and End', async () => {
      const { user } = await open();
      await user.click(await screen.findByRole('switch', SWITCH));
      const slider = screen.getByRole('slider');
      slider.focus();
      await user.keyboard('{ArrowRight}');
      expect(slider).toHaveAttribute('aria-valuenow', '52');
      expect((document.querySelector('.gw-vista3d__plan') as HTMLElement).style.clipPath).toMatch(/^inset\(0(px)? 48% 0(px)? 0(px)?\)$/);
      await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
      expect(slider).toHaveAttribute('aria-valuenow', '46');
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
      expect(slider).toHaveAttribute('aria-valuenow', '56');
      await user.keyboard('{End}');
      expect(slider).toHaveAttribute('aria-valuenow', '100');
      await user.keyboard('{ArrowRight}');
      expect(slider).toHaveAttribute('aria-valuenow', '100');
      await user.keyboard('{Home}');
      expect(slider).toHaveAttribute('aria-valuenow', '0');
      expect(slider).toHaveAttribute('aria-valuetext', 'Plano 0 %, modelo 3D 100 %');
    });

    it('drags the divider with the pointer over the width of the canvas', async () => {
      await open();
      const toggle = await screen.findByRole('switch', SWITCH);
      fireEvent.click(toggle);
      const slider = screen.getByRole('slider');
      // jsdom measures nothing: the canvas is 400 px wide, starting at 100.
      const layer = document.querySelector('.gw-vista3d__compare') as HTMLElement;
      layer.getBoundingClientRect = () => ({ left: 100, top: 0, width: 400, height: 300, right: 500, bottom: 300, x: 100, y: 0, toJSON: () => ({}) });
      fireEvent.pointerDown(slider, { clientX: 300, pointerId: 1 });
      expect(slider).toHaveAttribute('aria-valuenow', '50');
      fireEvent.pointerMove(slider, { clientX: 200, pointerId: 1 });
      expect(slider).toHaveAttribute('aria-valuenow', '25');
      fireEvent.pointerMove(slider, { clientX: 900, pointerId: 1 });
      expect(slider).toHaveAttribute('aria-valuenow', '100');
      fireEvent.pointerUp(slider, { pointerId: 1 });
      // Letting go ends the drag.
      fireEvent.pointerMove(slider, { clientX: 150, pointerId: 1 });
      expect(slider).toHaveAttribute('aria-valuenow', '100');
    });

    it('starts at 50 % again each time it is turned on', async () => {
      const { user } = await open();
      const toggle = await screen.findByRole('switch', SWITCH);
      await user.click(toggle);
      screen.getByRole('slider').focus();
      await user.keyboard('{End}');
      await user.click(toggle);
      await user.click(toggle);
      expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '50');
    });

    it('blocks the recording and the aerial view while comparing, and says why', async () => {
      withMediaRecorder();
      const { user } = await open();
      await screen.findByRole('switch', SWITCH);
      // The panel closes when the person clicks elsewhere: each control is looked up again.
      const record = async () => (await optionsOf(user)).getByRole('button', { name: 'Grabar recorrido' });
      const bird = screen.getByRole('button', { name: 'Vista de pájaro' });
      expect(await record()).toBeEnabled();
      expect(bird).toBeEnabled();

      await user.click(screen.getByRole('switch', SWITCH));
      expect(await record()).toBeDisabled();
      expect(await record()).toHaveAttribute('title', expect.stringMatching(/mientras comparas con el plano/));
      expect(bird).toBeDisabled();
      expect(bird).toHaveAttribute('title', expect.stringMatching(/mientras comparas con el plano/));
      expect(screen.getByText(/Para grabar, levantar o usar la vista de pájaro, apaga la comparación/)).toBeInTheDocument();

      await user.click(screen.getByRole('switch', SWITCH));
      expect(await record()).toBeEnabled();
      expect(bird).toBeEnabled();
    });

    it('holds the rise and the stages while comparing, on the whole model', async () => {
      const { user } = await open();
      await screen.findByRole('switch', SWITCH);
      const raise = async () => (await optionsOf(user)).getByRole('button', { name: 'Levantar desde el plano' });
      await user.click(screen.getByRole('radio', { name: /Muros/ }));
      expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'walls');
      expect(screen.getByTestId('escena')).toHaveAttribute('data-still', 'false');

      await user.click(screen.getByRole('switch', SWITCH));
      expect(screen.getByTestId('escena')).toHaveAttribute('data-still', 'true');
      expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'finish');
      expect(await raise()).toBeDisabled();
      for (const option of screen.getAllByRole('radio')) expect(option).toBeDisabled();
      expect(screen.getByText('No se puede cambiar de etapa mientras se compara con el plano.')).toBeInTheDocument();

      await user.click(screen.getByRole('switch', SWITCH));
      expect(screen.getByTestId('escena')).toHaveAttribute('data-still', 'false');
      expect(await raise()).toBeEnabled();
    });

    it('cannot be turned on while recording', async () => {
      withMediaRecorder();
      const { user } = await open();
      await user.click(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' }));
      const toggle = screen.getByRole('switch', SWITCH);
      expect(toggle).toBeDisabled();
      expect(toggle).toHaveAttribute('title', expect.stringMatching(/mientras se graba/));
    });

    it('keeps the aerial view the person had when it is turned off', async () => {
      const { user } = await open();
      await user.click(await screen.findByRole('button', { name: 'Vista de pájaro' }));
      await user.click(screen.getByRole('switch', SWITCH));
      expect(screen.getByRole('button', { name: 'Vista de pájaro' })).toHaveAttribute('aria-pressed', 'true');
      await user.click(screen.getByRole('switch', SWITCH));
      expect(screen.getByRole('button', { name: 'Vista de pájaro' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('escena')).toHaveAttribute('data-bird', 'true');
    });

    it('goes back to the top view with "Centrar" and is turned off when the sheet changes', async () => {
      const { user } = await open();
      await user.click(await screen.findByRole('switch', SWITCH));
      await user.click(screen.getByRole('button', { name: 'Centrar' }));
      expect(screen.getByTestId('escena')).toHaveAttribute('data-compare', 'true');
      expect(screen.getByTestId('escena')).toHaveAttribute('data-recenter', '1');
      await user.selectOptions(screen.getByRole('combobox', { name: 'Hoja' }), 'pg-pendiente');
      expect(await screen.findByRole('switch', SWITCH)).not.toBeChecked();
      expect(screen.getByTestId('escena')).toHaveAttribute('data-compare', 'false');
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    });

    it('is disabled with its reason when the sheet has no image', async () => {
      await open({ pageImageUrl: () => '' });
      const toggle = await screen.findByRole('switch', SWITCH);
      expect(toggle).toBeDisabled();
      expect(toggle).toHaveAttribute('title', 'La hoja no tiene imagen para comparar.');
      expect(screen.getByText(/No se puede comparar con el plano: La hoja no tiene imagen/)).toBeInTheDocument();
    });

    it('turns itself off and says so when the image cannot be loaded', async () => {
      const { user } = await open();
      await user.click(await screen.findByRole('switch', SWITCH));
      await user.click(screen.getByRole('button', { name: 'simular la hoja en el lienzo' }));
      fireEvent.error(document.querySelector('.gw-vista3d__plan img') as HTMLImageElement);
      expect(await screen.findByText(/No se pudo cargar la imagen de la hoja/)).toBeInTheDocument();
      expect(screen.getByRole('switch', SWITCH)).toBeDisabled();
      expect(screen.queryByRole('slider')).not.toBeInTheDocument();
      expect(screen.getByTestId('escena')).toHaveAttribute('data-compare', 'false');
    });
  });

});

describe('bridge with the editor', () => {
  async function openOn(pageId: string) {
    const view = renderApp(paths.vista3d(PROJECT_ID, pageId), { client: client() });
    return { ...view, user: userEvent.setup() };
  }

  it('opens on the sheet the editor asked for', async () => {
    await openOn('pg-pendiente');
    expect(await screen.findByRole('combobox', { name: 'Hoja' })).toHaveValue('pg-pendiente');
    expect(await solidsInScene()).toEqual(['s-sin-alto:0', 's-sin-alto:1', 's-sin-espesor:0']);
  });

  it('falls back to the first sheet when the one asked for is not ready', async () => {
    await openOn('pg-procesando');
    expect(await screen.findByRole('combobox', { name: 'Hoja' })).toHaveValue('pg-ok');
  });

  it('leads back to the editor of the sheet shown, and keeps the sheet in the address', async () => {
    const { user, router } = await openOn('pg-ok');
    const editor = await (await optionsOf(user)).findByRole('link', { name: 'Abrir en el editor' });
    expect(editor).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-ok'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Hoja' }), 'pg-pendiente');
    expect(await (await optionsOf(user)).findByRole('link', { name: 'Abrir en el editor' })).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-pendiente'));
    expect(router.state.location.search).toBe('?hoja=pg-pendiente');
  });
});
describe('visual integration', () => {
  it('while comparing, the tour is not recorded, and the printable model still downloads', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click(await screen.findByRole('switch', { name: 'Comparar con el plano' }));
    expect((await optionsOf(user)).getByRole('button', { name: 'Grabar recorrido' })).toBeDisabled();
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'false');
    expect(screen.getByRole('button', { name: 'Maqueta imprimible (STL)' })).toHaveAttribute('aria-disabled', 'false');
  });

  it('the printable model still downloads while the tour is recorded', async () => {
    withMediaRecorder();
    const { user } = await open();
    await user.click(await (await optionsOf(user)).findByRole('button', { name: 'Grabar recorrido' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'true');
    expect(screen.getByRole('switch', { name: 'Comparar con el plano' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Maqueta imprimible (STL)' })).toHaveAttribute('aria-disabled', 'false');
  });
});

/** A phone-wide viewport (below 720 px) for useCompactBar; jsdom has no matchMedia. */
function stubViewport(compact: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: compact && query === COMPACT_BAR_QUERY,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

describe('on a phone', () => {
  const head = () => screen.getByTestId('project-actions');
  const menuItems = (menu: HTMLElement) => within(menu).getAllByRole('menuitem').map((item) => item.textContent);

  it('keeps one row of icon buttons over the canvas and moves every other control into the ⋮ of the head', async () => {
    stubViewport(true);
    const { user } = await open();
    const centre = await screen.findByRole('button', { name: 'Centrar' });
    const row = centre.parentElement as HTMLElement;
    // «Hoja / Edificio» stays in sight, before the icons.
    expect(within(row).getByRole('group', { name: 'Qué mostrar' })).toBeInTheDocument();
    const buttons = within(row)
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('aria-label'));
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Centrar', 'Vista de pájaro', 'Comparar con el plano']);
    for (const button of buttons) {
      expect(button.textContent).toBe('');
      expect(button).toHaveAttribute('title');
    }
    expect(within(row).getByRole('button', { name: 'Comparar con el plano' })).toHaveAttribute('aria-pressed', 'false');
    expect(row.parentElement?.children).toHaveLength(1);
    expect(screen.queryByRole('combobox', { name: 'Hoja' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Plano de piso' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Modo maqueta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir en el editor' })).not.toBeInTheDocument();

    // The head keeps only the one ⋮, with the bar's controls before the printable model, and the sheets last.
    expect(within(head()).getAllByRole('button')).toHaveLength(1);
    const menu = await openMenu(user, 'Más acciones', head());
    expect(menuItems(menu)).toEqual([
      'Abrir en el editor',
      'Ocultar el plano de piso',
      'Activar el modo maqueta',
      'Levantar desde el plano',
      'Grabar recorrido',
      'Maqueta imprimible (STL)',
      'Maqueta imprimible (3MF)',
      'Hoja A-101',
      'Hoja A-102',
      'Hoja A-103',
      'Hoja A-104',
    ]);
    expect(within(menu).getByRole('menuitem', { name: 'Hoja A-101' })).toHaveAttribute('aria-disabled', 'true');
    // jsdom cannot record the canvas: the reason goes in the title.
    expect(within(menu).getByRole('menuitem', { name: 'Grabar recorrido' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(menu).getByRole('menuitem', { name: 'Abrir en el editor' })).toHaveAttribute('href', paths.page(PROJECT_ID, 'pg-ok'));
  });

  it('turns the floor, the maqueta and the comparison from the ⋮ and the icons', async () => {
    stubViewport(true);
    const { user } = await open();
    await screen.findByRole('button', { name: 'Centrar' });

    await user.click(within(await openMenu(user, 'Más acciones', head())).getByRole('menuitem', { name: 'Ocultar el plano de piso' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-floor', 'false');

    await user.click(within(await openMenu(user, 'Más acciones', head())).getByRole('menuitem', { name: 'Activar el modo maqueta' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-diorama', 'true');
    const menu = await openMenu(user, 'Más acciones', head());
    expect(within(menu).getByRole('menuitem', { name: 'Mostrar el plano de piso' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(menu).getByRole('menuitem', { name: 'Apagar el modo maqueta' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Comparar con el plano' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-compare', 'true');
    expect(screen.getByRole('button', { name: 'Comparar con el plano' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Vista de pájaro' })).toBeDisabled();
  });

  it('compares on the whole model with the rise held, as the wide bar does', async () => {
    stubViewport(true);
    const { user } = await open();
    await screen.findByRole('button', { name: 'Comparar con el plano' });
    await user.click(screen.getByRole('radio', { name: /Muros/ }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'walls');

    await user.click(screen.getByRole('button', { name: 'Comparar con el plano' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'finish');
    expect(screen.getByTestId('escena')).toHaveAttribute('data-still', 'true');

    await user.click(screen.getByRole('button', { name: 'Comparar con el plano' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-still', 'false');
  });

  it('raises from the plan from the ⋮, and not while comparing', async () => {
    stubViewport(true);
    const { user } = await open();
    await screen.findByRole('button', { name: 'Centrar' });
    await user.click(screen.getByRole('radio', { name: /Muros/ }));
    await user.click(within(await openMenu(user, 'Más acciones', head())).getByRole('menuitem', { name: 'Levantar desde el plano' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-stage', 'finish');
    expect(screen.getByTestId('escena')).toHaveAttribute('data-rise-key', 'pg-ok:1');

    await user.click(screen.getByRole('button', { name: 'Comparar con el plano' }));
    const raise = within(await openMenu(user, 'Más acciones', head())).getByRole('menuitem', { name: 'Levantar desde el plano' });
    expect(raise).toHaveAttribute('aria-disabled', 'true');
    expect(raise).toHaveAttribute('title', 'No se puede levantar mientras comparas con el plano. Apaga la comparación.');
  });

  it('changes the sheet from the ⋮', async () => {
    stubViewport(true);
    const { user, router } = await open();
    await screen.findByRole('button', { name: 'Centrar' });
    await user.click(within(await openMenu(user, 'Más acciones', head())).getByRole('menuitem', { name: 'Hoja A-104' }));
    expect(router.state.location.search).toBe('?hoja=pg-pendiente');
  });

  it('records from the ⋮ and keeps the counter and the cancel in the one row', async () => {
    stubViewport(true);
    withMediaRecorder();
    const { user } = await open();
    const row = (await screen.findByRole('button', { name: 'Centrar' })).parentElement as HTMLElement;
    await user.click(within(await openMenu(user, 'Más acciones', head())).getByRole('menuitem', { name: 'Grabar recorrido' }));

    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'true');
    expect(within(row).getByRole('status')).toHaveTextContent('Grabando, 15 s');
    expect(within(row).getByRole('button', { name: 'Vista de pájaro' })).toBeDisabled();
    expect(menuItems(await openMenu(user, 'Más acciones', head()))).not.toContain('Grabar recorrido');
    await user.keyboard('{Escape}');

    await user.click(within(row).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-recording', 'false');
    expect(downloads.names).toEqual([]);
  });

  it('keeps the wide bar from 720 px up', async () => {
    stubViewport(false);
    const { user } = await open();
    expect(await (await optionsOf(user)).findByRole('checkbox', { name: 'Plano de piso' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Hoja' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Comparar con el plano' })).toBeInTheDocument();
    expect(within(head()).getByRole('button', { name: 'Maqueta imprimible (STL)' })).toBeInTheDocument();
  });
});
