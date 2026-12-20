import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useActiveOrgId } from '../api/activeOrg';
import { emitAuthProblem, reloadPage } from '../api/authEvents';
import { createMockClient } from '../api/mock';
import type { OrgSummary } from '../api/org';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';
import { describeAudit, grantableRoles } from './roles';

const ORG_A: OrgSummary = { id: 'org-a', name: 'Constructora Andes', role: 'owner' };
const ORG_B: OrgSummary = { id: 'org-b', name: 'Inmobiliaria Bío', role: 'viewer' };

afterEach(() => {
  useActiveOrgId.getState().setOrgId(null);
  vi.restoreAllMocks();
});

describe('choosing the active company', () => {
  it('shows no selector for someone in one company', async () => {
    renderApp(paths.projects());
    await screen.findByRole('link', { name: 'Empresa: Empresa inicial' });
    expect(screen.queryByLabelText('Empresa activa')).not.toBeInTheDocument();
  });

  it('switches company, starts from the list and marks a viewer as read-only', async () => {
    const { router, client } = renderApp(paths.directorio(), { mock: { org: { organizations: [ORG_A, ORG_B] } } });
    const listProjects = vi.spyOn(client, 'listProjects');
    const select = await screen.findByLabelText('Empresa activa');
    expect(select).toHaveValue('org-a');
    expect(screen.queryByText('Solo lectura')).not.toBeInTheDocument();

    await userEvent.selectOptions(select, 'org-b');
    expect(useActiveOrgId.getState().orgId).toBe('org-b');
    expect(localStorage.getItem('gw:empresa-activa')).toBe('org-b');
    expect(router.state.location.pathname).toBe(paths.projects());
    expect(await screen.findByText('Solo lectura')).toBeInTheDocument();
    await waitFor(() => expect(listProjects).toHaveBeenCalled());
  });

  it('falls back to the oldest company when the chosen one is no longer the person’s', async () => {
    useActiveOrgId.getState().setOrgId('org-gone');
    renderApp(paths.projects(), { mock: { org: { organizations: [ORG_A, ORG_B] } } });
    await waitFor(() => expect(useActiveOrgId.getState().orgId).toBe('org-a'));
    expect(await screen.findByLabelText('Empresa activa')).toHaveValue('org-a');
  });
});

