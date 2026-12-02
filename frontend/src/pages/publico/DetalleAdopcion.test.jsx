import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { obtenerAdopcionPublica } from '../../services/adopcionService';
import { crearSolicitudAdopcion } from '../../services/solicitudAdopcionService';
import { detalle, solicitud } from '../../test/adopcion';
import { errorApi } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import DetalleAdopcion from './DetalleAdopcion';

vi.mock('../../services/adopcionService');
vi.mock('../../services/solicitudAdopcionService');

const montar = (rol = 'CLIENTE', id = 'm1') =>
  renderConProviders(
    <Routes>
      <Route path="/adopcion/:id" element={<DetalleAdopcion />} />
    </Routes>,
    { ruta: `/adopcion/${id}`, usuario: rol ? usuarioDePrueba(rol, { nombre: 'Rosa Cliente', email: 'rosa@vetsaas.test' }) : null },
  );

beforeEach(() => {
  vi.mocked(obtenerAdopcionPublica).mockReset().mockResolvedValue(detalle('m1', { nombre: 'Rocky' }));
  vi.mocked(crearSolicitudAdopcion).mockReset().mockResolvedValue(solicitud('s1'));
});

describe('DetalleAdopcion', () => {
  it('muestra carga y luego la ficha completa', async () => {
    montar();
    expect(screen.getByText('Cargando la mascota…')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Rocky' })).toBeInTheDocument();
    expect(obtenerAdopcionPublica).toHaveBeenCalledWith('m1', expect.objectContaining({ signal: expect.anything() }));
    expect(screen.getByText('Perro · Mestizo')).toBeInTheDocument();
    expect(screen.getByText('2 años y 6 meses')).toBeInTheDocument();
    expect(screen.getByText('Mediano')).toBeInTheDocument();
    expect(screen.getByText('Al día')).toBeInTheDocument();
    expect(screen.getByText('Sin esterilizar')).toBeInTheDocument();
    expect(screen.getByText(/muy cariñoso con todos/)).toBeInTheDocument();
    expect(screen.getByText('Control veterinario al día')).toBeInTheDocument();
    expect(screen.getByText(/se lleva bien con niños/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Fotos de Rocky' })).toBeInTheDocument();
  });

  it('muestra la clínica con enlace a su ficha, dirección y teléfono', async () => {
    montar();
    await screen.findByRole('heading', { level: 1, name: 'Rocky' });
    expect(screen.getByRole('link', { name: 'Patitas Felices' })).toHaveAttribute('href', '/c/patitas-felices');
    expect(screen.getByText('Av. Larco 1150, Miraflores')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+51 999 111 222' })).toHaveAttribute('href', 'tel:+51999111222');
  });

  it('omite las secciones sin contenido y el teléfono si no hay', async () => {
    vi.mocked(obtenerAdopcionPublica).mockResolvedValue(detalle('m1', { nombre: 'Rocky', estadoSalud: null, caracter: null, clinica: { ...detalle('m1').clinica, telefono: null } }));
    montar();
    await screen.findByRole('heading', { level: 1, name: 'Rocky' });
    expect(screen.queryByText('Estado de salud')).not.toBeInTheDocument();
    expect(screen.queryByText('Carácter')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /999/ })).not.toBeInTheDocument();
  });

  it('«En proceso» se explica: sigue aceptando solicitudes', async () => {
    vi.mocked(obtenerAdopcionPublica).mockResolvedValue(detalle('m1', { nombre: 'Rocky', estado: 'EN_PROCESO' }));
    montar();
    expect(await screen.findByText(/aún acepta solicitudes/)).toBeInTheDocument();
    expect(screen.getAllByText('En proceso de adopción').length).toBeGreaterThan(0);
  });

  it('una mascota que ya no existe (404: adoptada) lo explica y vuelve al catálogo', async () => {
    vi.mocked(obtenerAdopcionPublica).mockRejectedValue(errorApi(404, 'MASCOTA_ADOPCION_NO_ENCONTRADA', 'No existe'));
    montar();
    expect(await screen.findByText('Esta mascota ya no está en adopción')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver más mascotas/ })).toHaveAttribute('href', '/adopcion');
    expect(screen.queryByRole('button', { name: /reintentar/i })).not.toBeInTheDocument();
  });

  it('otro error ofrece reintentar', async () => {
    vi.mocked(obtenerAdopcionPublica).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar la mascota')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Rocky' })).toBeInTheDocument();
  });
});

describe('DetalleAdopcion: quién puede solicitar', () => {
  it('sin sesión invita a iniciar sesión y vuelve a esta mascota', async () => {
    montar(null);
    const enlace = await screen.findByRole('link', { name: 'Inicia sesión para adoptar' });
    expect(enlace).toHaveAttribute('href', `/login?volver=${encodeURIComponent('/adopcion/m1')}`);
    expect(screen.queryByRole('button', { name: 'Quiero adoptar' })).not.toBeInTheDocument();
  });

  it.each(['VETERINARIO', 'ADMIN_CLINICA'])('%s no puede solicitar una adopción', async (rol) => {
    montar(rol);
    expect(await screen.findByText('Solo las cuentas de cliente pueden solicitar una adopción.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quiero adoptar' })).not.toBeInTheDocument();
  });

  it('el cliente abre el formulario y, tras enviar, ve el aviso con enlace a sus solicitudes', async () => {
    const { user } = montar('CLIENTE');
    await user.click(await screen.findByRole('button', { name: 'Quiero adoptar' }));
    expect(screen.getByRole('dialog', { name: 'Quiero adoptar a Rocky' })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/¿Por qué quieres adoptar\?/), 'Tengo experiencia con perros y patio.');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('¡Solicitud enviada!')).toBeInTheDocument();
    await user.click(within(screen.getByText('¡Solicitud enviada!').closest('[role="status"]')).getByRole('button', { name: 'Cerrar' }));
    expect(screen.getByText(/Ya enviaste tu solicitud por Rocky/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quiero adoptar' })).not.toBeInTheDocument();
  });
});
