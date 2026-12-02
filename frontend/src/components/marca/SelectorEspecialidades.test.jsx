import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarEspecialidades, listarEtiquetas } from '../../services/clinicaService';
import { renderConProviders } from '../../test/utils';
import SelectorEspecialidades, { MAX_ESPECIALIDADES } from './SelectorEspecialidades';

vi.mock('../../services/clinicaService');

const ETIQUETAS = [
  { clave: 'VACUNACION', nombre: 'Vacunación', icono: 'Syringe' },
  { clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Microscope' },
  { clave: 'CIRUGIA', nombre: 'Cirugía', icono: 'Scissors' },
  { clave: 'ODONTOLOGIA', nombre: 'Odontología', icono: 'Smile' },
  { clave: 'EMERGENCIAS', nombre: 'Emergencias', icono: 'Ambulance' },
  { clave: 'EXOTICOS', nombre: 'Exóticos', icono: 'Bird' },
];

const chip = (nombre) => screen.getByRole('button', { name: nombre });

function montar(valor = [], onGuardado = vi.fn()) {
  const utils = renderConProviders(<SelectorEspecialidades valor={valor} onGuardado={onGuardado} />);
  return { ...utils, onGuardado };
}

beforeEach(() => {
  vi.mocked(listarEtiquetas).mockReset().mockResolvedValue(ETIQUETAS);
  vi.mocked(actualizarEspecialidades).mockReset();
});

describe('SelectorEspecialidades', () => {
  it('muestra un chip por etiqueta del catálogo, con las guardadas marcadas', async () => {
    montar(['CIRUGIA']);

    await screen.findByRole('button', { name: 'Vacunación' });
    expect(chip('Cirugía')).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Vacunación')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('status')).toHaveTextContent('1 de 5 elegidas.');
    expect(screen.getByRole('button', { name: 'Guardar especialidades' })).toBeDisabled();
  });

  it('mientras carga muestra un esqueleto y si falla ofrece reintentar', async () => {
    vi.mocked(listarEtiquetas).mockRejectedValueOnce({ response: { status: 500, data: { message: 'Catálogo caído', error: { code: 'X' } } } });
    const { user } = montar();

    expect(await screen.findByText('Catálogo caído')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('button', { name: 'Vacunación' })).toBeInTheDocument();
  });

  it('alterna chips y guarda el conjunto completo con actualizarEspecialidades', async () => {
    vi.mocked(actualizarEspecialidades).mockResolvedValue(['CIRUGIA', 'VACUNACION']);
    const { user, onGuardado } = montar(['CIRUGIA']);

    await screen.findByRole('button', { name: 'Vacunación' });
    await user.click(chip('Vacunación'));
    expect(chip('Vacunación')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('2 de 5 elegidas.');

    await user.click(screen.getByRole('button', { name: 'Guardar especialidades' }));

    await waitFor(() => expect(actualizarEspecialidades).toHaveBeenCalledWith(['CIRUGIA', 'VACUNACION']));
    expect(await screen.findByText('Especialidades actualizadas.')).toBeInTheDocument();
    expect(onGuardado).toHaveBeenCalledWith(['CIRUGIA', 'VACUNACION']);
  });

  it('quitar todas guarda un arreglo vacío', async () => {
    vi.mocked(actualizarEspecialidades).mockResolvedValue([]);
    const { user } = montar(['CIRUGIA']);

    await screen.findByRole('button', { name: 'Vacunación' });
    await user.click(chip('Cirugía'));
    await user.click(screen.getByRole('button', { name: 'Guardar especialidades' }));

    await waitFor(() => expect(actualizarEspecialidades).toHaveBeenCalledWith([]));
  });

  it(`permite como máximo ${MAX_ESPECIALIDADES}: al llegar al límite avisa y bloquea los demás chips`, async () => {
    const { user } = montar(['VACUNACION', 'DERMATOLOGIA', 'CIRUGIA', 'ODONTOLOGIA']);

    await screen.findByRole('button', { name: 'Exóticos' });
    expect(screen.getByRole('status')).toHaveTextContent('4 de 5 elegidas.');

    await user.click(chip('Emergencias'));
    expect(screen.getByRole('status')).toHaveTextContent('Llegaste al máximo de 5 especialidades. Quita una para elegir otra.');
    expect(chip('Emergencias')).toHaveAttribute('aria-pressed', 'true');

    // El sexto no se agrega (queda aria-disabled, sin cambiar de estado).
    expect(chip('Exóticos')).toHaveAttribute('aria-disabled', 'true');
    await user.click(chip('Exóticos'));
    expect(chip('Exóticos')).toHaveAttribute('aria-pressed', 'false');

    // Quitar uno libera el límite.
    await user.click(chip('Cirugía'));
    expect(chip('Exóticos')).not.toHaveAttribute('aria-disabled');
    await user.click(chip('Exóticos'));
    expect(chip('Exóticos')).toHaveAttribute('aria-pressed', 'true');
  });

  it('un error al guardar se muestra y no llama a onGuardado', async () => {
    vi.mocked(actualizarEspecialidades).mockRejectedValue({
      response: { status: 400, data: { message: 'Etiqueta no válida', error: { code: 'VALIDATION_ERROR' } } },
    });
    const { user, onGuardado } = montar();

    await screen.findByRole('button', { name: 'Vacunación' });
    await user.click(chip('Vacunación'));
    await user.click(screen.getByRole('button', { name: 'Guardar especialidades' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Etiqueta no válida');
    expect(onGuardado).not.toHaveBeenCalled();
  });

  it('si la clínica guardada cambia desde fuera, el borrador la sigue', async () => {
    const { rerender } = montar(['CIRUGIA']);
    await screen.findByRole('button', { name: 'Vacunación' });

    rerender(<SelectorEspecialidades valor={['VACUNACION', 'EXOTICOS']} onGuardado={() => {}} />);
    await waitFor(() => expect(chip('Vacunación')).toHaveAttribute('aria-pressed', 'true'));
    expect(chip('Cirugía')).toHaveAttribute('aria-pressed', 'false');
  });
});
