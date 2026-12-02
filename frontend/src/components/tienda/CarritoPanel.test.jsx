import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CarritoProvider } from '../../context/CarritoProvider';
import { crearPedido } from '../../services/pedidoService';
import { errorApi, pedido } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import CarritoPanel from './CarritoPanel';

vi.mock('../../services/pedidoService');

const CLAVE = 'vetsaas_carrito_clinica-1';
const CLINICA = { id: 'clinica-1', nombre: 'Patitas Felices' };
const LINEAS = [
  { productoId: 'a', nombre: 'Collar', precio: 10, stock: 5, cantidad: 2, imagenUrl: null },
  { productoId: 'b', nombre: 'Snack', precio: 4.5, stock: 3, cantidad: 1, imagenUrl: null },
];

function montar({ usuario = usuarioDePrueba('CLIENTE', { telefono: '999111222' }), lineas = LINEAS, abierto = true, onCerrar = vi.fn(), onDesactualizado = vi.fn() } = {}) {
  if (lineas.length > 0) window.sessionStorage.setItem(CLAVE, JSON.stringify(lineas));
  const r = renderConProviders(
    <CarritoProvider clinicaId={CLINICA.id}>
      <CarritoPanel abierto={abierto} onCerrar={onCerrar} clinica={CLINICA} onDesactualizado={onDesactualizado} />
    </CarritoProvider>,
    { usuario, ruta: '/c/patitas-felices/tienda' },
  );
  return { ...r, onCerrar, onDesactualizado };
}

const panel = () => screen.getByRole('dialog', { name: /Tu pedido|Pedido enviado/ });
const confirmacion = () => screen.getByRole('dialog', { name: 'Enviar tu pedido' });

beforeEach(() => {
  window.sessionStorage.clear();
  vi.mocked(crearPedido).mockReset().mockResolvedValue(pedido('nuevo', { codigo: 'PED-AB12CD', total: 24.5 }));
});

describe('CarritoPanel: contenido', () => {
  it('vacío: invita a agregar productos', () => {
    montar({ lineas: [] });
    expect(screen.getByText('Tu pedido está vacío')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar pedido' })).not.toBeInTheDocument();
  });

  it('lista las líneas y el total estimado', () => {
    montar();
    const lista = screen.getByRole('list', { name: 'Productos de tu pedido' });
    expect(within(lista).getByText('Collar')).toBeInTheDocument();
    expect(within(lista).getByText('Snack')).toBeInTheDocument();
    expect(screen.getByTestId('total-pedido')).toHaveTextContent(/24[,.]50/);
    expect(screen.getByText(/No se cobra nada en línea/)).toBeInTheDocument();
  });

  it('cambia cantidades con los botones (más, menos) y respeta el stock', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: 'Una unidad más de Collar' }));
    expect(screen.getByLabelText('3 unidades de Collar')).toBeInTheDocument();
    expect(screen.getByTestId('total-pedido')).toHaveTextContent(/34[,.]50/);

    // Snack tiene stock 3: hasta 3 y luego se bloquea.
    await user.click(screen.getByRole('button', { name: 'Una unidad más de Snack' }));
    await user.click(screen.getByRole('button', { name: 'Una unidad más de Snack' }));
    expect(screen.getByRole('button', { name: 'Una unidad más de Snack' })).toBeDisabled();
    expect(screen.getByText('Máximo disponible: 3.')).toBeInTheDocument();
  });

  it('con una sola unidad el botón menos quita la línea; también se puede quitar con la papelera', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: 'Quitar Snack' }));
    expect(screen.queryByText('Snack')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar Collar del pedido' }));
    expect(screen.getByText('Tu pedido está vacío')).toBeInTheDocument();
  });
});

describe('CarritoPanel: quién puede pedir', () => {
  it('sin sesión invita a iniciar sesión y vuelve a la tienda', () => {
    montar({ usuario: null });
    const enlace = screen.getByRole('link', { name: 'Iniciar sesión para pedir' });
    expect(enlace).toHaveAttribute('href', `/login?volver=${encodeURIComponent('/c/patitas-felices/tienda')}`);
    expect(screen.getByText(/Tu pedido se conserva mientras tanto/)).toBeInTheDocument();
  });

  it.each(['VETERINARIO', 'ADMIN_CLINICA'])('%s no puede enviar pedidos', (rol) => {
    montar({ usuario: usuarioDePrueba(rol) });
    expect(screen.getByRole('button', { name: 'Enviar pedido' })).toBeDisabled();
    expect(screen.getByText('Solo las cuentas de cliente pueden hacer pedidos en la tienda.')).toBeInTheDocument();
  });
});

