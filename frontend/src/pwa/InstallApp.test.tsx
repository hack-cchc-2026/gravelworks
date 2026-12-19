import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstallApp } from './InstallApp';
import { listenForInstallPrompt, resetInstallState } from './install';

let stop = () => {};
afterEach(() => {
  stop();
  stop = () => {};
  resetInstallState();
  vi.unstubAllGlobals();
});

function offerInstall() {
  const prompt = vi.fn(() => Promise.resolve());
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome: 'accepted' as const }),
  });
  act(() => void window.dispatchEvent(event));
  return { event, prompt };
}

describe('InstallApp', () => {
  it('shows nothing until the browser offers the installation', () => {
    stop = listenForInstallPrompt();
    const { container } = render(<InstallApp />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows «Instalar app» when the browser offers it, and opens the browser dialog on click', async () => {
    stop = listenForInstallPrompt();
    render(<InstallApp />);
    const { event, prompt } = offerInstall();
    expect(event.defaultPrevented).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Instalar app' }));
    expect(prompt).toHaveBeenCalledOnce();
    // The event is single use: the button is gone.
    expect(screen.queryByRole('button', { name: 'Instalar app' })).not.toBeInTheDocument();
  });

  it('hides the button once the app is installed', () => {
    stop = listenForInstallPrompt();
    render(<InstallApp />);
    offerInstall();
    expect(screen.getByRole('button', { name: 'Instalar app' })).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(screen.queryByRole('button', { name: 'Instalar app' })).not.toBeInTheDocument();
  });

  it('explains Compartir y Agregar a inicio on iOS, where there is no install event', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    render(<InstallApp />);
    expect(screen.getByText(/Compartir/)).toHaveTextContent('Agregar a inicio');
  });

  it('shows nothing when it already runs as an installed app', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    const { container } = render(<InstallApp />);
    expect(container).toBeEmptyDOMElement();
  });
});
