import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarHistoria, crearHistoria } from '../../services/historiaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import HistoriaForm from './HistoriaForm';

vi.mock('../../services/historiaService');

const errorApi = (status, code, message, details) => ({
  response: { status, data: { success: false, message, error: { code, details } } },
});

const GUARDADA = { id: 'h1', citaId: 'c1', diagnostico: 'Otitis leve', receta: null, observaciones: null };

function montar(props = {}) {
  const onGuardado = vi.fn();
  const onCancelar = vi.fn();
  const resultado = renderConProviders(
    <HistoriaForm citaId="c1" modo="crear" onGuardado={onGuardado} onCancelar={onCancelar} {...props} />,
    { usuario: usuarioDePrueba('VETERINARIO') },
  );
  return { ...resultado, onGuardado, onCancelar };
}

const TITULO_CREAR = 'Registrar la historia clínica';
const TITULO_EDITAR = 'Guardar cambios de la historia clínica';

// Acepta la confirmación previa al guardado.
async function confirmarGuardado(user, edicion = false) {
  const dialogo = await screen.findByRole('dialog', { name: edicion ? TITULO_EDITAR : TITULO_CREAR });
  await user.click(within(dialogo).getByRole('button', { name: edicion ? 'Guardar cambios' : 'Registrar historia' }));
}

beforeEach(() => {
  vi.mocked(crearHistoria).mockResolvedValue(GUARDADA);
  vi.mocked(actualizarHistoria).mockResolvedValue(GUARDADA);
});

