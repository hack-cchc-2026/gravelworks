import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PwaNotices } from './PwaNotices';
import * as register from './register';

afterEach(() => {
  vi.unstubAllGlobals();
  register.resetUpdateState();
});

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
}

describe('PwaNotices', () => {
  it('shows nothing when there is network and no new version', () => {
    setOnline(true);
    const { container } = render(<PwaNotices />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says there is no connection and clears when it comes back', () => {
    setOnline(true);
    render(<PwaNotices />);
    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión: ves lo guardado en este equipo');
    act(() => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers to reload when a new version is waiting, and does not reload by itself', async () => {
    setOnline(true);
    const apply = vi.spyOn(register, 'applyUpdate').mockImplementation(() => {});
    const waiting = { postMessage: vi.fn() } as unknown as ServiceWorker;
    const fake = {
      controller: {},
      register: () =>
        Promise.resolve({ waiting, installing: null, update: () => Promise.resolve(), addEventListener: () => {} }),
      addEventListener: () => {},
    } as unknown as ServiceWorkerContainer;
    render(<PwaNotices />);
    await act(() => register.registerServiceWorker({ enabled: true, container: fake, checkEveryMs: 0 }));
    expect(screen.getByRole('status')).toHaveTextContent('Hay una versión nueva');
    expect(apply).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Recargar' }));
    expect(apply).toHaveBeenCalledOnce();
  });
});
