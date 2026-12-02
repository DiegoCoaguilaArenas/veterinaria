import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './ToastProvider';

function Disparador() {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.exito('Guardado')}>exito</button>
      <button onClick={() => toast.error('Algo falló')}>error</button>
      <button onClick={() => toast.info('Dato útil')}>info</button>
    </>
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ToastProvider', () => {
  it('muestra los avisos en la región adecuada: polite para éxito/info y assertive para errores', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Disparador />
      </ToastProvider>,
    );

    await user.click(screen.getByText('exito'));
    await user.click(screen.getByText('info'));
    await user.click(screen.getByText('error'));

    const polite = screen.getByText('Guardado').closest('[aria-live]');
    expect(polite).toHaveAttribute('aria-live', 'polite');
    expect(polite).toContainElement(screen.getByText('Dato útil'));

    const assertive = screen.getByText('Algo falló').closest('[aria-live]');
    expect(assertive).toHaveAttribute('aria-live', 'assertive');
  });

  it('se cierra solo a los 5 segundos', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Disparador />
      </ToastProvider>,
    );

    act(() => screen.getByText('exito').click());
    expect(screen.getByText('Guardado')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(4900));
    expect(screen.getByText('Guardado')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByText('Guardado')).not.toBeInTheDocument();
  });

  it('se puede cerrar con el botón', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Disparador />
      </ToastProvider>,
    );
    await user.click(screen.getByText('info'));
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByText('Dato útil')).not.toBeInTheDocument();
  });

  it('las regiones vivas existen siempre, también sin avisos', () => {
    const { container } = render(<ToastProvider>contenido</ToastProvider>);
    expect(container.parentElement.querySelectorAll('[aria-live]')).toHaveLength(2);
  });

  it('useToast lanza un error claro fuera del proveedor', () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Disparador />)).toThrow(/ToastProvider/);
    consola.mockRestore();
  });
});
