import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import RolesPermisos, { ROLES_PLATAFORMA } from './RolesPermisos';

describe('Roles y permisos (superadmin)', () => {
  it('lista los cuatro roles con su alcance y sus permisos', () => {
    renderConProviders(<RolesPermisos />, { usuario: usuarioDePrueba('SUPER_ADMIN'), ruta: '/superadmin/roles' });
    expect(screen.getByRole('heading', { level: 1, name: 'Roles y permisos' })).toBeInTheDocument();
    expect(ROLES_PLATAFORMA).toHaveLength(4);
    const lista = screen.getByRole('heading', { name: 'Permisos por rol' }).closest('section');
    for (const nombre of ['Administrador de la plataforma', 'Administrador de clínica', 'Veterinario', 'Cliente']) {
      expect(within(lista).getByText(nombre)).toBeInTheDocument();
    }
    expect(screen.getByRole('group', { name: 'Resumen de roles' })).toHaveTextContent('4');
  });

  it('marca la pestaña activa y enlaza a las otras', () => {
    renderConProviders(<RolesPermisos />, { usuario: usuarioDePrueba('SUPER_ADMIN'), ruta: '/superadmin/roles' });
    expect(screen.getByRole('link', { name: 'Roles y permisos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Veterinarias' })).not.toHaveAttribute('aria-current');
  });
});
