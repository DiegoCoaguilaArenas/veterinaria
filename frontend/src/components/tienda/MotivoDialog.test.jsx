import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import MotivoDialog, { MOTIVO_MAX, MOTIVO_MIN } from './MotivoDialog';

function montar(props = {}) {
  const onConfirmar = props.onConfirmar ?? vi.fn().mockResolvedValue({ ok: true });
  const onCerrar = props.onCerrar ?? vi.fn();
  render(
    <MotivoDialog
      abierto
      titulo="Rechazar el pedido"
      descripcion="El cliente verá el motivo."
      etiqueta="Motivo del rechazo"
      textoConfirmar="Rechazar pedido"
      onConfirmar={onConfirmar}
      onCerrar={onCerrar}
      {...props}
    />,
  );
  return { onConfirmar, onCerrar };
}

const campo = () => screen.getByLabelText(/Motivo del rechazo/);
const confirmar = () => screen.getByRole('button', { name: 'Rechazar pedido' });

describe('MotivoDialog', () => {
  it('cerrado no pinta nada', () => {
    render(<MotivoDialog abierto={false} titulo="x" onConfirmar={vi.fn()} onCerrar={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('abierto muestra título, descripción, campo con ayuda y contador', () => {
    montar();
    expect(screen.getByRole('dialog', { name: 'Rechazar el pedido' })).toBeInTheDocument();
    expect(screen.getByText('El cliente verá el motivo.')).toBeInTheDocument();
    expect(screen.getByText(`Entre ${MOTIVO_MIN} y ${MOTIVO_MAX} caracteres.`)).toBeInTheDocument();
    expect(screen.getByText(`0/${MOTIVO_MAX}`)).toBeInTheDocument();
  });

  it('vacío pide escribir el motivo y no llama a onConfirmar', async () => {
    const { onConfirmar } = montar();
    await userEvent.click(confirmar());
    expect(screen.getByText('Escribe el motivo: el cliente lo verá.')).toBeInTheDocument();
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('un motivo demasiado corto (solo espacios cuentan como nada) se rechaza', async () => {
    const { onConfirmar } = montar();
    await userEvent.type(campo(), '  abc  ');
    await userEvent.click(confirmar());
    expect(screen.getByText(`El motivo debe tener al menos ${MOTIVO_MIN} caracteres.`)).toBeInTheDocument();
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('escribir limpia el error y el contador cuenta', async () => {
    montar();
    await userEvent.click(confirmar());
    await userEvent.type(campo(), 'Sin stock');
    expect(screen.queryByText('Escribe el motivo: el cliente lo verá.')).not.toBeInTheDocument();
    expect(screen.getByText(`9/${MOTIVO_MAX}`)).toBeInTheDocument();
  });

  it('un motivo válido se envía recortado', async () => {
    const { onConfirmar } = montar();
    await userEvent.type(campo(), '  Sin existencias por ahora  ');
    await userEvent.click(confirmar());
    expect(onConfirmar).toHaveBeenCalledWith('Sin existencias por ahora');
  });

  it('limita el texto a 500 caracteres', () => {
    montar();
    expect(campo()).toHaveAttribute('maxlength', String(MOTIVO_MAX));
  });

  it('si el servidor rechaza, el diálogo sigue abierto y muestra el error', async () => {
    const { onCerrar } = montar({ onConfirmar: vi.fn().mockResolvedValue({ ok: false, error: { codigo: 'ERROR_INTERNO', mensaje: 'Falló el servidor' } }) });
    await userEvent.type(campo(), 'Motivo válido');
    await userEvent.click(confirmar());
    expect(await screen.findByText('Falló el servidor')).toBeInTheDocument();
    expect(onCerrar).not.toHaveBeenCalled();
    await waitFor(() => expect(confirmar()).toBeEnabled());
  });

  it('un VALIDATION_ERROR sale bajo el campo', async () => {
    montar({ onConfirmar: vi.fn().mockResolvedValue({ ok: false, error: { codigo: 'VALIDATION_ERROR', mensaje: 'El motivo no es válido' } }) });
    await userEvent.type(campo(), 'Motivo válido');
    await userEvent.click(confirmar());
    expect(await screen.findByText('El motivo no es válido')).toBeInTheDocument();
  });

  it('«Volver» cierra sin enviar', async () => {
    const { onCerrar, onConfirmar } = montar();
    await userEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(onCerrar).toHaveBeenCalled();
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it('Enter en el formulario también envía', async () => {
    const { onConfirmar } = montar();
    await userEvent.type(campo(), 'Motivo válido');
    campo().form.requestSubmit();
    await waitFor(() => expect(onConfirmar).toHaveBeenCalledWith('Motivo válido'));
  });
});
