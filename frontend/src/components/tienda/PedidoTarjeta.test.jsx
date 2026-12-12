import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { pedido } from '../../test/tienda';
import EstadoPedidoBadge from './EstadoPedidoBadge';
import PedidoTarjeta from './PedidoTarjeta';

const montar = (props) =>
  render(
    <ul>
      <PedidoTarjeta {...props} />
    </ul>,
  );

const cabecera = () => screen.getByRole('button', { name: /^PED-/ });

describe('EstadoPedidoBadge', () => {
  it('muestra el texto del estado (no depende del color)', () => {
    render(<EstadoPedidoBadge estado="LISTO" />);
    expect(screen.getByText('Listo para recoger')).toBeInTheDocument();
  });
});

describe('PedidoTarjeta (cliente)', () => {
  const p = pedido('abc', { codigo: 'PED-ABC123' });

  it('resume código, estado, clínica, unidades y total; el detalle empieza cerrado', () => {
    montar({ pedido: p, rol: 'CLIENTE', modo: 'cliente' });
    expect(screen.getByText('PED-ABC123')).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    expect(screen.getByText(/Patitas Felices/)).toBeInTheDocument();
    expect(screen.getByText(/3 unidades/)).toBeInTheDocument();
    expect(cabecera()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: /Productos del pedido/ })).not.toBeInTheDocument();
  });

  it('al abrir muestra los productos con subtotales y el total, y avisa con onAbrir', async () => {
    const onAbrir = vi.fn();
    montar({ pedido: p, rol: 'CLIENTE', modo: 'cliente', onAbrir });
    await userEvent.click(cabecera());
    expect(cabecera()).toHaveAttribute('aria-expanded', 'true');
    const lista = screen.getByRole('list', { name: 'Productos del pedido PED-ABC123' });
    expect(within(lista).getByText(/2 × Collar/)).toBeInTheDocument();
    expect(within(lista).getByText(/1 × Snack/)).toBeInTheDocument();
    expect(within(lista).getByText('Total')).toBeInTheDocument();
    expect(onAbrir).toHaveBeenCalledWith(p);

    await userEvent.click(cabecera()); // cerrar no vuelve a avisar
    expect(onAbrir).toHaveBeenCalledTimes(1);
  });

  it('muestra el método de pago, la nota y dónde recogerlo; nunca los datos de contacto', async () => {
    montar({ pedido: pedido('abc', { notaCliente: 'Paso a las 5' }), rol: 'CLIENTE', modo: 'cliente' });
    await userEvent.click(cabecera());
    expect(screen.getByText('Efectivo')).toBeInTheDocument();
    expect(screen.getByText('Paso a las 5')).toBeInTheDocument();
    expect(screen.getByText('Recógelo en')).toBeInTheDocument();
    expect(screen.queryByText(/Contacto del cliente/)).not.toBeInTheDocument();
    expect(screen.queryByText('Nuevo')).not.toBeInTheDocument();
  });

  it('PENDIENTE: el cliente puede cancelar', async () => {
    const onAccion = vi.fn();
    montar({ pedido: p, rol: 'CLIENTE', modo: 'cliente', onAccion });
    await userEvent.click(cabecera());
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar pedido (PED-ABC123)' }));
    expect(onAccion).toHaveBeenCalledWith(expect.objectContaining({ clave: 'cancelar' }), p);
  });

  it('un pedido confirmado no tiene acciones para el cliente', async () => {
    montar({ pedido: pedido('abc', { estado: 'CONFIRMADO' }), rol: 'CLIENTE', modo: 'cliente' });
    await userEvent.click(cabecera());
    expect(screen.queryByRole('button', { name: /\(PED-/ })).not.toBeInTheDocument();
  });

  it('un pedido rechazado muestra el motivo', async () => {
    montar({ pedido: pedido('abc', { estado: 'RECHAZADO', motivoRechazo: 'Sin existencias por ahora' }), rol: 'CLIENTE', modo: 'cliente' });
    await userEvent.click(cabecera());
    expect(screen.getByText('Motivo del rechazo')).toBeInTheDocument();
    expect(screen.getByText('Sin existencias por ahora')).toBeInTheDocument();
  });

  it('un pedido cancelado muestra el motivo de la cancelación', async () => {
    montar({ pedido: pedido('abc', { estado: 'CANCELADO', motivoCancelacion: 'Producto dañado' }), rol: 'CLIENTE', modo: 'cliente' });
    await userEvent.click(cabecera());
    expect(screen.getByText('Motivo de la cancelación')).toBeInTheDocument();
    expect(screen.getByText('Producto dañado')).toBeInTheDocument();
  });

  it('con `ocupado` los botones de acción quedan deshabilitados', async () => {
    montar({ pedido: p, rol: 'CLIENTE', modo: 'cliente', ocupado: true });
    await userEvent.click(cabecera());
    expect(screen.getByRole('button', { name: 'Cancelar pedido (PED-ABC123)' })).toBeDisabled();
  });
});

