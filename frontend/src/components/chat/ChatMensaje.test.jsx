import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ChatMensaje from './ChatMensaje';

function montar(mensaje, props = {}) {
  return render(
    <MemoryRouter future={{ v7_startTransition: false, v7_relativeSplatPath: true }}>
      <ChatMensaje mensaje={mensaje} {...props} />
    </MemoryRouter>,
  );
}

describe('ChatMensaje: burbujas por autor', () => {
  it('usuario: a la derecha, con el color primario de la marca', () => {
    const { container } = montar({ id: '1', autor: 'usuario', texto: 'hola' });
    expect(container.firstChild.className).toContain('items-end');
    expect(screen.getByText('hola').parentElement.className).toContain('bg-primary');
    expect(screen.getByText('hola').parentElement.className).toContain('text-primary-foreground');
  });

  it('bot: a la izquierda y neutro', () => {
    const { container } = montar({ id: '2', autor: 'bot', texto: 'Hola, soy el asistente' });
    expect(container.firstChild.className).toContain('items-start');
    const burbuja = screen.getByText('Hola, soy el asistente').parentElement;
    expect(burbuja.className).toContain('bg-gray-100');
    expect(burbuja.className).not.toContain('bg-primary');
  });

  it('sistema: aspecto de aviso', () => {
    montar({ id: '3', autor: 'sistema', texto: 'Algo falló', error: { code: 'ERROR_INTERNO', reintentable: false } });
    const burbuja = screen.getByText('Algo falló').parentElement;
    expect(burbuja.className).toContain('bg-amber-50');
    expect(burbuja.className).toContain('border-amber-300');
  });

  it('un autor desconocido se trata como bot', () => {
    const { container } = montar({ id: '4', autor: 'otro', texto: 'x' });
    expect(container.firstChild).toHaveAttribute('data-autor', 'bot');
  });

  it('cada burbuja anuncia su autor a los lectores de pantalla', () => {
    const { container } = montar({ id: '5', autor: 'bot', texto: 'Respuesta' });
    expect(container.querySelector('.sr-only')).toHaveTextContent('Asistente:');
  });
});

describe('ChatMensaje: el texto es siempre texto plano', () => {
  it('usa <p> con whitespace-pre-line y break-words', () => {
    montar({ id: '1', autor: 'bot', texto: 'línea 1\nlínea 2' });
    const p = screen.getByText(/línea 1/);
    expect(p.tagName).toBe('P');
    expect(p.className).toContain('whitespace-pre-line');
    expect(p.className).toContain('break-words');
    expect(p.textContent).toBe('línea 1\nlínea 2');
  });

  it.each(['<b>x</b>', '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '&lt;b&gt;', '{{7*7}} ${process.env}'])(
    '%s se muestra literal',
    (texto) => {
      const { container } = montar({ id: '1', autor: 'bot', texto });
      expect(screen.getByText(texto, { exact: true })).toBeInTheDocument();
      expect(container.querySelector('b, script, img')).toBeNull();
    },
  );
});

describe('ChatMensaje: acciones', () => {
  it('solo las rutas internas seguras se convierten en enlaces', () => {
    montar({
      id: '1',
      autor: 'bot',
      texto: 'Opciones',
      acciones: [
        { etiqueta: 'Mis citas', ruta: '/cuenta/citas' },
        { etiqueta: 'Inicio', ruta: '/' },
        { etiqueta: 'Externa', ruta: 'http://evil.com' },
        { etiqueta: 'Protocolo', ruta: '//evil.com' },
        { etiqueta: 'Script', ruta: 'javascript:alert(1)' },
        { etiqueta: 'Con query', ruta: '/cuenta/citas?x=1' },
        { etiqueta: 'Sin ruta' },
        { ruta: '/cuenta/mascotas' },
      ],
    });
    const enlaces = screen.getAllByRole('link');
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual(['/cuenta/citas', '/']);
    expect(screen.queryByText('Externa')).not.toBeInTheDocument();
    expect(screen.queryByText('Sin ruta')).not.toBeInTheDocument();
  });

  it('sin acciones (o con un valor inválido) no hay enlaces', () => {
    montar({ id: '1', autor: 'bot', texto: 'a', acciones: 'no-es-un-arreglo' });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('pulsar una acción llama a onAccion', async () => {
    const onAccion = vi.fn();
    montar({ id: '1', autor: 'bot', texto: 'a', acciones: [{ etiqueta: 'Ir', ruta: '/cuenta/citas' }] }, { onAccion });
    await userEvent.click(screen.getByRole('link', { name: 'Ir' }));
    expect(onAccion).toHaveBeenCalledTimes(1);
  });
});

describe('ChatMensaje: reintentar', () => {
  const sistema = { id: '1', autor: 'sistema', texto: 'Se agotó el tiempo', error: { code: 'TIMEOUT', reintentable: true } };

  it('un aviso de sistema reintentable muestra «Reintentar» y lo llama', async () => {
    const onReintentar = vi.fn();
    montar(sistema, { reintentable: true, onReintentar });
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledTimes(1);
  });

  it('sin `reintentable` no hay botón', () => {
    montar(sistema);
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });

  it('solo los mensajes de sistema llevan el botón', () => {
    montar({ id: '2', autor: 'bot', texto: 'hola' }, { reintentable: true });
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
  });
});