describe('HistoriaForm', () => {
  it('enfoca el diagnóstico al abrirse y limita los textos a 5000 caracteres', () => {
    montar();
    const diagnostico = screen.getByLabelText(/^Diagnóstico/);
    expect(diagnostico).toHaveFocus();
    expect(diagnostico).toHaveAttribute('maxlength', '5000');
    expect(screen.getByLabelText(/^Receta/)).toHaveAttribute('maxlength', '5000');
    expect(screen.getByLabelText(/^Observaciones/)).toHaveAttribute('maxlength', '5000');
  });

  it('valida el diagnóstico obligatorio (mín. 3) sin llamar a la API', async () => {
    const { user } = montar();

    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    expect(screen.getByText('Escribe el diagnóstico (mínimo 3 caracteres).')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Diagnóstico/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^Diagnóstico/)).toHaveFocus();

    await user.type(screen.getByLabelText(/^Diagnóstico/), ' a ');
    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    expect(screen.getByText('Escribe el diagnóstico (mínimo 3 caracteres).')).toBeInTheDocument();
    expect(crearHistoria).not.toHaveBeenCalled();
  });

  it('rechaza textos precargados de más de 5000 caracteres', async () => {
    const largo = 'x'.repeat(5001);
    const { user } = montar({ modo: 'editar', inicial: { diagnostico: largo, receta: largo, observaciones: largo } });

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.getByText('El diagnóstico no puede superar 5000 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('La receta no puede superar 5000 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Las observaciones no pueden superar 5000 caracteres.')).toBeInTheDocument();
    expect(actualizarHistoria).not.toHaveBeenCalled();
  });

  it('crea la historia: POST con receta y observaciones vacías como null y avisa con un toast', async () => {
    const { user, onGuardado } = montar();
    await user.type(screen.getByLabelText(/^Diagnóstico/), '  Otitis leve  ');
    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    await confirmarGuardado(user);

    expect(crearHistoria).toHaveBeenCalledWith('c1', { diagnostico: 'Otitis leve', receta: null, observaciones: null });
    expect(actualizarHistoria).not.toHaveBeenCalled();
    expect(await screen.findByText('Historia clínica registrada.')).toBeInTheDocument();
    expect(onGuardado).toHaveBeenCalledWith(GUARDADA);
  });

  it('envía receta y observaciones cuando se escriben', async () => {
    const { user } = montar();
    await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
    await user.type(screen.getByLabelText(/^Receta/), 'Gotas óticas cada 12 h');
    await user.type(screen.getByLabelText(/^Observaciones/), 'Control en 7 días');
    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    await confirmarGuardado(user);

    expect(crearHistoria).toHaveBeenCalledWith('c1', {
      diagnostico: 'Otitis leve',
      receta: 'Gotas óticas cada 12 h',
      observaciones: 'Control en 7 días',
    });
  });

  it('edita con PUT completo: precarga y vacía la receta como null', async () => {
    const inicial = { diagnostico: 'Otitis leve', receta: 'Gotas', observaciones: 'Control' };
    const { user, onGuardado } = montar({ modo: 'editar', inicial });

    expect(screen.getByLabelText(/^Diagnóstico/)).toHaveValue('Otitis leve');
    expect(screen.getByLabelText(/^Receta/)).toHaveValue('Gotas');
    await user.clear(screen.getByLabelText(/^Receta/));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await confirmarGuardado(user, true);

    expect(actualizarHistoria).toHaveBeenCalledWith('c1', {
      diagnostico: 'Otitis leve',
      receta: null,
      observaciones: 'Control',
    });
    expect(crearHistoria).not.toHaveBeenCalled();
    expect(await screen.findByText('Historia clínica actualizada.')).toBeInTheDocument();
    expect(onGuardado).toHaveBeenCalled();
  });

  it('un 400 del servidor se muestra bajo el campo con aria-invalid', async () => {
    vi.mocked(crearHistoria).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Datos inválidos', [
        { campo: 'receta', mensaje: 'La receta es demasiado larga' },
        { campo: '(raíz)', mensaje: 'Campo desconocido' },
      ]),
    );
    const { user } = montar();
    await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    await confirmarGuardado(user);

    const receta = await screen.findByLabelText(/^Receta/);
    expect(receta).toHaveAttribute('aria-invalid', 'true');
    expect(receta).toHaveAccessibleDescription(/La receta es demasiado larga/);
    expect(screen.getByText('Campo desconocido')).toBeInTheDocument();
  });

  it.each([
    [403, 'NO_ES_VETERINARIO_ASIGNADO', 'Solo el veterinario asignado a la cita puede registrar o editar su historia clínica.'],
    [422, 'HISTORIA_NO_PERMITIDA', 'La historia clínica solo puede registrarse cuando la cita está en curso o completada.'],
    [409, 'HISTORIA_YA_EXISTE', 'Esta cita ya tiene una historia clínica.'],
    [422, 'HISTORIA_NO_EDITABLE', 'Ya pasó el plazo de edición (72 horas) de esta historia clínica.'],
  ])('el error %s %s se muestra legible y no cierra el formulario', async (status, codigo, texto) => {
    vi.mocked(crearHistoria).mockRejectedValue(errorApi(status, codigo, 'mensaje del servidor'));
    const { user, onGuardado } = montar();
    await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    await confirmarGuardado(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(texto);
    expect(onGuardado).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Diagnóstico/)).toHaveValue('Otitis leve');
  });

  it('un error desconocido usa el mensaje del servidor', async () => {
    vi.mocked(crearHistoria).mockRejectedValue(errorApi(500, 'INTERNAL', 'Error interno del servidor'));
    const { user } = montar();
    await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    await confirmarGuardado(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor');
  });

  it('Cancelar llama a onCancelar; sin la prop no se muestra el botón', async () => {
    const { user, onCancelar } = montar();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancelar).toHaveBeenCalled();
  });

  it('sin onCancelar no hay botón Cancelar', () => {
    renderConProviders(<HistoriaForm citaId="c1" modo="crear" />);
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });
  describe('confirmación previa al guardado', () => {
    it('al registrar abre un diálogo con los campos clínicos y el aviso de 72 h y de visibilidad', async () => {
      const { user } = montar();
      await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
      await user.type(screen.getByLabelText(/^Receta/), 'Gotas óticas cada 12 h');
      await user.click(screen.getByRole('button', { name: 'Registrar historia' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO_CREAR });
      expect(dialogo).toHaveAttribute('aria-modal', 'true');
      const d = within(dialogo);
      expect(d.getByText('Otitis leve')).toBeInTheDocument();
      expect(d.getByText('Gotas óticas cada 12 h')).toBeInTheDocument();
      expect(d.getByText('Sin observaciones')).toBeInTheDocument();
      expect(d.getByText(/72 horas/)).toBeInTheDocument();
      expect(d.getByText(/el cliente la verá cuando la cita esté completada/)).toBeInTheDocument();
      expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus();
      expect(crearHistoria).not.toHaveBeenCalled();
    });

    it('recorta los textos largos a 120 caracteres con «…» y un aviso solo para lectores de pantalla', async () => {
      const { user } = montar();
      const largo = 'a'.repeat(300);
      const diagnostico = screen.getByLabelText(/^Diagnóstico/);
      await user.click(diagnostico);
      await user.paste(largo);
      await user.click(screen.getByRole('button', { name: 'Registrar historia' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO_CREAR });
      expect(dialogo).toHaveTextContent('a'.repeat(120) + '…');
      expect(dialogo).not.toHaveTextContent('a'.repeat(121));
      expect(within(dialogo).getByText(/texto recortado en este resumen/)).toHaveClass('sr-only');

      await user.click(within(dialogo).getByRole('button', { name: 'Registrar historia' }));
      expect(crearHistoria).toHaveBeenCalledWith('c1', { diagnostico: largo, receta: null, observaciones: null });
    });

    it('un texto de 120 caracteres o menos no se recorta', async () => {
      const { user } = montar();
      await user.click(screen.getByLabelText(/^Diagnóstico/));
      await user.paste('b'.repeat(120));
      await user.click(screen.getByRole('button', { name: 'Registrar historia' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO_CREAR });
      expect(dialogo).toHaveTextContent('b'.repeat(120));
      expect(dialogo).not.toHaveTextContent('…');
    });

    it('«Volver» no llama a la API, conserva lo escrito y devuelve el foco al botón de envío', async () => {
      const { user, onGuardado } = montar();
      await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
      await user.type(screen.getByLabelText(/^Observaciones/), 'Control en 7 días');
      await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
      await user.click(within(await screen.findByRole('dialog', { name: TITULO_CREAR })).getByRole('button', { name: 'Volver' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(crearHistoria).not.toHaveBeenCalled();
      expect(onGuardado).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/^Diagnóstico/)).toHaveValue('Otitis leve');
      expect(screen.getByLabelText(/^Observaciones/)).toHaveValue('Control en 7 días');
      expect(screen.getByRole('button', { name: 'Registrar historia' })).toHaveFocus();
    });

    it('al editar el diálogo habla de guardar cambios y confirmar llama a PUT', async () => {
      const inicial = { diagnostico: 'Otitis leve', receta: 'Gotas', observaciones: 'Control' };
      const { user } = montar({ modo: 'editar', inicial });
      await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

      const dialogo = await screen.findByRole('dialog', { name: TITULO_EDITAR });
      expect(within(dialogo).getByText('Gotas')).toBeInTheDocument();
      expect(actualizarHistoria).not.toHaveBeenCalled();
      await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
      expect(actualizarHistoria).toHaveBeenCalledWith('c1', inicial);
    });

    it('los errores de validación no abren el diálogo', async () => {
      const { user } = montar();
      await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('un doble clic en «Registrar historia» del diálogo guarda una sola vez', async () => {
      const { user } = montar();
      await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
      await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
      await user.dblClick(
        within(await screen.findByRole('dialog', { name: TITULO_CREAR })).getByRole('button', { name: 'Registrar historia' }),
      );
      await screen.findByText('Historia clínica registrada.');
      expect(crearHistoria).toHaveBeenCalledTimes(1);
    });
  });
});
