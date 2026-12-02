import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eliminarFotoAdopcion, ordenarFotosAdopcion, subirFotoAdopcion } from '../../services/adopcionService';
import { foto, mascotaPersonal } from '../../test/adopcion';
import { errorApi } from '../../test/tienda';
import { ToastProvider } from '../../context/ToastProvider';
import GaleriaUploader from './GaleriaUploader';

vi.mock('../../services/adopcionService');

const archivo = (nombre = 'foto.png', tipo = 'image/png', bytes = 100) => new File([new Uint8Array(bytes)], nombre, { type: tipo });
const conFotos = (n) => mascotaPersonal('m1', { nombre: 'Rocky', fotos: Array.from({ length: n }, (_, i) => foto('m1', i + 1)) });

/** Galería controlada: como en el formulario, el padre guarda la mascota que devuelve el servidor. */
function Controlada({ inicial, onCambio }) {
  const [m, setM] = useState(inicial);
  return (
    <ToastProvider>
      <GaleriaUploader
        mascota={m}
        onCambio={(nueva) => {
          setM(nueva);
          onCambio?.(nueva);
        }}
      />
    </ToastProvider>
  );
}
const montar = (n = 2, onCambio) => render(<Controlada inicial={conFotos(n)} onCambio={onCambio} />);
const entrada = () => screen.getByLabelText('Agregar fotos');

beforeEach(() => {
  window.URL.createObjectURL = vi.fn(() => 'blob:vista-previa');
  window.URL.revokeObjectURL = vi.fn();
  vi.mocked(subirFotoAdopcion).mockReset().mockImplementation(async () => conFotos(3));
  vi.mocked(eliminarFotoAdopcion).mockReset().mockImplementation(async () => conFotos(1));
  vi.mocked(ordenarFotosAdopcion).mockReset().mockImplementation(async (id, ids) => ({ ...conFotos(2), fotos: ids.map((fid, i) => ({ ...foto('m1', 1), id: fid, orden: i })) }));
});

describe('GaleriaUploader: estado', () => {
  it('sin fotos lo explica', () => {
    montar(0);
    expect(screen.getByText(/Aún no hay fotos/)).toBeInTheDocument();
    expect(screen.getByText('(0 de 4)')).toBeInTheDocument();
  });

  it('muestra el contador, marca la portada y los botones de cada foto', () => {
    montar(3);
    expect(screen.getByText('(3 de 4)')).toBeInTheDocument();
    const fila = screen.getByAltText('Foto 1 de Rocky').closest('li');
    expect(within(fila).getByText('Portada')).toBeInTheDocument();
    expect(within(fila).getByRole('button', { name: 'Mover la foto 1 antes' })).toBeDisabled();
    expect(within(fila).queryByRole('button', { name: 'Hacer portada la foto 1' })).not.toBeInTheDocument();
    const ultima = screen.getByAltText('Foto 3 de Rocky').closest('li');
    expect(within(ultima).getByRole('button', { name: 'Mover la foto 3 después' })).toBeDisabled();
    expect(within(ultima).getByRole('button', { name: 'Hacer portada la foto 3' })).toBeInTheDocument();
  });

  it('con 4 fotos bloquea «Agregar» y lo explica', () => {
    montar(4);
    expect(entrada()).toBeDisabled();
    expect(screen.getByText(/Llegaste al máximo/)).toBeInTheDocument();
  });
});