describe('401 and 403 for the whole app', () => {
  it('asks to sign in again when the session expired', async () => {
    const reload = vi.spyOn(reloadPage, 'run').mockImplementation(() => undefined);
    renderApp(paths.projects());
    await screen.findByRole('heading', { name: 'Proyectos' });
    act(() => emitAuthProblem('unauthenticated'));
    expect(await screen.findByText(/Tu sesión venció/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Proyectos' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Volver a entrar' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('asks a person with no company to request access', async () => {
    renderApp(paths.projects(), { mock: { org: { email: 'nueva@otra.cl', organizations: [] } } });
    expect(await screen.findByText(/no pertenece a ninguna empresa/)).toHaveTextContent('nueva@otra.cl');
    expect(screen.getByText(/Pide acceso a un administrador/)).toBeInTheDocument();
  });

  it('asks again who the person is after a not_a_member', async () => {
    const client = createMockClient({ seed: true });
    const getMe = vi.spyOn(client.org, 'getMe');
    renderApp(paths.projects(), { client });
    await waitFor(() => expect(getMe).toHaveBeenCalledTimes(1));
    getMe.mockResolvedValueOnce({ email: 'demo@gravelworks.cl', organizations: [] });
    act(() => emitAuthProblem('not_a_member'));
    expect(await screen.findByText(/no pertenece a ninguna empresa/)).toBeInTheDocument();
  });
});

describe('members', () => {
  it('invites, changes a role and removes a member', async () => {
    renderApp(paths.empresa());
    const list = await screen.findByRole('list', { name: 'Miembros de la empresa' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).getByText('demo@gravelworks.cl (tú)')).toBeInTheDocument();

    const form = screen.getByRole('form', { name: 'Invitar a la empresa' });
    await userEvent.type(within(form).getByLabelText('Correo de la cuenta de Google'), 'nueva@constructora.cl');
    await userEvent.selectOptions(within(form).getByLabelText('Rol'), 'viewer');
    await userEvent.click(within(form).getByRole('button', { name: 'Invitar' }));
    expect(await within(form).findByRole('status')).toHaveTextContent('nueva@constructora.cl ya es miembro, con el rol Solo lectura');
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(4));

    await userEvent.selectOptions(screen.getByLabelText('Rol de ana.rojas@constructora.cl'), 'admin');
    await waitFor(() => expect(screen.getByLabelText('Rol de ana.rojas@constructora.cl')).toHaveValue('admin'));

    const pedro = within(list).getByText('pedro.soto@constructora.cl').closest('li')!;
    await userEvent.click(within(pedro as HTMLElement).getByRole('button', { name: 'Quitar' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitar' }));
    await waitFor(() => expect(within(list).queryByText('pedro.soto@constructora.cl')).not.toBeInTheDocument());

    // Everything is in the audit, in plain words.
    const audit = await screen.findByRole('list', { name: 'Cambios en la empresa' });
    await waitFor(() => expect(within(audit).getAllByRole('listitem')).toHaveLength(3));
    expect(audit).toHaveTextContent('Invitó a nueva@constructora.cl como Solo lectura');
    expect(audit).toHaveTextContent('Cambió el rol de ana.rojas@constructora.cl: de Editor a Administrador');
    expect(screen.getByRole('list', { name: 'Costo de IA por mes' })).toBeInTheDocument();
  });

  it('protects the last owner and says why when the server refuses', async () => {
    renderApp(paths.empresa());
    const list = await screen.findByRole('list', { name: 'Miembros de la empresa' });
    const me = within(list).getByText('demo@gravelworks.cl (tú)').closest('li') as HTMLElement;
    expect(within(me).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(me).getByText('Dueño')).toBeInTheDocument();

    const form = screen.getByRole('form', { name: 'Invitar a la empresa' });
    await userEvent.type(within(form).getByLabelText('Correo de la cuenta de Google'), 'ana.rojas@constructora.cl');
    await userEvent.click(within(form).getByRole('button', { name: 'Invitar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Esa persona ya es miembro de la empresa.');
  });

  it('lets an admin give only editor and viewer, and shows no audit to an editor or viewer', async () => {
    const { unmount } = renderApp(paths.empresa(), { mock: { org: { organizations: [{ ...ORG_A, role: 'admin' }] } } });
    const form = await screen.findByRole('form', { name: 'Invitar a la empresa' });
    expect(within(within(form).getByLabelText('Rol')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Editor', 'Solo lectura']);
    unmount();

    renderApp(paths.empresa(), { mock: { org: { organizations: [{ ...ORG_A, role: 'viewer' }] } } });
    await screen.findByRole('list', { name: 'Miembros de la empresa' });
    expect(screen.queryByRole('form', { name: 'Invitar a la empresa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Auditoría' })).not.toBeInTheDocument();
    expect(screen.getByText(/Solo un administrador o un dueño puede invitar/)).toBeInTheDocument();
  });
});

describe('roles helpers', () => {
  it('grants by role like the backend', () => {
    expect(grantableRoles({ isOwner: true, canAdmin: true })).toEqual(['owner', 'admin', 'editor', 'viewer']);
    expect(grantableRoles({ isOwner: false, canAdmin: true })).toEqual(['editor', 'viewer']);
    expect(grantableRoles({ isOwner: false, canAdmin: false })).toEqual([]);
  });

  it('describes an unknown action without its raw detail', () => {
    expect(
      describeAudit({ id: '1', actor: 'a', action: 'project.purge', target_type: 'project', target_id: 'p', detail: { secret: 'x' }, created_at: '' }),
    ).toBe('project.purge (project)');
  });
});

describe('roles in the projects list', () => {
  async function optionsOf(role: OrgSummary['role']) {
    const view = renderApp(paths.projects(), { mock: { org: { organizations: [{ ...ORG_A, role }] } } });
    await screen.findByRole('link', { name: 'Empresa: Constructora Andes' });
    // The role is known once the company link names it; the list is there by then too.
    await userEvent.click(await screen.findByRole('button', { name: 'Opciones de Sede vecinal Pudahuel' }));
    const result = {
      remove: screen.queryByRole('button', { name: 'Eliminar proyecto' }) !== null,
      create: screen.queryByRole('button', { name: 'Nuevo proyecto' }) !== null,
    };
    view.unmount();
    return result;
  }

  it('offers deleting a project to an admin or owner, creating to an editor, and neither to a viewer', async () => {
    expect(await optionsOf('owner')).toEqual({ remove: true, create: true });
    expect(await optionsOf('admin')).toEqual({ remove: true, create: true });
    expect(await optionsOf('editor')).toEqual({ remove: false, create: true });
    expect(await optionsOf('viewer')).toEqual({ remove: false, create: false });
  });
});
