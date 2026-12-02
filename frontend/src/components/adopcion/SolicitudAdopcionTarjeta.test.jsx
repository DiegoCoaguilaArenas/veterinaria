import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { solicitud } from '../../test/adopcion';
import SolicitudAdopcionTarjeta from './SolicitudAdopcionTarjeta';

const montar = (props) =>
  render(
    <MemoryRouter>
      <ul>
        <SolicitudAdopcionTarjeta {...props} />
      </ul>
    </MemoryRouter>,
  );

const cabecera = () => screen.getByRole('button', { name: /^Firulais/ });

describe('SolicitudAdopcionTarjeta (cliente)', () => {
  const s = solicitud('a');

  it('resume mascota, estado, clínica y fecha; el detalle empieza cerrado', () => {
    montar({ solicitud: s, rol: 'CLIENTE', modo: 'cliente' });
    expect(screen.getByText('Firulais a')).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    expect(screen.getByText(/Patitas Felices/)).toBeInTheDocument();
    expect(cabecera()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Tu mensaje')).not.toBeInTheDocument();
  });

  it('al abrir muestra su mensaje, el teléfono de contacto y la ficha de la mascota; avisa con onAbrir una sola vez', async () => {
    const onAbrir = vi.fn();
    montar({ solicitud: s, rol: 'CLIENTE', modo: 'cliente', onAbrir });
    await userEvent.click(cabecera());
    expect(screen.getByText('Tu mensaje')).toBeInTheDocument();
    expect(screen.getByText(/experiencia con perros/)).toBeInTheDocument();
    expect(screen.getByText('999 000 111')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver ficha' })).toHaveAttribute('href', '/adopcion/m-a');
    expect(onAbrir).toHaveBeenCalledWith(s);
    await userEvent.click(cabecera());
    expect(onAbrir).toHaveBeenCalledTimes(1);
  });

  it('PENDIENTE: el cliente puede cancelar; nunca ve datos de contacto ni «Nueva»', async () => {
    const onAccion = vi.fn();
    montar({ solicitud: s, rol: 'CLIENTE', modo: 'cliente', onAccion });
    await userEvent.click(cabecera());
    expect(screen.queryByText(/Contacto del adoptante/)).not.toBeInTheDocument();
    expect(screen.queryByText('Nueva')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar solicitud (Firulais a)' }));
    expect(onAccion).toHaveBeenCalledWith(expect.objectContaining({ clave: 'cancelar' }), s);
  });

  it('una solicitud rechazada muestra el motivo y no tiene acciones', async () => {
    montar({ solicitud: solicitud('a', { estado: 'RECHAZADA', motivoRechazo: 'Ya hay otra familia' }), rol: 'CLIENTE', modo: 'cliente' });
    await userEvent.click(cabecera());
    expect(screen.getByText('Motivo del rechazo')).toBeInTheDocument();
    expect(screen.getByText('Ya hay otra familia')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\(Firulais a\)/ })).not.toBeInTheDocument();
  });

  it('si la mascota ya fue adoptada no ofrece enlace a la ficha', async () => {
    const adoptada = solicitud('a', { estado: 'APROBADA' });
    adoptada.mascota.estado = 'ADOPTADA';
    montar({ solicitud: adoptada, rol: 'CLIENTE', modo: 'cliente' });
    await userEvent.click(cabecera());
    expect(screen.queryByRole('link', { name: 'Ver ficha' })).not.toBeInTheDocument();
    expect(screen.getByText(/Adoptada/)).toBeInTheDocument();
  });

  it('con `ocupado` los botones quedan deshabilitados', async () => {
    montar({ solicitud: s, rol: 'CLIENTE', modo: 'cliente', ocupado: true });
    await userEvent.click(cabecera());
    expect(screen.getByRole('button', { name: /Cancelar solicitud/ })).toBeDisabled();
  });
});

describe('SolicitudAdopcionTarjeta (personal)', () => {
  const nueva = solicitud('a', {}, { personal: true });

  it('marca «Nueva» una pendiente sin leer y muestra al adoptante', () => {
    montar({ solicitud: nueva, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.getByText('Nueva')).toBeInTheDocument();
    expect(screen.getByText(/Rosa Cliente/)).toBeInTheDocument();
  });

  it('no marca «Nueva» si ya se leyó ni si no está pendiente', () => {
    const { rerender } = montar({ solicitud: { ...nueva, leida: true }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.queryByText('Nueva')).not.toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <ul>
          <SolicitudAdopcionTarjeta solicitud={{ ...nueva, estado: 'APROBADA' }} rol="ADMIN_CLINICA" modo="personal" />
        </ul>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Nueva')).not.toBeInTheDocument();
  });

  it('el detalle incluye el mensaje, el contacto del adoptante con enlaces de correo y teléfono', async () => {
    montar({ solicitud: nueva, rol: 'VETERINARIO', modo: 'personal' });
    await userEvent.click(cabecera());
    expect(screen.getByText('Mensaje del adoptante')).toBeInTheDocument();
    expect(screen.getByText(/solo lo ve el personal de tu clínica/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'rosa@vetsaas.test' })).toHaveAttribute('href', 'mailto:rosa@vetsaas.test');
    expect(screen.getByRole('link', { name: '999 111 222' })).toHaveAttribute('href', 'tel:999111222');
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s puede aprobar o rechazar (D4)', async (rol) => {
    const onAccion = vi.fn();
    montar({ solicitud: nueva, rol, modo: 'personal', onAccion });
    await userEvent.click(cabecera());
    expect(screen.getAllByRole('button', { name: /\(Firulais a, Rosa Cliente\)$/ }).map((b) => b.textContent)).toEqual(['Aprobar', 'Rechazar']);
    await userEvent.click(screen.getByRole('button', { name: 'Aprobar (Firulais a, Rosa Cliente)' }));
    expect(onAccion).toHaveBeenCalledWith(expect.objectContaining({ clave: 'aprobar' }), nueva);
  });

  it('una solicitud «en conflicto» se avisa y solo se puede rechazar', async () => {
    const conflicto = { ...nueva, enConflicto: true };
    montar({ solicitud: conflicto, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.getByText('En conflicto')).toBeInTheDocument();
    await userEvent.click(cabecera());
    const alerta = screen.getByText('Esta mascota ya fue adoptada').closest('[role]') ?? document.body;
    expect(within(alerta).getByText(/Aprobaste otra solicitud/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Aprobar/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rechazar/ })).toBeInTheDocument();
  });

  it('un teléfono ausente no pinta el enlace de llamada', async () => {
    montar({ solicitud: { ...nueva, cliente: { ...nueva.cliente, telefono: null } }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    await userEvent.click(cabecera());
    expect(screen.queryByRole('link', { name: /999 111/ })).not.toBeInTheDocument();
  });
});

describe('SolicitudAdopcionTarjeta: vencidas (mejora C2)', () => {
  const vencida = { ...solicitud('a', {}, { personal: true }), vencida: true };

  it('el personal ve la marca «Vencida» y, al abrirla, el aviso y «Cerrar sin respuesta»', async () => {
    const onAccion = vi.fn();
    montar({ solicitud: vencida, rol: 'ADMIN_CLINICA', modo: 'personal', onAccion });
    expect(screen.getByText('Vencida')).toBeInTheDocument();
    await userEvent.click(cabecera());
    expect(screen.getByText('Sin respuesta hace más de 30 días')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /\(Firulais a, Rosa Cliente\)$/ }).map((b) => b.textContent)).toEqual(['Aprobar', 'Rechazar', 'Cerrar sin respuesta']);
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sin respuesta (Firulais a, Rosa Cliente)' }));
    expect(onAccion).toHaveBeenCalledWith(expect.objectContaining({ clave: 'cerrar', estadoNuevo: 'RECHAZADA', pideMotivo: false }), vencida);
  });

  it('una no vencida o ya respondida no muestra la marca; el cliente nunca la ve', () => {
    const { unmount } = montar({ solicitud: { ...vencida, vencida: false }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.queryByText('Vencida')).not.toBeInTheDocument();
    unmount();
    const { unmount: otra } = montar({ solicitud: { ...vencida, estado: 'APROBADA' }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    expect(screen.queryByText('Vencida')).not.toBeInTheDocument();
    otra();
    montar({ solicitud: vencida, rol: 'CLIENTE', modo: 'cliente' });
    expect(screen.queryByText('Vencida')).not.toBeInTheDocument();
  });

  it('en conflicto y vencida a la vez solo se puede rechazar', async () => {
    montar({ solicitud: { ...vencida, enConflicto: true }, rol: 'ADMIN_CLINICA', modo: 'personal' });
    await userEvent.click(cabecera());
    expect(screen.getAllByRole('button', { name: /\(Firulais a, Rosa Cliente\)$/ }).map((b) => b.textContent)).toEqual(['Rechazar']);
  });

  it('el texto de una solicitud aprobada avisa al cliente de que ya tiene la mascota en «Mis mascotas»', async () => {
    montar({ solicitud: solicitud('a', { estado: 'APROBADA' }), rol: 'CLIENTE', modo: 'cliente' });
    await userEvent.click(cabecera());
    expect(screen.getByText(/ya aparece en «Mis mascotas»/)).toBeInTheDocument();
  });
});
