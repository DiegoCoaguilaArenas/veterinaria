import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog';

const props = () => ({
  abierto: true,
  titulo: 'Eliminar mascota',
  mensaje: 'Esta acción no se puede deshacer.',
  textoConfirmar: 'Eliminar',
  peligro: true,
  onConfirmar: vi.fn(),
  onCancelar: vi.fn(),
});

describe('ConfirmDialog', () => {
  it('muestra título, mensaje y botones; el foco inicial está en Volver (la opción segura)', () => {
    render(<ConfirmDialog {...props()} />);
    expect(screen.getByRole('dialog', { name: 'Eliminar mascota' })).toBeInTheDocument();
    expect(screen.getByText('Esta acción no se puede deshacer.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus();
  });

  it('confirmar y cancelar llaman a sus callbacks', async () => {
    const user = userEvent.setup();
    const p = props();
    render(<ConfirmDialog {...p} />);

    await user.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect(p.onConfirmar).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Volver' }));
    expect(p.onCancelar).toHaveBeenCalledTimes(1);
  });

  it('Esc cancela', async () => {
    const user = userEvent.setup();
    const p = props();
    render(<ConfirmDialog {...p} />);
    await user.keyboard('{Escape}');
    expect(p.onCancelar).toHaveBeenCalledTimes(1);
  });

  it('con `peligro` el botón de confirmar es rojo; sin él usa el color primario', () => {
    const { rerender } = render(<ConfirmDialog {...props()} />);
    expect(screen.getByRole('button', { name: 'Eliminar' })).toHaveClass('bg-red-600');
    rerender(<ConfirmDialog {...props()} peligro={false} />);
    expect(screen.getByRole('button', { name: 'Eliminar' })).toHaveClass('bg-primary');
  });

  it('mientras `cargando` no se puede cancelar ni cerrar con Esc y el botón queda deshabilitado', async () => {
    const user = userEvent.setup();
    const p = { ...props(), cargando: true };
    render(<ConfirmDialog {...p} />);

    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Volver' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(p.onCancelar).not.toHaveBeenCalled();
  });

  it('renderiza `children` bajo el mensaje (p. ej. un campo de motivo)', () => {
    render(
      <ConfirmDialog {...props()}>
        <label>
          Motivo
          <input />
        </label>
      </ConfirmDialog>,
    );
    expect(screen.getByLabelText('Motivo')).toBeInTheDocument();
  });

  it('cerrado no pinta nada', () => {
    render(<ConfirmDialog {...props()} abierto={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('ConfirmDialog: resumen, aviso y accesibilidad', () => {
  const resumen = [
    { etiqueta: 'Paciente', valor: 'María Quispe' },
    { etiqueta: 'Correo', valor: 'cliente@vetsaas.test', sensible: true },
    { etiqueta: 'Teléfono', valor: '+51 987 654 321', sensible: true },
    { etiqueta: 'Contraseña', valor: 'Se cambiará tu contraseña' },
    { etiqueta: 'Notas', valor: '' },
  ];

  it('pinta el resumen como <dl> con pares <dt>/<dd>', () => {
    const { baseElement } = render(<ConfirmDialog {...props()} resumen={resumen} />);
    const dl = baseElement.querySelector('dl');
    expect(dl.querySelectorAll('dt')).toHaveLength(5);
    expect(dl.querySelectorAll('dd')).toHaveLength(5);
    expect(within(dl).getByText('Paciente').tagName).toBe('DT');
    expect(within(dl).getByText('María Quispe').tagName).toBe('DD');
  });

  it('los valores `sensible` salen enmascarados y no se filtra el valor completo en el DOM', () => {
    const { baseElement } = render(<ConfirmDialog {...props()} resumen={resumen} />);
    expect(screen.getByText('c***@vetsaas.test')).toBeInTheDocument();
    expect(screen.getByText('••••321')).toBeInTheDocument();
    expect(baseElement).not.toHaveTextContent('cliente@vetsaas.test');
    expect(baseElement).not.toHaveTextContent('987 654');
  });

  it('una contraseña marcada `sensible` NUNCA muestra su valor', () => {
    const { baseElement } = render(
      <ConfirmDialog {...props()} resumen={[{ etiqueta: 'Contraseña nueva', valor: 'Demo1234', sensible: true }]} />,
    );
    expect(baseElement).not.toHaveTextContent('Demo1234');
    expect(screen.getByText('Oculta por seguridad')).toBeInTheDocument();
  });

  it('el texto neutro de una contraseña (sin `sensible`) se muestra tal cual y un valor vacío sale como «—»', () => {
    render(<ConfirmDialog {...props()} resumen={resumen} />);
    expect(screen.getByText('Se cambiará tu contraseña')).toBeInTheDocument();
    expect(screen.getByText('Notas').nextElementSibling).toHaveTextContent('—');
  });

  it('un valor sensible que no es texto (nodo) se muestra tal cual; sin valor, «—»', () => {
    render(
      <ConfirmDialog
        {...props()}
        resumen={[
          { etiqueta: 'Documento', valor: <strong>Oculto por el llamador</strong>, sensible: true },
          { etiqueta: 'Otro', valor: null, sensible: true },
        ]}
      />,
    );
    expect(screen.getByText('Oculto por el llamador').tagName).toBe('STRONG');
    expect(screen.getByText('Otro').nextElementSibling).toHaveTextContent('—');
  });

  it('muestra el aviso de uso de los datos', () => {
    render(<ConfirmDialog {...props()} aviso="Usaremos tus datos solo para la cita." />);
    expect(screen.getByText('Usaremos tus datos solo para la cita.')).toBeInTheDocument();
  });

  it('aria-describedby apunta al bloque con mensaje, resumen y aviso', () => {
    render(<ConfirmDialog {...props()} resumen={resumen} aviso="Aviso de uso" />);
    const dialogo = screen.getByRole('dialog');
    const descripcion = document.getElementById(dialogo.getAttribute('aria-describedby'));
    expect(descripcion).toHaveTextContent('Esta acción no se puede deshacer.');
    expect(descripcion).toHaveTextContent('Paciente');
    expect(descripcion).toHaveTextContent('Aviso de uso');
  });

  it('sin mensaje, resumen ni aviso no hay aria-describedby', () => {
    render(<ConfirmDialog {...props()} mensaje={undefined} />);
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-describedby');
  });

  it('por defecto role="dialog" (compatibilidad); con rol="alertdialog" lo usa', () => {
    const { rerender } = render(<ConfirmDialog {...props()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    rerender(<ConfirmDialog {...props()} rol="alertdialog" />);
    expect(screen.getByRole('alertdialog', { name: 'Eliminar mascota' })).toBeInTheDocument();
  });

  it('el foco inicial sigue en «Volver» aunque haya resumen', () => {
    render(<ConfirmDialog {...props()} resumen={resumen} />);
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus();
  });

  it('`error` se anuncia con role="alert" y el botón de confirmar sigue activo para reintentar', () => {
    render(<ConfirmDialog {...props()} error="No se pudo guardar" />);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo guardar');
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeEnabled();
  });
});