describe('PedidoTarjeta (personal)', () => {
  const nuevo = pedido('abc', { codigo: 'PED-ABC123' }, { personal: true });

  it('marca «Nuevo» un pedido pendiente sin leer y muestra al cliente', () => {
    montar({ pedido: nuevo, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.getByText('Nuevo')).toBeInTheDocument();
    expect(screen.getByText(/Rosa Cliente/)).toBeInTheDocument();
  });

  it('la fila resume los productos pedidos, las unidades y el total (aspecto de tabla)', () => {
    montar({ pedido: nuevo, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(cabecera()).toHaveTextContent(/2 × Collar · 1 × Snack/);
    expect(cabecera()).toHaveTextContent('3 unidades');
  });

  it('no marca «Nuevo» si ya se leyó ni si no está pendiente', () => {
    const { rerender } = montar({ pedido: { ...nuevo, leido: true }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.queryByText('Nuevo')).not.toBeInTheDocument();
    rerender(
      <ul>
        <PedidoTarjeta pedido={{ ...nuevo, estado: 'CONFIRMADO' }} rol="ADMIN_CLINICA" modo="personal" />
      </ul>,
    );
    expect(screen.queryByText('Nuevo')).not.toBeInTheDocument();
  });

  it('el detalle incluye el contacto del cliente con enlaces de correo y teléfono', async () => {
    montar({ pedido: nuevo, rol: 'ADMIN_CLINICA', modo: 'personal' });
    await userEvent.click(cabecera());
    expect(screen.getByText(/solo lo ve el personal de tu clínica/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'rosa@vetsaas.test' })).toHaveAttribute('href', 'mailto:rosa@vetsaas.test');
    expect(screen.getByRole('link', { name: '999 111 222' })).toHaveAttribute('href', 'tel:999111222');
  });

  it('sin teléfono no pinta el enlace de llamada', async () => {
    const sinTelefono = { ...nuevo, cliente: { ...nuevo.cliente, telefono: null } };
    montar({ pedido: sinTelefono, rol: 'ADMIN_CLINICA', modo: 'personal' });
    await userEvent.click(cabecera());
    expect(screen.queryByRole('link', { name: /999/ })).not.toBeInTheDocument();
  });

  it('el administrador ve las acciones del estado y las dispara', async () => {
    const onAccion = vi.fn();
    montar({ pedido: nuevo, rol: 'ADMIN_CLINICA', modo: 'personal', onAccion });
    await userEvent.click(cabecera());
    expect(screen.getAllByRole('button', { name: /\(PED-ABC123\)$/ }).map((b) => b.textContent)).toEqual(['Confirmar', 'Rechazar']);
    await userEvent.click(screen.getByRole('button', { name: 'Rechazar (PED-ABC123)' }));
    expect(onAccion).toHaveBeenCalledWith(expect.objectContaining({ clave: 'rechazar', pideMotivo: true }), nuevo);
  });

  it('el veterinario solo lee: sin botones de acción', async () => {
    montar({ pedido: nuevo, rol: 'VETERINARIO', modo: 'personal' });
    await userEvent.click(cabecera());
    expect(screen.queryByRole('button', { name: /\(PED-ABC123\)$/ })).not.toBeInTheDocument();
  });
});

describe('PedidoTarjeta: vencidos (mejora C2)', () => {
  const vencido = pedido('abc', { codigo: 'PED-ABC123' }, { personal: true });
  vencido.vencido = true;

  it('el personal ve la marca «Vencido» y, al abrirla, el aviso y la acción «Cerrar sin respuesta»', async () => {
    const onAccion = vi.fn();
    montar({ pedido: vencido, rol: 'ADMIN_CLINICA', modo: 'personal', onAccion });
    expect(screen.getByText('Vencido')).toBeInTheDocument();
    await userEvent.click(cabecera());
    expect(screen.getByText('Sin respuesta hace más de 7 días')).toBeInTheDocument();
    expect(screen.getByText(/Sin respuesta de la clínica/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /\(PED-ABC123\)$/ }).map((b) => b.textContent)).toEqual(['Confirmar', 'Rechazar', 'Cerrar sin respuesta']);
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sin respuesta (PED-ABC123)' }));
    expect(onAccion).toHaveBeenCalledWith(expect.objectContaining({ clave: 'cerrar', pideMotivo: false }), vencido);
  });

  it('un pedido no vencido no tiene marca ni acción extra', async () => {
    montar({ pedido: { ...vencido, vencido: false }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.queryByText('Vencido')).not.toBeInTheDocument();
    await userEvent.click(cabecera());
    expect(screen.queryByRole('button', { name: /Cerrar sin respuesta/ })).not.toBeInTheDocument();
  });

  it('solo un PENDIENTE puede estar vencido: uno confirmado no muestra la marca aunque llegue marcado', () => {
    montar({ pedido: { ...vencido, estado: 'CONFIRMADO' }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.queryByText('Vencido')).not.toBeInTheDocument();
  });

  it('el cliente nunca ve la marca (ni con el campo presente) y el veterinario no tiene la acción', async () => {
    const { unmount } = montar({ pedido: vencido, rol: 'CLIENTE', modo: 'cliente' });
    expect(screen.queryByText('Vencido')).not.toBeInTheDocument();
    unmount();
    montar({ pedido: vencido, rol: 'VETERINARIO', modo: 'personal' });
    await userEvent.click(cabecera());
    expect(screen.getByText('Vencido')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\(PED-ABC123\)$/ })).not.toBeInTheDocument();
  });
});