describe('CarritoPanel: enviar el pedido', () => {
  it('pide confirmación con el resumen (el teléfono va enmascarado) y no envía si se cancela', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    const dialogo = confirmacion();
    expect(within(dialogo).getByText('Patitas Felices')).toBeInTheDocument();
    expect(within(dialogo).getByText('2 (3 unidades)')).toBeInTheDocument();
    expect(within(dialogo).getByText(/24[,.]50/)).toBeInTheDocument();
    expect(within(dialogo).queryByText('999111222')).not.toBeInTheDocument();
    expect(within(dialogo).getByText(/solo para coordinar la entrega/)).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: 'Volver' }));
    expect(crearPedido).not.toHaveBeenCalled();
    expect(screen.getByRole('list', { name: 'Productos de tu pedido' })).toBeInTheDocument();
  });

  it('al confirmar envía solo producto y cantidad (+ nota y pago), vacía el carrito y muestra el código', async () => {
    const { user } = montar();
    await user.selectOptions(screen.getByLabelText(/Cómo piensas pagar/), 'YAPE_PLIN');
    await user.type(screen.getByLabelText(/Nota para la clínica/), '  paso el sábado  ');
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar pedido' }));

    await waitFor(() => expect(crearPedido).toHaveBeenCalledTimes(1));
    expect(crearPedido).toHaveBeenCalledWith({
      items: [
        { productoId: 'a', cantidad: 2 },
        { productoId: 'b', cantidad: 1 },
      ],
      notaCliente: 'paso el sábado',
      metodoPago: 'YAPE_PLIN',
    });
    expect(await screen.findByText('¡Pedido enviado!')).toBeInTheDocument();
    expect(within(panel()).getByText('PED-AB12CD')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mis pedidos' })).toHaveAttribute('href', '/cuenta/pedidos');
    expect(window.sessionStorage.getItem(CLAVE)).toBeNull();
  });

  it('«Seguir comprando» tras el éxito cierra el panel', async () => {
    const { user, onCerrar } = montar();
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar pedido' }));
    await user.click(await screen.findByRole('button', { name: 'Seguir comprando' }));
    expect(onCerrar).toHaveBeenCalled();
  });

  it('STOCK_INSUFICIENTE muestra qué producto falló y pide recargar el catálogo', async () => {
    vi.mocked(crearPedido).mockRejectedValue(
      errorApi(409, 'STOCK_INSUFICIENTE', 'Sin stock', [{ productoId: 'a', nombre: 'Collar', solicitado: 2, disponible: 1 }]),
    );
    const { user, onDesactualizado } = montar();
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar pedido' }));
    expect(await screen.findByText(/«Collar» \(pides 2, hay 1\)/)).toBeInTheDocument();
    expect(onDesactualizado).toHaveBeenCalled();
    expect(window.sessionStorage.getItem(CLAVE)).not.toBeNull(); // el carrito se conserva
  });

  it('PRODUCTO_NO_DISPONIBLE quita del carrito lo que ya no existe y pide recargar', async () => {
    vi.mocked(crearPedido).mockRejectedValue(errorApi(422, 'PRODUCTO_NO_DISPONIBLE', 'No disponible', [{ productoId: 'b' }]));
    const { user, onDesactualizado } = montar();
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar pedido' }));
    expect(await screen.findByText(/ya no están disponibles/)).toBeInTheDocument();
    expect(screen.queryByText('Snack')).not.toBeInTheDocument();
    expect(screen.getByText('Collar')).toBeInTheDocument();
    expect(onDesactualizado).toHaveBeenCalled();
  });

  it('otros errores (límite de pendientes) se muestran sin recargar el catálogo', async () => {
    vi.mocked(crearPedido).mockRejectedValue(errorApi(409, 'LIMITE_PEDIDOS_PENDIENTES', 'Límite'));
    const { user, onDesactualizado } = montar();
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar pedido' }));
    expect(await screen.findByText(/Ya tienes 5 pedidos pendientes/)).toBeInTheDocument();
    expect(onDesactualizado).not.toHaveBeenCalled();
  });

  it('una cantidad que ya no cabe en el stock se detecta antes de enviar', async () => {
    const { user } = montar({ lineas: [{ ...LINEAS[0], stock: 1, cantidad: 2 }] });
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    expect(await screen.findByText(/Revisa las cantidades/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Enviar tu pedido' })).not.toBeInTheDocument();
    expect(crearPedido).not.toHaveBeenCalled();
  });
});
