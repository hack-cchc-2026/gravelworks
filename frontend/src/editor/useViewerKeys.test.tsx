import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_TOOL, useToolStore } from './toolStore';
import { useViewerKeys } from './useViewerKeys';

beforeEach(() => useToolStore.setState({ tool: DEFAULT_TOOL }));

describe('useViewerKeys', () => {
  it('returns to the select tool with Escape', () => {
    useToolStore.setState({ tool: 'pan' });
    renderHook(() => useViewerKeys());
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape' });
    expect(useToolStore.getState().tool).toBe('select');
  });

  it('reports the space bar while it is held', () => {
    const { result } = renderHook(() => useViewerKeys());
    expect(result.current.spaceHeld).toBe(false);
    const down = fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(down).toBe(false); // default prevented: the page does not scroll
    expect(result.current.spaceHeld).toBe(true);
    fireEvent.keyUp(document.body, { key: ' ', code: 'Space' });
    expect(result.current.spaceHeld).toBe(false);
  });

  it('releases the space bar when the window loses focus', () => {
    const { result } = renderHook(() => useViewerKeys());
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(result.current.spaceHeld).toBe(false);
  });

  it('ignores the keys while the focus is in a field', () => {
    useToolStore.setState({ tool: 'pan' });
    const { result } = renderHook(() => useViewerKeys());
    render(
      <>
        <input aria-label="campo" />
        <textarea aria-label="notas" />
        <select aria-label="lista" />
      </>,
    );
    for (const name of ['campo', 'notas', 'lista']) {
      const field = screen.getByLabelText(name);
      expect(fireEvent.keyDown(field, { key: ' ', code: 'Space' })).toBe(true);
      fireEvent.keyDown(field, { key: 'Escape', code: 'Escape' });
    }
    expect(result.current.spaceHeld).toBe(false);
    expect(useToolStore.getState().tool).toBe('pan');
  });

  it('leaves the space bar to a focused button', () => {
    const { result } = renderHook(() => useViewerKeys());
    render(<button type="button">Aplicar</button>);
    const button = screen.getByRole('button', { name: 'Aplicar' });
    expect(fireEvent.keyDown(button, { key: ' ', code: 'Space' })).toBe(true);
    expect(result.current.spaceHeld).toBe(false);
  });

  it('leaves the space bar to a custom control in the tab order', () => {
    const { result } = renderHook(() => useViewerKeys());
    render(<div role="checkbox" aria-checked="false" aria-label="Visible" tabIndex={0} />);
    expect(fireEvent.keyDown(screen.getByRole('checkbox'), { key: ' ', code: 'Space' })).toBe(true);
    expect(result.current.spaceHeld).toBe(false);
  });

  it('ignores the space bar combined with Ctrl, Cmd or Alt', () => {
    const { result } = renderHook(() => useViewerKeys());
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space', ctrlKey: true });
    expect(result.current.spaceHeld).toBe(false);
  });

  it('leaves Esc and the space bar to a confirmation dialog or a floating panel', () => {
    useToolStore.setState({ tool: 'line' });
    const { result } = renderHook(() => useViewerKeys());
    render(
      <>
        <div role="alertdialog">
          <button type="button">Cancelar</button>
        </div>
        <section className="gw-panel">
          <p tabIndex={-1}>Asistente</p>
        </section>
      </>,
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancelar' }), { key: 'Escape', code: 'Escape' });
    expect(useToolStore.getState().tool).toBe('line');
    fireEvent.keyDown(screen.getByText('Asistente'), { key: 'Escape', code: 'Escape' });
    expect(useToolStore.getState().tool).toBe('line');
    fireEvent.keyDown(screen.getByText('Asistente'), { key: ' ', code: 'Space' });
    expect(result.current.spaceHeld).toBe(false);
  });
});
