import { screen, within } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { Route, Routes } from 'react-router-dom';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../../services/api';
import { respuestaDePrueba } from '../../test/socketFalso';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import AuthLayout from '../../layouts/AuthLayout';
import PublicLayout from '../../layouts/PublicLayout';
import SuperAdminLayout from '../../layouts/SuperAdminLayout';
import ChatWidget from './ChatWidget';

vi.mock('socket.io-client', async () => {
  const { crearIoFalso } = await import('../../test/socketFalso');
  return { io: crearIoFalso() };
});

let mock;
const matchMediaOriginal = window.matchMedia;

beforeEach(() => {
  io.reiniciar();
  mock = new MockAdapter(api);
});

afterEach(() => {
  mock.restore();
  window.matchMedia = matchMediaOriginal;
});

const CLIENTE = usuarioDePrueba('CLIENTE');

function montar({ usuario = CLIENTE, clinicaSlug, hijos } = {}) {
  return renderConProviders(
    <Routes>
      <Route
        path="*"
        element={
          <>
            <ChatWidget clinicaSlug={clinicaSlug} />
            {hijos}
          </>
        }
      />
    </Routes>,
    { usuario },
  );
}

const botonToggle = () => screen.getByRole('button', { name: /^(Abrir|Cerrar) asistente$/ });
const campo = () => screen.getByRole('textbox', { name: 'Escribe tu mensaje' });
const botonEnviar = () => screen.getByRole('button', { name: 'Enviar mensaje' });

async function abrir(opciones) {
  const m = montar(opciones);
  await m.user.click(screen.getByRole('button', { name: 'Abrir asistente' }));
  return { ...m, socket: io.ultimoSocket() };
}

/** Abre, conecta y recibe la bienvenida. */
async function abrirConectado({ bienvenida, ...opciones } = {}) {
  const m = await abrir(opciones);
  m.socket.simularConexion();
  m.socket.simularBienvenida(bienvenida);
  return m;
}

const log = () => screen.getByRole('log');

