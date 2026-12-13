import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarBanner, crearBanner, eliminarBanner, listarBanners } from '../../services/bannerService';
import { aPayload } from '../../components/superadmin/BannerForm';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Banners from './Banners';

vi.mock('../../services/bannerService');

const banner = (id, titulo, extra = {}) => ({ id, titulo, texto: null, etiquetaBoton: null, enlace: null, estilo: 'PRIMARIO', orden: 0, activo: true, ...extra });
const UNO = banner('b1', 'Vacunación', { enlace: '/clinicas', etiquetaBoton: 'Ver' });
const DOS = banner('b2', 'Adopta', { activo: false, orden: 1 });

const montar = () => renderConProviders(<Banners />, { usuario: usuarioDePrueba('EDITOR_CONTENIDO'), ruta: '/superadmin/banners' });

beforeEach(() => {
  vi.mocked(listarBanners).mockReset().mockResolvedValue([UNO, DOS]);
  vi.mocked(crearBanner).mockReset().mockResolvedValue(banner('b3', 'Nuevo'));
  vi.mocked(actualizarBanner).mockReset().mockResolvedValue(UNO);
  vi.mocked(eliminarBanner).mockReset().mockResolvedValue(undefined);
});

describe('aPayload', () => {
  it('no envía el orden vacío y convierte el escrito a número', () => {
    expect(aPayload({ titulo: 'x', orden: '' })).toEqual({ titulo: 'x' });
    expect(aPayload({ titulo: 'x', orden: ' 4 ' })).toEqual({ titulo: 'x', orden: 4 });
  });
});

describe('Banners', () => {
  it('lista los banners con su vista previa (sin navegar) y su estado', async () => {
    montar();
    const lista = await screen.findByRole('list', { name: 'Banners del inicio' });
    expect(within(lista).getByText('Visible')).toBeInTheDocument();
    expect(within(lista).getByText('Oculto')).toBeInTheDocument();
    expect(within(lista).queryByRole('link')).not.toBeInTheDocument();
  });

  it('crea un banner con los datos del formulario y recarga la lista', async () => {
    const { user } = montar();
    await screen.findByText('Vacunación');
    await user.click(screen.getByRole('button', { name: 'Nuevo banner' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo banner' });
    await user.type(within(dialogo).getByLabelText(/^Título/), 'Semana del cachorro');
    await user.type(within(dialogo).getByLabelText('Enlace'), '/adopcion');
    await user.selectOptions(within(dialogo).getByLabelText('Color'), 'ACENTO');
    await user.click(within(dialogo).getByRole('button', { name: 'Crear banner' }));

    await waitFor(() =>
      expect(crearBanner).toHaveBeenCalledWith({ titulo: 'Semana del cachorro', texto: '', etiquetaBoton: '', enlace: '/adopcion', estilo: 'ACENTO', activo: true }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(listarBanners).toHaveBeenCalledTimes(2);
  });

  it('edita un banner y muestra los errores del servidor bajo su campo', async () => {
    vi.mocked(actualizarBanner).mockRejectedValueOnce({
      response: { status: 400, data: { message: 'Datos inválidos', error: { code: 'VALIDATION_ERROR', details: [{ campo: 'enlace', mensaje: 'El enlace no es válido' }] } } },
    });
    const { user } = montar();
    await screen.findByText('Vacunación');
    await user.click(screen.getByRole('button', { name: 'Editar Vacunación' }));
    const dialogo = screen.getByRole('dialog', { name: 'Editar banner' });
    expect(within(dialogo).getByLabelText(/^Título/)).toHaveValue('Vacunación');
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    expect(await within(dialogo).findByText('El enlace no es válido')).toBeInTheDocument();
    expect(actualizarBanner).toHaveBeenCalledWith('b1', expect.objectContaining({ titulo: 'Vacunación', orden: 0 }));
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra u oculta un banner', async () => {
    const { user } = montar();
    await screen.findByText('Vacunación');
    await user.click(screen.getByRole('button', { name: 'Ocultar Vacunación' }));
    await waitFor(() => expect(actualizarBanner).toHaveBeenCalledWith('b1', { activo: false }));
    await user.click(screen.getByRole('button', { name: 'Mostrar Adopta' }));
    await waitFor(() => expect(actualizarBanner).toHaveBeenCalledWith('b2', { activo: true }));
  });

  it('elimina tras confirmar; si se cancela no borra', async () => {
    const { user } = montar();
    await screen.findByText('Vacunación');
    await user.click(screen.getByRole('button', { name: 'Eliminar Vacunación' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(eliminarBanner).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Eliminar Vacunación' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar banner' }));
    await waitFor(() => expect(eliminarBanner).toHaveBeenCalledWith('b1'));
  });

  it('sin banners invita a crear el primero; un error permite reintentar', async () => {
    vi.mocked(listarBanners).mockReset().mockRejectedValueOnce(new Error('x')).mockResolvedValue([]);
    const { user } = montar();
    await screen.findByText('No pudimos cargar los banners');
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    await user.click(await screen.findByRole('button', { name: 'Crear el primero' }));
    expect(screen.getByRole('dialog', { name: 'Nuevo banner' })).toBeInTheDocument();
  });
});
