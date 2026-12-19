import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorFullscreen } from './fullscreen';
import { FullscreenButton } from './ZoomControl';

/** jsdom has no Fullscreen API: this one keeps the element and fires fullscreenchange like a browser. */
let current: Element | null = null;
let enabled = true;
function enter(element: Element) {
  current = element;
  document.dispatchEvent(new Event('fullscreenchange'));
  return Promise.resolve();
}
const request = vi.fn(function requestFullscreen(this: Element) {
  return enter(this);
});
const exit = vi.fn(() => {
  current = null;
  document.dispatchEvent(new Event('fullscreenchange'));
  return Promise.resolve();
});

beforeEach(() => {
  current = null;
  enabled = true;
  request.mockClear();
  exit.mockClear();
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => enabled });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit });
  Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: request });
});

afterEach(() => {
  for (const key of ['fullscreenEnabled', 'fullscreenElement', 'exitFullscreen'] as const) {
    Reflect.deleteProperty(document, key);
  }
  Reflect.deleteProperty(Element.prototype, 'requestFullscreen');
});

function Editor() {
  useEditorFullscreen();
  return (
    <div className="gw-editor">
      <FullscreenButton />
    </div>
  );
}

function renderInEditor() {
  return render(<Editor />);
}

describe('FullscreenButton', () => {
  it('puts the whole page full screen and back, and follows the browser', async () => {
    const user = userEvent.setup();
    renderInEditor();
    const button = screen.getByRole('button', { name: 'Pantalla completa' });
    expect(button).toHaveAttribute('title', 'Pantalla completa (F)');

    await user.click(button);
    expect(request).toHaveBeenCalledTimes(1);
    // The page, not the editor: the app's top bar and the toasts portalled to body stay on screen.
    expect(request.mock.contexts[0]).toBe(document.documentElement);
    expect(screen.getByRole('button', { name: 'Salir de pantalla completa' })).toBe(button);

    await user.click(button);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeInTheDocument();

    // Esc is the browser's: it leaves full screen and only fullscreenchange tells us.
    await user.click(button);
    act(() => {
      current = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeInTheDocument();
  });

  it('toggles with F, except while typing, in a dialog or with Ctrl, Cmd or Alt', () => {
    renderInEditor();
    fireEvent.keyDown(window, { key: 'f' });
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'F' });
    expect(exit).toHaveBeenCalledTimes(1);

    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) fireEvent.keyDown(window, { key: 'f', [modifier]: true });
    fireEvent.keyDown(window, { key: 'f', repeat: true });

    const field = document.createElement('textarea');
    document.body.append(field);
    fireEvent.keyDown(field, { key: 'f' });
    field.remove();

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    document.body.append(dialog);
    fireEvent.keyDown(document.body, { key: 'f' });
    dialog.remove();

    expect(request).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('is not offered where the browser does not allow full screen', () => {
    enabled = false;
    renderInEditor();
    expect(screen.queryByRole('button', { name: 'Pantalla completa' })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'f' });
    expect(request).not.toHaveBeenCalled();
  });

  it('says so in the console, not on screen, when the browser refuses', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    request.mockImplementationOnce(() => Promise.reject(new Error('denied')));
    renderInEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    await act(() => Promise.resolve());
    expect(error).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Pantalla completa' })).toBeInTheDocument();
    error.mockRestore();
  });

  it('takes F while the plan is still loading, with no button on screen yet', () => {
    function Loading() {
      useEditorFullscreen();
      return null;
    }
    const view = render(<Loading />);
    fireEvent.keyDown(window, { key: 'f' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.contexts[0]).toBe(document.documentElement);
    fireEvent.keyDown(window, { key: 'f' });
    expect(exit).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('leaves full screen when the editor goes away, only if the editor put the page there', async () => {
    const user = userEvent.setup();
    const first = renderInEditor();
    await user.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(current).toBe(document.documentElement);
    first.unmount();
    expect(exit).toHaveBeenCalledTimes(1);
    expect(current).toBeNull();

    // Full screen that something else started stays when the editor goes away.
    const second = renderInEditor();
    act(() => {
      void enter(document.documentElement);
    });
    second.unmount();
    expect(exit).toHaveBeenCalledTimes(1);
    expect(current).toBe(document.documentElement);

    // Left with Esc first: nothing to leave.
    current = null;
    const third = renderInEditor();
    await user.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    act(() => {
      current = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    third.unmount();
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