describe('ChatWidget: visibilidad y botón flotante', () => {
  it('no renderiza nada sin usuario', () => {
    const { container } = montar({ usuario: null });
    expect(screen.queryByRole('button', { name: /asistente/i })).not.toBeInTheDocument();
    expect(container.querySelector('button')).toBeNull();
    expect(io).not.toHaveBeenCalled();
  });

  it('cerrado: botón accesible, con las clases del plan, y sin panel', () => {
    montar();
    const boton = screen.getByRole('button', { name: 'Abrir asistente' });
    expect(boton).toHaveAttribute('aria-expanded', 'false');
    expect(boton).toHaveAttribute('aria-controls');
    for (const clase of ['fixed', 'right-4', 'bottom-20', 'md:bottom-6', 'md:right-6', 'z-40', 'bg-primary', 'text-primary-foreground', 'min-h-[44px]']) {
      expect(boton.className).toContain(clase);
    }
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('la conexión es perezosa: no abre el socket hasta abrir el panel, y solo una vez', async () => {
    const { user } = montar({ clinicaSlug: 'patitas-felices' });
    expect(io).not.toHaveBeenCalled();

    await user.click(botonToggle());
    expect(io).toHaveBeenCalledTimes(1);
    expect(io.ultimoSocket().opciones.auth).toEqual({ token: 'token-de-prueba', clinicaSlug: 'patitas-felices' });
    expect(io.ultimoSocket().url).toMatch(/\/chat$/);

    await user.click(botonToggle()); // cierra
    await user.click(botonToggle()); // vuelve a abrir
    expect(io).toHaveBeenCalledTimes(1);
  });
});

describe('ChatWidget: panel, foco y teclado', () => {
  it('al abrir muestra un diálogo con nombre accesible y enfoca el campo de texto', async () => {
    await abrir();
    const dialogo = screen.getByRole('dialog', { name: 'Asistente de Clinipet' });
    expect(dialogo.className).toContain('fixed');
    expect(dialogo.className).toContain('inset-0');
    expect(dialogo.className).toContain('sm:h-[32rem]');
    expect(dialogo.className).toContain('sm:w-96');
    expect(dialogo.className).toContain('sm:rounded-2xl');
    expect(dialogo.id).toBe(botonToggle().getAttribute('aria-controls'));
    expect(campo()).toHaveFocus();
    expect(botonToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(botonToggle()).toHaveAccessibleName('Cerrar asistente');
  });

  it('Esc cierra el panel y devuelve el foco al botón', async () => {
    const { user } = await abrir();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir asistente' })).toHaveFocus();
  });

  it('el botón de cerrar del panel y el propio botón flotante también cierran y devuelven el foco', async () => {
    const { user } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Cerrar chat' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(botonToggle()).toHaveFocus();

    await user.click(botonToggle());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(botonToggle());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(botonToggle()).toHaveFocus();
  });

  it('conserva el borrador al cerrar y volver a abrir', async () => {
    const { user } = await abrir();
    await user.type(campo(), 'borrador');
    await user.keyboard('{Escape}');
    await user.click(botonToggle());
    expect(campo()).toHaveValue('borrador');
  });

  it('la lista de mensajes es un log con aria-live="polite"', async () => {
    await abrir();
    expect(log()).toHaveAttribute('aria-live', 'polite');
  });

  it('el pie con el descargo siempre está visible', async () => {
    const { socket } = await abrir();
    const descargo = 'Asistente automático: no sustituye una consulta veterinaria';
    expect(screen.getByText(descargo)).toBeVisible();
    socket.simularConexion();
    socket.simularBienvenida();
    expect(screen.getByText(descargo)).toBeInTheDocument();
    socket.simularReconnectFailed();
    expect(screen.getByText(descargo)).toBeInTheDocument();
  });

  it('baja al último mensaje al llegar mensajes nuevos', async () => {
    const alto = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(640);
    const { socket } = await abrir();
    socket.simularConexion();
    socket.simularBienvenida();
    expect(log().scrollTop).toBe(640);
    alto.mockRestore();
  });
});

describe('ChatWidget: bienvenida, sugerencias y envío', () => {
  it('muestra la bienvenida y sus sugerencias como botones que envían el texto', async () => {
    const { user, socket } = await abrirConectado({
      bienvenida: respuestaDePrueba({
        intencion: 'bienvenida',
        texto: '¡Hola! ¿En qué te ayudo?',
        sugerencias: ['¿Qué servicios ofrecen?', '¿Cómo reservo una cita?'],
      }),
    });
    expect(within(log()).getByText('¡Hola! ¿En qué te ayudo?')).toBeInTheDocument();

    const grupo = screen.getByRole('group', { name: 'Sugerencias' });
    const chips = within(grupo).getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual(['¿Qué servicios ofrecen?', '¿Cómo reservo una cita?']);

    await user.click(chips[0]);
    expect(socket.mensajesEnviados()).toEqual([expect.objectContaining({ texto: '¿Qué servicios ofrecen?' })]);
    expect(within(log()).getByText('¿Qué servicios ofrecen?')).toBeInTheDocument();
  });

  it('con una clínica, el mensaje viaja con su clinicaSlug', async () => {
    const { user, socket } = await abrirConectado({ clinicaSlug: 'patitas-felices' });
    await user.type(campo(), 'hola');
    await user.keyboard('{Enter}');
    expect(socket.mensajesEnviados()).toEqual([expect.objectContaining({ texto: 'hola', clinicaSlug: 'patitas-felices' })]);
  });

  it('Enter envía, limpia el campo y deshabilita el envío mientras espera la respuesta', async () => {
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'mis mascotas');
    expect(botonEnviar()).toBeEnabled();
    await user.keyboard('{Enter}');

    expect(socket.mensajesEnviados()).toHaveLength(1);
    expect(campo()).toHaveValue('');
    expect(botonEnviar()).toBeDisabled();

    socket.simularAckOk({ texto: 'Tienes a Firulais.' });
    expect(within(log()).getByText('Tienes a Firulais.')).toBeInTheDocument();
  });

  it('Shift+Enter inserta un salto de línea y no envía', async () => {
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'línea 1{Shift>}{Enter}{/Shift}línea 2');
    expect(campo()).toHaveValue('línea 1\nlínea 2');
    expect(socket.mensajesEnviados()).toHaveLength(0);
  });

  it('el botón de enviar envía por el formulario y se deshabilita si el campo está vacío o solo tiene espacios', async () => {
    const { user, socket } = await abrirConectado();
    expect(botonEnviar()).toBeDisabled();
    await user.type(campo(), '   ');
    expect(botonEnviar()).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(socket.mensajesEnviados()).toHaveLength(0);

    await user.type(campo(), 'hola');
    await user.click(botonEnviar());
    expect(socket.mensajesEnviados()).toEqual([expect.objectContaining({ texto: 'hola' })]);
  });

  it('con un mensaje en vuelo, Enter no envía otro y conserva el texto', async () => {
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'uno');
    await user.keyboard('{Enter}');
    await user.type(campo(), 'dos');
    await user.keyboard('{Enter}');
    expect(socket.mensajesEnviados()).toHaveLength(1);
    expect(campo()).toHaveValue('dos');
  });

  it('el campo admite 500 caracteres como máximo y el contador lo refleja', async () => {
    const { user } = await abrir();
    expect(campo()).toHaveAttribute('maxlength', '500');
    expect(screen.getByText('0/500')).toBeInTheDocument();

    await user.type(campo(), 'abc');
    expect(screen.getByText('3/500')).toBeInTheDocument();

    await user.clear(campo());
    await user.click(campo());
    await user.paste('a'.repeat(501));
    expect(campo().value).toHaveLength(500);
    expect(screen.getByText('500/500')).toBeInTheDocument();
    expect(campo()).toHaveAccessibleDescription('500/500');
  });

  it('las sugerencias se deshabilitan mientras hay un mensaje en vuelo', async () => {
    const { user, socket } = await abrirConectado({
      bienvenida: respuestaDePrueba({ intencion: 'bienvenida', texto: 'Hola', sugerencias: ['Opción A'] }),
    });
    await user.click(screen.getByRole('button', { name: 'Opción A' }));
    expect(screen.getByRole('button', { name: 'Opción A' })).toBeDisabled();
    socket.simularAckOk({ texto: 'Listo', sugerencias: ['Opción B'] });
    expect(screen.queryByRole('button', { name: 'Opción A' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opción B' })).toBeEnabled();
  });

  it('muestra «El asistente está escribiendo…» mientras el servidor procesa', async () => {
    const { socket } = await abrirConectado();
    expect(screen.queryByText('El asistente está escribiendo…')).not.toBeInTheDocument();
    socket.simularEscribiendo(true);
    expect(within(log()).getByText('El asistente está escribiendo…')).toBeInTheDocument();
    socket.simularEscribiendo(false);
    expect(screen.queryByText('El asistente está escribiendo…')).not.toBeInTheDocument();
  });
});

describe('ChatWidget: contenido del bot (seguridad)', () => {
  it('ruta interna → enlace; externa, protocolo-relativa y javascript: → sin enlace', async () => {
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'ayuda');
    await user.keyboard('{Enter}');
    socket.simularAckOk({
      texto: 'Opciones',
      acciones: [
        { etiqueta: 'Reservar', ruta: '/c/patitas-felices/reservar' },
        { etiqueta: 'Externa', ruta: 'https://evil.example.com' },
        { etiqueta: 'Relativa al protocolo', ruta: '//evil.example.com' },
        { etiqueta: 'Script', ruta: 'javascript:alert(1)' },
      ],
    });

    const enlaces = within(log()).getAllByRole('link');
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]).toHaveTextContent('Reservar');
    expect(enlaces[0]).toHaveAttribute('href', '/c/patitas-felices/reservar');
    expect(screen.queryByText('Externa')).not.toBeInTheDocument();
    expect(screen.queryByText('Script')).not.toBeInTheDocument();
  });

  it('HTML y <script> del bot se pintan como texto literal, nunca como elementos', async () => {
    const { user, socket, container } = await abrirConectado();
    await user.type(campo(), '<i>hola</i>');
    await user.keyboard('{Enter}');
    socket.simularAckOk({ texto: '<b>x</b> <script>window.pwned = true</script> <img src=x onerror="window.pwned=true">' });

    expect(within(log()).getByText('<b>x</b> <script>window.pwned = true</script> <img src=x onerror="window.pwned=true">')).toBeInTheDocument();
    expect(within(log()).getByText('<i>hola</i>')).toBeInTheDocument(); // el texto del usuario, igual
    expect(log().querySelector('b, i, script, img')).toBeNull();
    expect(container.ownerDocument.querySelector('script')).toBeNull();
    expect(window.pwned).toBeUndefined();
  });

  it('en móvil, pulsar una acción navega y cierra el panel', async () => {
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'reservar');
    await user.keyboard('{Enter}');
    socket.simularAckOk({ texto: 'Pasos', acciones: [{ etiqueta: 'Reservar', ruta: '/c/patitas-felices/reservar' }] });

    await user.click(screen.getByRole('link', { name: 'Reservar' }));

    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/c/patitas-felices/reservar');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('en escritorio (≥ sm), pulsar una acción navega y mantiene el panel abierto', async () => {
    window.matchMedia = (consulta) => ({ matches: true, media: consulta, addEventListener: () => {}, removeEventListener: () => {} });
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'reservar');
    await user.keyboard('{Enter}');
    socket.simularAckOk({ texto: 'Pasos', acciones: [{ etiqueta: 'Mis citas', ruta: '/cuenta/citas' }] });

    await user.click(screen.getByRole('link', { name: 'Mis citas' }));

    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/citas');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('ChatWidget: estados de conexión', () => {
  const insignia = () => screen.getByRole('status');

  it('muestra una insignia legible para cada estado', async () => {
    const { socket } = await abrir();
    expect(insignia()).toHaveTextContent('Conectando…');
    expect(insignia()).toHaveAttribute('data-estado', 'conectando');

    socket.simularConexion();
    expect(insignia()).toHaveTextContent('Conectado');

    socket.simularDesconexion('transport close');
    expect(insignia()).toHaveTextContent('Reconectando…');

    socket.simularReconnectFailed();
    expect(insignia()).toHaveTextContent('Modo de respaldo');
    expect(insignia()).toHaveAttribute('title', expect.stringContaining('Sin conexión en tiempo real'));
  });

  it('sin conexión: insignia y botón «Reconectar», que reabre el socket', async () => {
    const { user, socket } = await abrir();
    socket.simularConexion();
    expect(screen.queryByRole('button', { name: 'Reconectar' })).not.toBeInTheDocument();

    socket.simularDesconexion('io server disconnect');
    expect(insignia()).toHaveTextContent('Sin conexión');
    expect(io).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Reconectar' }));
    expect(io).toHaveBeenCalledTimes(2);
    expect(insignia()).toHaveTextContent('Conectando…');
    expect(screen.queryByRole('button', { name: 'Reconectar' })).not.toBeInTheDocument();
  });

  it('en modo de respaldo se puede volver a intentar la conexión en tiempo real', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: respuestaDePrueba({ intencion: 'bienvenida', texto: 'Bienvenida REST' }) });
    const { user, socket } = await abrir();
    socket.simularReconnectFailed();
    expect(insignia()).toHaveTextContent('Modo de respaldo');

    await user.click(screen.getByRole('button', { name: 'Reconectar' }));
    expect(io).toHaveBeenCalledTimes(2);
  });

  it('respaldo REST: la bienvenida y las respuestas se ven igual que por el socket', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, {
      success: true,
      data: respuestaDePrueba({ intencion: 'bienvenida', texto: 'Bienvenida REST', sugerencias: ['Mis mascotas'] }),
    });
    mock.onPost('/chatbot/mensajes').reply(200, { success: true, data: respuestaDePrueba({ texto: 'Respuesta REST' }) });

    const { user, socket } = await abrir();
    socket.simularReconnectFailed();

    expect(await within(log()).findByText('Bienvenida REST')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Modo de respaldo');

    await user.click(screen.getByRole('button', { name: 'Mis mascotas' }));
    expect(await within(log()).findByText('Respuesta REST')).toBeInTheDocument();
    expect(socket.mensajesEnviados()).toHaveLength(0);
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ texto: 'Mis mascotas' });
  });
});