describe('GaleriaUploader: agregar', () => {
  it('sube la foto elegida, informa a quien la contiene y quita la fila pendiente', async () => {
    const onCambio = vi.fn();
    montar(2, onCambio);
    const f = archivo('rocky.png');
    let terminar;
    vi.mocked(subirFotoAdopcion).mockImplementationOnce(() => new Promise((r) => (terminar = () => r(conFotos(3)))));
    fireEvent.change(entrada(), { target: { files: [f] } });
    expect(await screen.findByText('rocky.png')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Subiendo rocky.png' })).toBeInTheDocument();
    await waitFor(() => expect(subirFotoAdopcion).toHaveBeenCalled());
    terminar();
    await waitFor(() => expect(subirFotoAdopcion).toHaveBeenCalledWith('m1', f, expect.objectContaining({ onUploadProgress: expect.any(Function) })));
    await waitFor(() => expect(screen.queryByText('rocky.png')).not.toBeInTheDocument());
    expect(onCambio).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }));
    expect(screen.getByText('(3 de 4)')).toBeInTheDocument();
    expect(window.URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('con varias las sube de una en una, en orden', async () => {
    montar(0);
    const a = archivo('a.png');
    const b = archivo('b.png');
    let resolverPrimera;
    vi.mocked(subirFotoAdopcion)
      .mockImplementationOnce(() => new Promise((r) => (resolverPrimera = () => r(conFotos(1)))))
      .mockImplementationOnce(async () => conFotos(2));
    fireEvent.change(entrada(), { target: { files: [a, b] } });
    await waitFor(() => expect(subirFotoAdopcion).toHaveBeenCalledTimes(1));
    expect(subirFotoAdopcion).toHaveBeenLastCalledWith('m1', a, expect.anything());
    resolverPrimera();
    await waitFor(() => expect(subirFotoAdopcion).toHaveBeenCalledTimes(2));
    expect(subirFotoAdopcion).toHaveBeenLastCalledWith('m1', b, expect.anything());
  });

  it('una foto que falla muestra su error y se puede descartar; las demás siguen', async () => {
    vi.mocked(subirFotoAdopcion).mockRejectedValueOnce(errorApi(415, 'TIPO_ARCHIVO_NO_PERMITIDO', 'Tipo')).mockImplementationOnce(async () => conFotos(3));
    montar(2);
    fireEvent.change(entrada(), { target: { files: [archivo('mala.png'), archivo('buena.png')] } });
    expect(await screen.findByText(/no aceptó el formato/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('buena.png')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByText('mala.png')).not.toBeInTheDocument();
  });

  it('rechaza en el navegador un formato no admitido o una imagen grande, sin subirlas', async () => {
    montar(1);
    fireEvent.change(entrada(), { target: { files: [archivo('dibujo.svg', 'image/svg+xml'), archivo('grande.png', 'image/png', 1024 * 1024 + 1)] } });
    expect(await screen.findByText(/«dibujo.svg»: Formato no admitido/)).toBeInTheDocument();
    expect(screen.getByText(/«grande.png»: La imagen pesa/)).toBeInTheDocument();
    expect(subirFotoAdopcion).not.toHaveBeenCalled();
  });

  it('solo admite las que caben (máximo 4) y avisa de las demás', async () => {
    montar(3);
    fireEvent.change(entrada(), { target: { files: [archivo('a.png'), archivo('b.png')] } });
    expect(await screen.findByText(/Solo caben 4 fotos por mascota: 1 no se agregaron/)).toBeInTheDocument();
    await waitFor(() => expect(subirFotoAdopcion).toHaveBeenCalledTimes(1));
  });
});

describe('GaleriaUploader: reordenar, portada y eliminar', () => {
  it('«Mover después» manda la lista completa con las dos fotos intercambiadas', async () => {
    montar(3);
    await userEvent.click(screen.getByRole('button', { name: 'Mover la foto 1 después' }));
    await waitFor(() => expect(ordenarFotosAdopcion).toHaveBeenCalledWith('m1', ['m1-f2', 'm1-f1', 'm1-f3']));
  });

  it('«Hacer portada» manda la foto elegida primero', async () => {
    montar(3);
    await userEvent.click(screen.getByRole('button', { name: 'Hacer portada la foto 3' }));
    await waitFor(() => expect(ordenarFotosAdopcion).toHaveBeenCalledWith('m1', ['m1-f3', 'm1-f1', 'm1-f2']));
  });

  it('un fallo al reordenar se avisa sin perder la galería', async () => {
    vi.mocked(ordenarFotosAdopcion).mockRejectedValue(errorApi(400, 'VALIDATION_ERROR', 'La lista de fotos no coincide'));
    montar(2);
    await userEvent.click(screen.getByRole('button', { name: 'Mover la foto 1 después' }));
    expect(await screen.findByText('La lista de fotos no coincide')).toBeInTheDocument();
    expect(screen.getByText('(2 de 2)'.replace('2 de 2', '2 de 4'))).toBeInTheDocument();
  });

  it('eliminar pide confirmación, avisa de la portada y luego borra', async () => {
    montar(2);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar la foto 1' }));
    const dialogo = screen.getByRole('alertdialog', { name: 'Eliminar la foto' });
    expect(within(dialogo).getByText(/Es la portada/)).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Eliminar foto' }));
    await waitFor(() => expect(eliminarFotoAdopcion).toHaveBeenCalledWith('m1', 'm1-f1'));
    await waitFor(() => expect(screen.getByText('(1 de 4)')).toBeInTheDocument());
  });

  it('«Volver» en la confirmación no elimina', async () => {
    montar(2);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar la foto 2' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(eliminarFotoAdopcion).not.toHaveBeenCalled();
  });

  it('una foto que ya no existe (404) se avisa', async () => {
    vi.mocked(eliminarFotoAdopcion).mockRejectedValue(errorApi(404, 'FOTO_NO_ENCONTRADA', 'No existe'));
    montar(2);
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar la foto 2' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar foto' }));
    expect(await screen.findByText(/La foto ya no existe/)).toBeInTheDocument();
  });
});
