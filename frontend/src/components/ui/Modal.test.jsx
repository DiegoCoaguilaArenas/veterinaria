import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import Modal from './Modal';

function Ejemplo({ onCerrar = () => {} }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button onClick={() => setAbierto(true)}>Abrir</button>
      <Modal
        abierto={abierto}
        titulo="Nueva mascota"
        onCerrar={() => {
          onCerrar();
          setAbierto(false);
        }}
        pie={<button>Guardar</button>}
      >
        <label>
          Nombre
          <input />
        </label>
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('cerrado no pinta nada', () => {
    render(<Modal abierto={false} titulo="Oculto" onCerrar={() => {}}>contenido</Modal>);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('abierto: role="dialog", aria-modal y nombre accesible = título', () => {
    render(<Modal abierto titulo="Nueva mascota" onCerrar={() => {}}>contenido</Modal>);
    const dialogo = screen.getByRole('dialog', { name: 'Nueva mascota' });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    expect(dialogo).toHaveTextContent('contenido');
  });

  it('enfoca el primer control del cuerpo al abrir y devuelve el foco al disparador al cerrar', async () => {
    const user = userEvent.setup();
    render(<Ejemplo />);
    const disparador = screen.getByRole('button', { name: 'Abrir' });

    await user.click(disparador);
    expect(screen.getByLabelText('Nombre')).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(disparador).toHaveFocus();
  });

  it('Esc llama a onCerrar', async () => {
    const user = userEvent.setup();
    const onCerrar = vi.fn();
    render(<Modal abierto titulo="T" onCerrar={onCerrar}><input aria-label="campo" /></Modal>);
    await user.keyboard('{Escape}');
    expect(onCerrar).toHaveBeenCalledTimes(1);
  });

  it('el botón X y el clic en el fondo cierran; el clic dentro no', async () => {
    const user = userEvent.setup();
    const onCerrar = vi.fn();
    render(<Modal abierto titulo="T" onCerrar={onCerrar}><p>dentro</p></Modal>);

    await user.click(screen.getByText('dentro'));
    expect(onCerrar).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onCerrar).toHaveBeenCalledTimes(1);

    const fondo = screen.getByRole('dialog').previousElementSibling;
    await user.pointer({ keys: '[MouseLeft]', target: fondo });
    expect(onCerrar).toHaveBeenCalledTimes(2);
  });

  it('cerrarAlClickFuera={false} ignora el clic en el fondo', async () => {
    const user = userEvent.setup();
    const onCerrar = vi.fn();
    render(<Modal abierto titulo="T" onCerrar={onCerrar} cerrarAlClickFuera={false}>x</Modal>);
    await user.pointer({ keys: '[MouseLeft]', target: screen.getByRole('dialog').previousElementSibling });
    expect(onCerrar).not.toHaveBeenCalled();
  });

  it('atrapa el foco: Tab desde el último control vuelve al primero y Shift+Tab al revés', async () => {
    const user = userEvent.setup();
    render(
      <Modal abierto titulo="T" onCerrar={() => {}} pie={<button>Último</button>}>
        <input aria-label="primero" />
      </Modal>,
    );
    const cerrar = screen.getByRole('button', { name: 'Cerrar' });
    const ultimo = screen.getByRole('button', { name: 'Último' });

    ultimo.focus();
    await user.tab();
    expect(cerrar).toHaveFocus(); // el primer elemento enfocable del diálogo es la X

    await user.tab({ shift: true });
    expect(ultimo).toHaveFocus();
  });

  it('bloquea el scroll del fondo mientras está abierto y lo libera al cerrar', () => {
    const { rerender } = render(<Modal abierto titulo="T" onCerrar={() => {}}>x</Modal>);
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<Modal abierto={false} titulo="T" onCerrar={() => {}}>x</Modal>);
    expect(document.body.style.overflow).toBe('');
  });

  it('con un diálogo dentro de otro, Esc solo cierra el de encima', async () => {
    const user = userEvent.setup();
    const cerrarExterno = vi.fn();
    const cerrarInterno = vi.fn();

    function Anidado() {
      const [interno, setInterno] = useState(false);
      return (
        <Modal abierto titulo="Externo" onCerrar={cerrarExterno}>
          <button onClick={() => setInterno(true)}>Abrir interno</button>
          <Modal
            abierto={interno}
            titulo="Interno"
            onCerrar={() => {
              cerrarInterno();
              setInterno(false);
            }}
          >
            <button>Dentro</button>
          </Modal>
        </Modal>
      );
    }

    render(<Anidado />);
    await user.click(screen.getByRole('button', { name: 'Abrir interno' }));
    expect(screen.getByRole('button', { name: 'Dentro' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(cerrarInterno).toHaveBeenCalledTimes(1);
    expect(cerrarExterno).not.toHaveBeenCalled();
    // El foco vuelve al botón del diálogo externo que abrió el interno.
    expect(screen.getByRole('button', { name: 'Abrir interno' })).toHaveFocus();
  });

  it('por defecto role="dialog"; con rol="alertdialog" lo cambia (sigue siendo modal)', () => {
    const { rerender } = render(<Modal abierto titulo="T" onCerrar={() => {}}>x</Modal>);
    expect(screen.getByRole('dialog', { name: 'T' })).toBeInTheDocument();

    rerender(<Modal abierto titulo="T" onCerrar={() => {}} rol="alertdialog">x</Modal>);
    expect(screen.getByRole('alertdialog', { name: 'T' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('descripcionId enlaza aria-describedby; sin él no se pone el atributo', () => {
    const { rerender } = render(<Modal abierto titulo="T" onCerrar={() => {}}>x</Modal>);
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-describedby');

    rerender(
      <Modal abierto titulo="T" onCerrar={() => {}} descripcionId="desc">
        <p id="desc">Detalle</p>
      </Modal>,
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', 'desc');
  });
});
