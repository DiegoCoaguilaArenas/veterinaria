import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useConfirmacion } from './useConfirmacion';

const OPCIONES = {
  titulo: 'Programar la cita',
  descripcion: 'Se creará una cita confirmada.',
  resumen: [
    { etiqueta: 'Paciente', valor: 'María Quispe' },
    { etiqueta: 'Correo', valor: 'cliente@vetsaas.test', sensible: true },
    { etiqueta: 'Contraseña', valor: 'Se cambiará tu contraseña' },
  ],
  aviso: 'Usaremos estos datos solo para gestionar la cita.',
  textoConfirmar: 'Programar cita',
};

function Demo({ opciones = OPCIONES, alResultado = () => {}, doble = false }) {
  const { confirmar, dialogo } = useConfirmacion();
  const abrir = async () => {
    if (doble) {
      const [a, b] = await Promise.all([confirmar(opciones), confirmar({ ...opciones, titulo: 'Segunda' })]);
      alResultado({ a, b });
      return;
    }
    alResultado(await confirmar(opciones));
  };
  return (
    <>
      <button onClick={abrir}>Abrir</button>
      {dialogo}
    </>
  );
}

describe('useConfirmacion', () => {
  it('no pinta nada hasta que se llama a confirmar', () => {
    render(<Demo />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('abre el diálogo con título, descripción, resumen y aviso', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));

    const dialogo = screen.getByRole('dialog', { name: 'Programar la cita' });
    expect(within(dialogo).getByText('Se creará una cita confirmada.')).toBeInTheDocument();
    expect(within(dialogo).getByText('Usaremos estos datos solo para gestionar la cita.')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Programar cita' })).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Volver' })).toBeInTheDocument();
  });

  it('confirmar resuelve true y cierra el diálogo', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    render(<Demo alResultado={alResultado} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.click(screen.getByRole('button', { name: 'Programar cita' }));

    await waitFor(() => expect(alResultado).toHaveBeenCalledWith(true));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cancelar resuelve false', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    render(<Demo alResultado={alResultado} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));

    await waitFor(() => expect(alResultado).toHaveBeenCalledWith(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Escape resuelve false', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    render(<Demo alResultado={alResultado} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.keyboard('{Escape}');

    await waitFor(() => expect(alResultado).toHaveBeenCalledWith(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('el botón X y el clic fuera resuelven false', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    render(<Demo alResultado={alResultado} />);

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(alResultado).toHaveBeenLastCalledWith(false));

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.pointer({ keys: '[MouseLeft]', target: screen.getByRole('dialog').previousElementSibling });
    await waitFor(() => expect(alResultado).toHaveBeenCalledTimes(2));
    expect(alResultado).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('el foco inicial está en «Volver» y vuelve al disparador al cerrar', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    const disparador = screen.getByRole('button', { name: 'Abrir' });
    await user.click(disparador);
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(disparador).toHaveFocus());
  });

  it('respeta textoCancelar y el foco inicial sigue en el botón seguro', async () => {
    const user = userEvent.setup();
    render(<Demo opciones={{ titulo: 'T', textoCancelar: 'No, volver' }} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(screen.getByRole('button', { name: 'No, volver' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
  });

  it('pinta el resumen como <dl> con enmascarado de lo sensible y sin mostrar contraseñas', async () => {
    const user = userEvent.setup();
    const { baseElement } = render(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));

    const dl = baseElement.querySelector('dl');
    expect(dl).not.toBeNull();
    expect(within(dl).getByText('Paciente').tagName).toBe('DT');
    expect(within(dl).getByText('María Quispe').tagName).toBe('DD');
    expect(within(dl).getByText('c***@vetsaas.test')).toBeInTheDocument();
    expect(dl).not.toHaveTextContent('cliente@vetsaas.test');
    expect(within(dl).getByText('Se cambiará tu contraseña')).toBeInTheDocument();
  });

  it('aria-describedby apunta al bloque descriptivo (mensaje, resumen y aviso)', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));

    const dialogo = screen.getByRole('dialog');
    const descripcion = document.getElementById(dialogo.getAttribute('aria-describedby'));
    expect(descripcion).not.toBeNull();
    expect(descripcion).toHaveTextContent('Se creará una cita confirmada.');
    expect(descripcion).toHaveTextContent('Paciente');
    expect(descripcion).toHaveTextContent('Usaremos estos datos solo para gestionar la cita.');
    expect(dialogo).toHaveAttribute('aria-labelledby');
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
  });

  it('variante peligro: botón rojo y role="alertdialog"; la variante normal usa role="dialog"', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Demo opciones={{ titulo: 'Eliminar', variante: 'peligro', textoConfirmar: 'Eliminar' }} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(screen.getByRole('alertdialog', { name: 'Eliminar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar' })).toHaveClass('bg-red-600');
    await user.keyboard('{Escape}');

    rerender(<Demo opciones={{ titulo: 'Guardar', variante: 'primario' }} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(screen.getByRole('dialog', { name: 'Guardar' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toHaveClass('bg-primary');
  });

  it('solo una confirmación a la vez: la segunda llamada simultánea resuelve false y no sustituye a la primera', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    render(<Demo doble alResultado={alResultado} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Programar la cita' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Programar cita' }));
    await waitFor(() => expect(alResultado).toHaveBeenCalledWith({ a: true, b: false }));
  });

  it('se puede volver a confirmar tras cerrar la anterior', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    render(<Demo alResultado={alResultado} />);

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    await waitFor(() => expect(alResultado).toHaveBeenLastCalledWith(false));

    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.click(screen.getByRole('button', { name: 'Programar cita' }));
    await waitFor(() => expect(alResultado).toHaveBeenLastCalledWith(true));
  });

  it('al desmontar con el diálogo abierto, la promesa se resuelve con false', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    const { unmount } = render(<Demo alResultado={alResultado} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(alResultado).not.toHaveBeenCalled();

    unmount();
    await waitFor(() => expect(alResultado).toHaveBeenCalledWith(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('desmontar sin diálogo abierto no resuelve nada ni lanza', () => {
    const alResultado = vi.fn();
    const { unmount } = render(<Demo alResultado={alResultado} />);
    expect(() => unmount()).not.toThrow();
    expect(alResultado).not.toHaveBeenCalled();
  });

  it('confirmar es estable entre renderizados', () => {
    const referencias = [];
    function Captura() {
      const { confirmar, dialogo } = useConfirmacion();
      referencias.push(confirmar);
      return dialogo;
    }
    const { rerender } = render(<Captura />);
    rerender(<Captura />);
    expect(new Set(referencias).size).toBe(1);
  });

  it('funciona en StrictMode (el montaje doble no resuelve ni rompe la confirmación)', async () => {
    const user = userEvent.setup();
    const alResultado = vi.fn();
    render(
      <StrictMode>
        <Demo alResultado={alResultado} />
      </StrictMode>,
    );
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(alResultado).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Programar cita' }));
    await waitFor(() => expect(alResultado).toHaveBeenCalledWith(true));
  });

  it('llamar a confirmar sin opciones no lanza', async () => {
    let api;
    function SinOpciones() {
      api = useConfirmacion();
      return api.dialogo;
    }
    render(<SinOpciones />);
    let promesa;
    act(() => {
      promesa = api.confirmar();
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => {
      screen.getByRole('button', { name: 'Volver' }).click();
    });
    await expect(promesa).resolves.toBe(false);
  });
});
