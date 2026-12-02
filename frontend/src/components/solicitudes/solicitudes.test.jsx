import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rechazarSolicitud } from '../../services/citaService';
import { renderConProviders } from '../../test/utils';
import { AnuncioSolicitudes, InsigniaSolicitudes, etiquetaSolicitudes } from './Insignia';
import RechazoDialog from './RechazoDialog';
import SolicitudItem from './SolicitudItem';
import { describirErrorAceptar, describirErrorRechazo } from './mensajes';

vi.mock('../../services/citaService');

const AHORA = new Date('2026-11-18T15:00:00.000Z');

const solicitud = (extras = {}) => ({
  id: 's1',
  estado: 'PENDIENTE',
  modalidad: 'PRESENCIAL',
  fechaHora: '2026-11-20T15:00:00.000Z',
  motivo: 'Vacuna anual',
  servicio: { id: 'sv', nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  veterinario: { id: 'v1', nombre: 'Dra. Ríos' },
  cliente: { nombre: 'María Quispe', emailEnmascarado: 'm***@vetsaas.test' },
  leida: false,
  enConflicto: false,
  vencida: false,
  ...extras,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SolicitudItem', () => {
  const montar = (props = {}, extras = {}) => {
    const acciones = { onAbrir: vi.fn(), onAceptar: vi.fn(), onRechazar: vi.fn() };
    const utils = renderConProviders(
      <ul>
        <SolicitudItem solicitud={solicitud(extras)} {...acciones} {...props} />
      </ul>,
    );
    return { ...utils, ...acciones };
  };
  const cabecera = () => screen.getByRole('button', { name: /^Firulais/ });

  it('está plegada al inicio (aria-expanded=false) y el detalle no se pinta', () => {
    montar();
    expect(cabecera()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Vacuna anual')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Aceptar solicitud de/ })).not.toBeInTheDocument();
  });

  it('abrirla llama a onAbrir una vez por apertura; plegarla no', async () => {
    const { user, onAbrir } = montar();
    await user.click(cabecera());
    expect(onAbrir).toHaveBeenCalledTimes(1);
    expect(onAbrir).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }));
    expect(cabecera()).toHaveAttribute('aria-expanded', 'true');

    await user.click(cabecera());
    expect(onAbrir).toHaveBeenCalledTimes(1);
    expect(cabecera()).toHaveAttribute('aria-expanded', 'false');
  });

  it('se abre y pliega con el teclado (Enter y Espacio)', async () => {
    const { user } = montar();
    cabecera().focus();
    await user.keyboard('{Enter}');
    expect(cabecera()).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(cabecera()).toHaveAttribute('aria-expanded', 'false');
  });

  it('Aceptar y Rechazar llaman a sus manejadores con la solicitud, con nombre accesible único', async () => {
    const { user, onAceptar, onRechazar } = montar();
    await user.click(cabecera());

    await user.click(screen.getByRole('button', { name: 'Aceptar solicitud de Firulais' }));
    await user.click(screen.getByRole('button', { name: 'Rechazar solicitud de Firulais' }));
    expect(onAceptar).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }));
    expect(onRechazar).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }));
  });

  it('con `ocupada` los botones quedan deshabilitados', async () => {
    const { user } = montar({ ocupada: true });
    await user.click(cabecera());
    expect(screen.getByRole('button', { name: 'Aceptar solicitud de Firulais' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rechazar solicitud de Firulais' })).toBeDisabled();
  });

  it('una solicitud cuya hora ya pasó (aunque el servidor no la marque) no ofrece Aceptar', async () => {
    const { user } = montar({}, { fechaHora: '2026-11-18T14:00:00.000Z', vencida: false });
    expect(screen.getByText('Vencida')).toBeInTheDocument();
    await user.click(cabecera());
    expect(screen.queryByRole('button', { name: /Aceptar solicitud de/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rechazar solicitud de Firulais' })).toBeInTheDocument();
  });

  it('tolera datos incompletos (sin cliente, motivo ni veterinario)', async () => {
    const { user } = montar({}, { cliente: undefined, motivo: null, veterinario: null, mascota: { id: 'm', nombre: 'Firulais' } });
    await user.click(cabecera());
    expect(screen.getByText('No indicó un motivo.')).toBeInTheDocument();
    expect(screen.getByText('Sin asignar')).toBeInTheDocument();
  });
});

describe('RechazoDialog', () => {
  beforeEach(() => {
    vi.mocked(rechazarSolicitud).mockReset();
  });

  it('sin cita no pinta nada', () => {
    renderConProviders(<RechazoDialog cita={null} onCerrar={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('describe la solicitud que se rechaza y enfoca el motivo al abrir', () => {
    renderConProviders(<RechazoDialog cita={solicitud()} onCerrar={vi.fn()} />);
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar solicitud' });
    expect(dialogo).toHaveAccessibleDescription(/Firulais · Consulta general · 20 nov 2026, 10:00/);
    expect(within(dialogo).getByLabelText(/Motivo del rechazo/)).toHaveFocus();
  });

  it('mientras se envía no se puede cerrar ni reenviar', async () => {
    let resolver;
    vi.mocked(rechazarSolicitud).mockReturnValue(new Promise((resolve) => (resolver = resolve)));
    const onCerrar = vi.fn();
    const onRechazada = vi.fn();
    const { user } = renderConProviders(<RechazoDialog cita={solicitud()} onCerrar={onCerrar} onRechazada={onRechazada} />);

    await user.type(screen.getByLabelText(/Motivo del rechazo/), 'Sin cupo ese día');
    await user.click(screen.getByRole('button', { name: 'Rechazar solicitud' }));

    expect(screen.getByRole('button', { name: 'Volver' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onCerrar).not.toHaveBeenCalled();
    expect(rechazarSolicitud).toHaveBeenCalledTimes(1);

    resolver({ id: 's1', estado: 'RECHAZADA' });
    await waitFor(() => expect(onRechazada).toHaveBeenCalledWith({ id: 's1', estado: 'RECHAZADA' }));
  });

  it('un error del servidor se puede reintentar sin perder el texto', async () => {
    vi.mocked(rechazarSolicitud)
      .mockRejectedValueOnce({ response: { status: 500, data: { message: 'Fallo del servidor', error: { code: 'ERROR_INTERNO' } } } })
      .mockResolvedValueOnce({ id: 's1', estado: 'RECHAZADA' });
    const onRechazada = vi.fn();
    const onDesactualizada = vi.fn();
    const { user } = renderConProviders(
      <RechazoDialog cita={solicitud()} onCerrar={vi.fn()} onRechazada={onRechazada} onDesactualizada={onDesactualizada} />,
    );

    await user.type(screen.getByLabelText(/Motivo del rechazo/), 'Sin cupo ese día');
    await user.click(screen.getByRole('button', { name: 'Rechazar solicitud' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor');
    expect(onDesactualizada).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Motivo del rechazo/)).toHaveValue('Sin cupo ese día');

    await user.click(screen.getByRole('button', { name: 'Rechazar solicitud' }));
    await waitFor(() => expect(onRechazada).toHaveBeenCalled());
  });

  it('con 500 caracteres el contador llega a 500/500 y no admite más', async () => {
    const { user } = renderConProviders(<RechazoDialog cita={solicitud()} onCerrar={vi.fn()} />);
    const campo = screen.getByLabelText(/Motivo del rechazo/);
    await user.click(campo);
    await user.paste('a'.repeat(520));
    expect(campo).toHaveValue('a'.repeat(500));
    expect(screen.getByText('500/500')).toBeInTheDocument();
  });
});

describe('mensajes de error de aceptar y rechazar', () => {
  it.each([
    [{ codigo: 'HORARIO_NO_DISPONIBLE', status: 409 }, 'aviso', /horario ya está ocupado/, true],
    [{ status: 409 }, 'aviso', /horario ya está ocupado/, true],
    [{ codigo: 'CONFLICTO_ESTADO', status: 409 }, 'aviso', /La solicitud cambió/, true],
    [{ codigo: 'SOLICITUD_VENCIDA', status: 422 }, 'aviso', /ya pasó/, true],
    [{ codigo: 'VETERINARIO_INVALIDO', status: 422 }, 'error', /ya no está activo/, true],
    [{ status: 404 }, 'aviso', /ya no existe/, true],
    [{ codigo: 'X', status: 500, mensaje: 'Fallo' }, 'error', /Fallo/, false],
    [{ codigo: 'X', status: 500 }, 'error', /No se pudo aceptar/, false],
    [undefined, 'error', /No se pudo aceptar/, false],
  ])('aceptar %j', (error, tipo, texto, recargar) => {
    const info = describirErrorAceptar(error);
    expect(info.tipo).toBe(tipo);
    expect(info.texto).toMatch(texto);
    expect(info.recargar).toBe(recargar);
  });

  it.each([
    [{ codigo: 'CONFLICTO_ESTADO', status: 409 }, 'aviso', /ya fue respondida/, true],
    [{ codigo: 'TRANSICION_INVALIDA', status: 422 }, 'aviso', /ya fue respondida/, true],
    [{ status: 404 }, 'aviso', /ya no existe/, true],
    [{ status: 500, mensaje: 'Fallo' }, 'error', /Fallo/, false],
    [undefined, 'error', /No se pudo rechazar/, false],
  ])('rechazar %j', (error, tipo, texto, recargar) => {
    const info = describirErrorRechazo(error);
    expect(info.tipo).toBe(tipo);
    expect(info.texto).toMatch(texto);
    expect(info.recargar).toBe(recargar);
  });
});

describe('Insignia (sin proveedor)', () => {
  it('etiquetaSolicitudes dice cuántas hay sin leer solo cuando hay alguna', () => {
    expect(etiquetaSolicitudes(0)).toBe('Solicitudes');
    expect(etiquetaSolicitudes(1)).toBe('Solicitudes, 1 sin leer');
    expect(etiquetaSolicitudes(7)).toBe('Solicitudes, 7 sin leer');
  });

  it('sin SolicitudesProvider la insignia no se pinta y el anuncio queda vacío', () => {
    renderConProviders(
      <>
        <InsigniaSolicitudes />
        <AnuncioSolicitudes />
      </>,
    );
    expect(screen.queryByTestId('insignia-solicitudes')).not.toBeInTheDocument();
    expect(screen.getByTestId('anuncio-solicitudes')).toBeEmptyDOMElement();
  });
});
