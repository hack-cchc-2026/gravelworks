import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** Opens the ⋮ named `button` (inside `container`, if given) and returns its menu. */
export async function openMenu(user: UserEvent, button: string | RegExp, container?: HTMLElement) {
  const scope = container ? within(container) : screen;
  await user.click(scope.getByRole('button', { name: button }));
  return screen.getByRole('menu');
}

/** Opens the ⋮ named `button` and clicks its option `item`. */
export async function chooseFromMenu(user: UserEvent, button: string | RegExp, item: string | RegExp, container?: HTMLElement) {
  const menu = await openMenu(user, button, container);
  await user.click(within(menu).getByRole('menuitem', { name: item }));
}