describe('ChatWidget: errores y reintento', () => {
  it('un timeout muestra un aviso con «Reintentar», que reenvía el mismo mensaje', async () => {
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'hola');
    await user.keyboard('{Enter}');
    socket.simularTimeoutAck();

    expect(within(log()).getByText('El asistente tardó demasiado en responder.')).toBeInTheDocument();
    const reintentar = screen.getByRole('button', { name: 'Reintentar' });

    await user.click(reintentar);
    const enviados = socket.mensajesEnviados();
    expect(enviados).toHaveLength(2);
    expect(enviados[1].id).toBe(enviados[0].id);
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();

    socket.simularAckOk({ texto: 'Ya estoy aquí' });
    expect(within(log()).getByText('Ya estoy aquí')).toBeInTheDocument();
  });

  it('un error no reintentable (429) muestra el aviso con la espera y sin botón «Reintentar»', async () => {
    const { user, socket } = await abrirConectado();
    await user.type(campo(), 'hola');
    await user.keyboard('{Enter}');
    socket.simularAckError('DEMASIADOS_MENSAJES', { details: { reintentarEnSeg: 30 } });

    expect(within(log()).getByText(/demasiados mensajes seguidos.*30 segundos/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    expect(botonEnviar()).toBeDisabled(); // el campo está vacío
  });
});

describe('ChatWidget: no se monta en los layouts de SuperAdmin, autenticación y públicos', () => {
  it.each([
    ['SuperAdminLayout', SuperAdminLayout, 'SUPER_ADMIN'],
    ['AuthLayout', AuthLayout, 'CLIENTE'],
    ['PublicLayout', PublicLayout, 'CLIENTE'],
  ])('%s no tiene el asistente aunque haya sesión', async (_nombre, Layout, rol) => {
    renderConProviders(
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<h1>Página</h1>} />
        </Route>
      </Routes>,
      { usuario: usuarioDePrueba(rol) },
    );
    await screen.findByRole('heading', { name: 'Página' });
    expect(screen.queryByRole('button', { name: /asistente/i })).not.toBeInTheDocument();
    expect(io).not.toHaveBeenCalled();
  });
});
