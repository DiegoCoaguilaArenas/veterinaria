import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crearSolicitudAdopcion } from '../../services/solicitudAdopcionService';
import { solicitud } from '../../test/adopcion';
import { errorApi } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import SolicitudAdopcionForm, { validarSolicitud } from './SolicitudAdopcionForm';

vi.mock('../../services/solicitudAdopcionService');

const MASCOTA = { id: 'm1', nombre: 'Rocky' };
const MENSAJE = 'Tengo experiencia con perros y un patio grande.';

function montar(props = {}) {
  const onCerrar = props.onCerrar ?? vi.fn();
  const onEnviada = props.onEnviada ?? vi.fn();
  const r = renderConProviders(<SolicitudAdopcionForm abierto mascota={MASCOTA} onCerrar={onCerrar} onEnviada={onEnviada} />, {
    usuario: usuarioDePrueba('CLIENTE', { nombre: 'Rosa Cliente', email: 'rosa@vetsaas.test', telefono: '999111222' }),
  });
  return { ...r, onCerrar, onEnviada };
}

const dialogo = () => screen.getByRole('dialog', { name: 'Quiero adoptar a Rocky' });
const mensaje = () => screen.getByLabelText(/¿Por qué quieres adoptar\?/);
const telefono = () => screen.getByLabelText('Teléfono de contacto');
const confirmacion = () => screen.getByRole('dialog', { name: 'Enviar tu solicitud por Rocky' });

beforeEach(() => {
  vi.mocked(crearSolicitudAdopcion).mockReset().mockResolvedValue(solicitud('s1'));
});

describe('validarSolicitud', () => {
  it('mensaje vacío, corto o largo y teléfono inválido', () => {
    expect(validarSolicitud({ mensaje: '', telefono: '' }).mensaje).toMatch(/Cuéntale a la clínica/);
    expect(validarSolicitud({ mensaje: 'corto', telefono: '' }).mensaje).toMatch(/al menos 10/);
    expect(validarSolicitud({ mensaje: 'x'.repeat(1001), telefono: '' }).mensaje).toMatch(/1000/);
    expect(validarSolicitud({ mensaje: MENSAJE, telefono: '12' }).telefonoContacto).toBeTruthy();
    expect(validarSolicitud({ mensaje: MENSAJE, telefono: 'abc-123456' }).telefonoContacto).toBeTruthy();
    expect(validarSolicitud({ mensaje: MENSAJE, telefono: '+51 (999) 111-222' })).toEqual({});
    expect(validarSolicitud({ mensaje: `  ${MENSAJE}  `, telefono: '   ' })).toEqual({});
  });
});

describe('SolicitudAdopcionForm', () => {
  it('cerrado no pinta nada', () => {
    renderConProviders(<SolicitudAdopcionForm abierto={false} mascota={MASCOTA} onCerrar={vi.fn()} />, { usuario: usuarioDePrueba('CLIENTE') });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('abierto explica para qué se usan los datos y cuenta los caracteres', async () => {
    const { user } = montar();
    expect(dialogo()).toBeInTheDocument();
    expect(screen.getByText(/Usaremos tus datos solo para que la clínica te contacte/)).toBeInTheDocument();
    await user.type(mensaje(), 'Hola');
    expect(screen.getByText('4/1000')).toBeInTheDocument();
  });

  it('valida antes de pedir confirmación (no llama al servidor)', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByText(/Cuéntale a la clínica/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Enviar tu solicitud por Rocky' })).not.toBeInTheDocument();
    expect(crearSolicitudAdopcion).not.toHaveBeenCalled();
  });

  it('pide confirmación con el resumen (correo y teléfono enmascarados) y «Volver» no envía', async () => {
    const { user } = montar();
    await user.type(mensaje(), MENSAJE);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    const c = confirmacion();
    expect(within(c).getByText('Rocky')).toBeInTheDocument();
    expect(within(c).getByText('Rosa Cliente')).toBeInTheDocument();
    expect(within(c).queryByText('rosa@vetsaas.test')).not.toBeInTheDocument();
    expect(within(c).queryByText('999111222')).not.toBeInTheDocument();
    expect(within(c).getByText(/solo para contactarte sobre esta adopción/)).toBeInTheDocument();

    await user.click(within(c).getByRole('button', { name: 'Volver' }));
    expect(crearSolicitudAdopcion).not.toHaveBeenCalled();
  });

  it('al confirmar envía mensaje (recortado) y teléfono, y muestra el éxito con enlace a «Mis solicitudes»', async () => {
    const { user, onEnviada } = montar();
    await user.type(mensaje(), `  ${MENSAJE}  `);
    await user.type(telefono(), '999 000 111');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar solicitud' }));

    await waitFor(() => expect(crearSolicitudAdopcion).toHaveBeenCalledWith('m1', { mensaje: MENSAJE, telefonoContacto: '999 000 111' }));
    expect(await screen.findByText('¡Solicitud enviada!')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mis solicitudes' })).toHaveAttribute('href', '/cuenta/adopciones');
    expect(onEnviada).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }));
  });

  it('sin teléfono no envía el campo', async () => {
    const { user } = montar();
    await user.type(mensaje(), MENSAJE);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar solicitud' }));
    await waitFor(() => expect(crearSolicitudAdopcion).toHaveBeenCalledWith('m1', { mensaje: MENSAJE }));
  });

  it('una solicitud duplicada se explica y el formulario sigue abierto', async () => {
    vi.mocked(crearSolicitudAdopcion).mockRejectedValue(errorApi(409, 'SOLICITUD_ADOPCION_DUPLICADA', 'Duplicada'));
    const { user } = montar();
    await user.type(mensaje(), MENSAJE);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText(/Ya tienes una solicitud pendiente para esta mascota/)).toBeInTheDocument();
    expect(dialogo()).toBeInTheDocument();
  });

  it('una mascota ya adoptada (409) se avisa', async () => {
    vi.mocked(crearSolicitudAdopcion).mockRejectedValue(errorApi(409, 'MASCOTA_NO_DISPONIBLE', 'Adoptada'));
    const { user } = montar();
    await user.type(mensaje(), MENSAJE);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText(/ya fue adoptada/)).toBeInTheDocument();
  });

  it('un error de validación del servidor sale bajo el campo', async () => {
    vi.mocked(crearSolicitudAdopcion).mockRejectedValue({
      response: { status: 400, data: { success: false, message: 'Datos inválidos', error: { code: 'VALIDATION_ERROR', details: [{ campo: 'telefonoContacto', mensaje: 'Teléfono no válido' }] } } },
    });
    const { user } = montar();
    await user.type(mensaje(), MENSAJE);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(within(confirmacion()).getByRole('button', { name: 'Enviar solicitud' }));
    expect(await screen.findByText('Teléfono no válido')).toBeInTheDocument();
  });

  it('«Cancelar» cierra sin enviar', async () => {
    const { user, onCerrar } = montar();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCerrar).toHaveBeenCalled();
    expect(crearSolicitudAdopcion).not.toHaveBeenCalled();
  });
});
