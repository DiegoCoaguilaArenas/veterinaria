import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarCitas } from '../../services/citaService';
import { listarFavoritos } from '../../services/favoritoService';
import { listarMascotas } from '../../services/mascotaService';
import { listarPedidos } from '../../services/pedidoService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ResumenCuenta from './ResumenCuenta';

vi.mock('../../services/citaService');
vi.mock('../../services/favoritoService');
vi.mock('../../services/mascotaService');
vi.mock('../../services/pedidoService');

const enDias = (dias) => new Date(Date.now() + dias * 86400000).toISOString();
const CITA = {
  id: 'ct1', estado: 'CONFIRMADA', fechaHora: enDias(3), servicio: { nombre: 'Consulta general' },
  mascota: { nombre: 'Luna' }, clinica: { nombre: 'Patitas Felices' },
};

function montar(usuario = usuarioDePrueba('CLIENTE', { nombre: 'Rosa Cliente', telefono: '999 111 222' })) {
  return renderConProviders(<ResumenCuenta />, { usuario });
}

beforeEach(() => {
  vi.mocked(listarCitas).mockResolvedValue([CITA, { ...CITA, id: 'ct2', estado: 'CANCELADA' }, { ...CITA, id: 'ct3', fechaHora: enDias(-2) }]);
  vi.mocked(listarPedidos).mockResolvedValue({
    data: [{ id: 'pe1', codigo: 'AB12CD34', estado: 'ENTREGADO', total: 50, createdAt: '2026-12-01T10:00:00Z', items: [{ nombre: 'Alimento', cantidad: 1 }, { nombre: 'Collar', cantidad: 1 }] }],
    meta: { total: 4, pagina: 1, limite: 3, paginas: 2 },
  });
  vi.mocked(listarFavoritos).mockResolvedValue([{ id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1150' }]);
  vi.mocked(listarMascotas).mockResolvedValue([{ id: 'm1', nombre: 'Luna' }, { id: 'm2', nombre: 'Milo' }]);
});

describe('ResumenCuenta', () => {
  it('saluda por el primer nombre y muestra los datos de la cuenta con el enlace a cambiar la contraseña', async () => {
    montar();
    expect(screen.getByRole('heading', { level: 1, name: 'Hola, Rosa' })).toBeInTheDocument();
    const info = within(screen.getByRole('region', { name: 'Información de la cuenta' }));
    expect(info.getByText('Rosa Cliente')).toBeInTheDocument();
    expect(info.getByText('999 111 222')).toBeInTheDocument();
    expect(info.getByRole('link', { name: /Cambiar contraseña/ })).toHaveAttribute('href', '/cuenta/password');
  });

  it('cuenta solo las citas pendientes futuras y enlaza cada sección', async () => {
    montar();
    await screen.findByText('Consulta general');
    const resumen = screen.getAllByRole('list')[0];
    expect(within(resumen).getByRole('link', { name: /Citas pendientes/ })).toHaveTextContent('1');
    expect(within(resumen).getByRole('link', { name: /Mis mascotas/ })).toHaveTextContent('2');
    expect(within(resumen).getByRole('link', { name: /Pedidos/ })).toHaveTextContent('4');
    expect(within(resumen).getByRole('link', { name: /Favoritas/ })).toHaveTextContent('1');
    expect(within(resumen).getByRole('link', { name: /Favoritas/ })).toHaveAttribute('href', '/cuenta/favoritos');
  });

  it('lista el último pedido y la veterinaria favorita', async () => {
    montar();
    expect(await screen.findByText('Alimento y 1 más')).toBeInTheDocument();
    expect(screen.getByText('Entregado')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Visitar Patitas Felices' })).toHaveAttribute('href', '/c/patitas-felices');
  });

  it('sin datos (o con consultas que fallan) cada panel muestra su vacío', async () => {
    vi.mocked(listarCitas).mockRejectedValue(new Error('falla'));
    vi.mocked(listarPedidos).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 3, paginas: 1 } });
    vi.mocked(listarFavoritos).mockResolvedValue([]);
    vi.mocked(listarMascotas).mockResolvedValue([]);
    montar();
    expect(await screen.findByText(/No tienes citas pendientes/)).toBeInTheDocument();
    expect(await screen.findByText(/Aún no hiciste pedidos/)).toBeInTheDocument();
    expect(await screen.findByText(/Aún no guardaste veterinarias/)).toBeInTheDocument();
  });
});
