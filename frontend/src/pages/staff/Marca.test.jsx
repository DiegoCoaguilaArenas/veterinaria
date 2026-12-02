import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { actualizarEspecialidades, actualizarMarca, listarEtiquetas, subirLogo } from '../../services/clinicaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Marca from './Marca';

vi.mock('../../services/clinicaService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

const CLINICA = {
  id: 'clinica-1',
  nombre: 'Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Primavera 123, Lima',
  telefono: '999111222',
  logoUrl: null,
  logoArchivoUrl: null,
  plantilla: 'CLASICA',
  especialidades: ['CIRUGIA'],
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
};

const errorApi = (status, code, message, details) => ({
  response: { status, data: { message, error: { code, details } } },
});

let actualizarClinica;
let recargar;

const montar = () => renderConProviders(<Marca />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
const escribir = (etiqueta, valor) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const vistaPrevia = () => screen.getByRole('region', { name: 'Vista previa de la marca' });
const ETIQUETAS = [
  { clave: 'CIRUGIA', nombre: 'Cirugía', icono: 'Scissors' },
  { clave: 'DERMATOLOGIA', nombre: 'Dermatología', icono: 'Microscope' },
];

// Guardar la marca abre una confirmación con el resumen de lo que cambia; el botón del diálogo repite el nombre.
const guardar = async (user) => {
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
};
const dialogo = () => screen.findByRole('dialog', { name: 'Guardar los cambios de la marca' });
const confirmarGuardado = async (user) => {
  await guardar(user);
  await user.click(within(await dialogo()).getByRole('button', { name: 'Guardar cambios' }));
};

beforeEach(() => {
  actualizarClinica = vi.fn();
  recargar = vi.fn();
  vi.mocked(actualizarMarca).mockReset();
  vi.mocked(listarEtiquetas).mockReset().mockResolvedValue(ETIQUETAS);
  vi.mocked(actualizarEspecialidades).mockReset();
  vi.mocked(subirLogo).mockReset();
  vi.mocked(useTenant).mockReturnValue({ clinica: CLINICA, loading: false, error: null, actualizarClinica, recargar });
});

describe('Marca', () => {
  it('muestra los datos actuales de la clínica y el botón guardar deshabilitado sin cambios', () => {
    montar();
    expect(screen.getByRole('heading', { level: 1, name: 'Marca de la clínica' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre de la clínica/)).toHaveValue('Patitas Felices');
    expect(screen.getByLabelText(/^Dirección/)).toHaveValue('Av. Primavera 123, Lima');
    expect(screen.getByLabelText(/^Teléfono/)).toHaveValue('999111222');
    expect(screen.getByLabelText(/^Color primario/)).toHaveValue('#0F766E');
    expect(screen.getByLabelText('Selector de color primario')).toHaveValue('#0f766e');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });

  it('mientras la clínica carga muestra un indicador y, si falla, un error con reintento', async () => {
    vi.mocked(useTenant).mockReturnValue({ clinica: null, loading: true, error: null, actualizarClinica, recargar });
    const { unmount } = montar();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando clínica…');
    unmount();

    vi.mocked(useTenant).mockReturnValue({
      clinica: null,
      loading: false,
      error: { mensaje: 'No se pudo conectar' },
      actualizarClinica,
      recargar,
    });
    const { user } = montar();
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(recargar).toHaveBeenCalledTimes(1);
  });

  it('la vista previa cambia en vivo sin tocar el documento', () => {
    montar();
    expect(vistaPrevia().style.getPropertyValue('--color-primary')).toBe('15 118 110');

    escribir(/^Color primario/, '#ff0000');
    escribir(/^Nombre de la clínica/, 'Clínica Nueva');

    expect(vistaPrevia().style.getPropertyValue('--color-primary')).toBe('255 0 0');
    expect(vistaPrevia().style.getPropertyValue('--color-on-primary')).toBe('17 24 39'); // texto oscuro: el rojo puro es claro (WCAG)
    expect(screen.getByText('Clínica Nueva')).toBeInTheDocument();
    // El documento (la marca guardada) no cambia hasta guardar.
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--color-secondary')).toBe('');
    expect(actualizarClinica).not.toHaveBeenCalled();
  });

  it('el selector de color y el texto hexadecimal están sincronizados', () => {
    montar();

    fireEvent.change(screen.getByLabelText('Selector de color secundario'), { target: { value: '#123456' } });
    expect(screen.getByLabelText(/^Color secundario/)).toHaveValue('#123456');
    expect(vistaPrevia().style.getPropertyValue('--color-secondary')).toBe('18 52 86');

    escribir(/^Color secundario/, '#abcdef');
    expect(screen.getByLabelText('Selector de color secundario')).toHaveValue('#abcdef');
  });

  it('un hex incompleto no rompe la vista previa (conserva el color anterior del contenedor sin variable)', () => {
    montar();
    escribir(/^Color primario/, '#12');
    expect(vistaPrevia().style.getPropertyValue('--color-primary')).toBe('');
    expect(screen.getByLabelText('Selector de color primario')).toHaveValue('#000000');
  });

  it('avisa si el contraste del texto sobre un color es insuficiente', () => {
    montar();
    expect(screen.getAllByText(/cumple WCAG AA/)).toHaveLength(2);

    escribir(/^Color primario/, '#808080');

    expect(screen.getByText(/Aviso: el texto sobre el color primario tendrá poco contraste \(4,4:1/)).toBeInTheDocument();
    expect(screen.getAllByText(/cumple WCAG AA/)).toHaveLength(1);
  });

  it('muestra el logo si es una URL http(s) y las iniciales si no hay logo', () => {
    const { container } = montar();
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(within(vistaPrevia()).getByText('PF')).toBeInTheDocument();

    escribir(/^URL del logo/, 'https://cdn.vetsaas.test/logo.png');
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://cdn.vetsaas.test/logo.png');
  });

  it('guarda solo los campos cambiados y re-tematiza con la respuesta', async () => {
    const respuesta = { ...CLINICA, nombre: 'Patitas del Sur', colorPrimario: '#FF0000' };
    vi.mocked(actualizarMarca).mockResolvedValue(respuesta);
    const { user } = montar();

    escribir(/^Nombre de la clínica/, '  Patitas del Sur ');
    fireEvent.change(screen.getByLabelText('Selector de color primario'), { target: { value: '#ff0000' } });
    await confirmarGuardado(user);

    await waitFor(() => expect(actualizarMarca).toHaveBeenCalledTimes(1));
    expect(actualizarMarca).toHaveBeenCalledWith({ nombre: 'Patitas del Sur', colorPrimario: '#ff0000' });
    expect(await screen.findByText('Marca actualizada.')).toBeInTheDocument();
    expect(actualizarClinica).toHaveBeenCalledWith(respuesta);
    // El formulario queda con lo guardado.
    expect(screen.getByLabelText(/^Nombre de la clínica/)).toHaveValue('Patitas del Sur');
  });

  it('vaciar teléfono y logo envía null para borrarlos', async () => {
    vi.mocked(actualizarMarca).mockResolvedValue({ ...CLINICA, telefono: null });
    const { user } = montar();

    escribir(/^Teléfono/, '');
    await confirmarGuardado(user);

    await waitFor(() => expect(actualizarMarca).toHaveBeenCalledWith({ telefono: null }));
  });

  it('cambiar un color solo en mayúsculas/minúsculas no cuenta como cambio', () => {
    montar();
    escribir(/^Color primario/, '#0f766e');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });

  it('valida en el cliente: colores, URL del logo y nombre', async () => {
    const { user } = montar();

    escribir(/^Color primario/, 'verde');
    escribir(/^URL del logo/, 'javascript:alert(1)');
    escribir(/^Nombre de la clínica/, 'A');
    await guardar(user);

    expect(await screen.findByText('Usa el formato #RRGGBB, por ejemplo #0F766E.')).toBeInTheDocument();
    expect(screen.getByText('Escribe una URL válida que empiece por http:// o https://.')).toBeInTheDocument();
    expect(screen.getByText('El nombre debe tener al menos 2 caracteres.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Color primario/)).toHaveAttribute('aria-invalid', 'true');
    expect(actualizarMarca).not.toHaveBeenCalled();
  });

  it('los errores 400 del servidor se pintan bajo cada campo', async () => {
    vi.mocked(actualizarMarca).mockRejectedValue(
      errorApi(400, 'VALIDATION_ERROR', 'Datos no válidos', [
        { campo: 'telefono', mensaje: 'Debe tener entre 6 y 30 caracteres' },
        { campo: 'logoUrl', mensaje: 'La URL debe empezar por http:// o https://' },
      ]),
    );
    const { user } = montar();

    escribir(/^Teléfono/, '12345678');
    await confirmarGuardado(user);

    expect(await screen.findByText('Debe tener entre 6 y 30 caracteres')).toBeInTheDocument();
    expect(screen.getByText('La URL debe empezar por http:// o https://')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Teléfono/)).toHaveAttribute('aria-invalid', 'true');
    expect(actualizarClinica).not.toHaveBeenCalled();
  });

  it('un error sin campo (500) va a la alerta del formulario y no re-tematiza', async () => {
    vi.mocked(actualizarMarca).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    const { user } = montar();

    escribir(/^Nombre de la clínica/, 'Otro nombre');
    await confirmarGuardado(user);

    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno del servidor');
    expect(actualizarClinica).not.toHaveBeenCalled();
  });

  describe('confirmación antes de guardar', () => {
    it('pide confirmación con un resumen «antes → después» y no envía nada hasta confirmar', async () => {
      vi.mocked(actualizarMarca).mockResolvedValue({ ...CLINICA, nombre: 'Patitas del Sur', telefono: null });
      const { user } = montar();

      escribir(/^Nombre de la clínica/, 'Patitas del Sur');
      escribir(/^Teléfono/, '');
      await guardar(user);

      const d = await dialogo();
      expect(within(d).getByText('Nombre')).toBeInTheDocument();
      expect(within(d).getByText('Patitas Felices → Patitas del Sur')).toBeInTheDocument();
      expect(within(d).getByText('999111222 → (vacío)')).toBeInTheDocument();
      expect(within(d).getByText(/cualquier persona/)).toBeInTheDocument();
      expect(actualizarMarca).not.toHaveBeenCalled();

      await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));
      await waitFor(() => expect(actualizarMarca).toHaveBeenCalledWith({ nombre: 'Patitas del Sur', telefono: null }));
    });

    it('«Volver» cancela: no se envía y los cambios del formulario se conservan', async () => {
      const { user } = montar();

      escribir(/^Nombre de la clínica/, 'Otro nombre');
      await guardar(user);
      await user.click(within(await dialogo()).getByRole('button', { name: 'Volver' }));

      expect(actualizarMarca).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByLabelText(/^Nombre de la clínica/)).toHaveValue('Otro nombre');
    });

    it('con errores de validación no se abre la confirmación', async () => {
      const { user } = montar();
      escribir(/^Nombre de la clínica/, 'A');
      await guardar(user);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('plantilla de la ficha', () => {
    it('muestra la plantilla guardada, y la vista previa la refleja al elegir otra', async () => {
      const { user } = montar();
      expect(screen.getByRole('radio', { name: 'Consultorio' })).toBeChecked();
      expect(within(vistaPrevia()).getByText('Consultorio')).toBeInTheDocument();
      expect(vistaPrevia().querySelector('svg')).toHaveAttribute('data-plantilla', 'CLASICA');

      await user.click(screen.getByRole('radio', { name: 'Panel' }));

      expect(within(vistaPrevia()).getByText('Panel')).toBeInTheDocument();
      expect(vistaPrevia().querySelector('svg')).toHaveAttribute('data-plantilla', 'MOSAICO');
      // La marca guardada no cambia hasta guardar.
      expect(actualizarClinica).not.toHaveBeenCalled();
    });

    it('guardar envía la plantilla elegida y el resumen la nombra', async () => {
      vi.mocked(actualizarMarca).mockResolvedValue({ ...CLINICA, plantilla: 'EDITORIAL' });
      const { user } = montar();

      await user.click(screen.getByRole('radio', { name: 'Cercana' }));
      await guardar(user);
      const d = await dialogo();
      expect(within(d).getByText('Consultorio → Cercana')).toBeInTheDocument();
      await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() => expect(actualizarMarca).toHaveBeenCalledWith({ plantilla: 'EDITORIAL' }));
      expect(actualizarClinica).toHaveBeenCalledWith({ ...CLINICA, plantilla: 'EDITORIAL' });
    });

    it('una plantilla desconocida de la clínica se muestra como Consultorio y no cuenta como cambio', () => {
      vi.mocked(useTenant).mockReturnValue({
        clinica: { ...CLINICA, plantilla: undefined },
        loading: false,
        error: null,
        actualizarClinica,
        recargar,
      });
      montar();
      expect(screen.getByRole('radio', { name: 'Consultorio' })).toBeChecked();
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    });
  });

  describe('logo: archivo y URL', () => {
    const CON_ARCHIVO = { ...CLINICA, logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=abc12345' };
    const conClinica = (clinica) =>
      vi.mocked(useTenant).mockReturnValue({ clinica, loading: false, error: null, actualizarClinica, recargar });

    it('un logo subido tiene prioridad: se ve en la vista previa y la ayuda lo explica', () => {
      conClinica(CON_ARCHIVO);
      montar();

      expect(vistaPrevia().querySelector('img')).toHaveAttribute('src', expect.stringContaining('/public/clinicas/clinica-1/logo?v=abc12345'));
      expect(screen.getByText(/Ahora se usa el archivo subido: si guardas una URL, el archivo se elimina/)).toBeInTheDocument();
    });

    it('escribir una URL la antepone en la vista previa y la confirmación avisa de que el archivo se elimina', async () => {
      vi.mocked(actualizarMarca).mockResolvedValue({ ...CON_ARCHIVO, logoArchivoUrl: null, logoUrl: 'https://cdn.vetsaas.test/logo.png' });
      conClinica(CON_ARCHIVO);
      const { user } = montar();

      escribir(/^URL del logo/, 'https://cdn.vetsaas.test/logo.png');
      expect(vistaPrevia().querySelector('img')).toHaveAttribute('src', 'https://cdn.vetsaas.test/logo.png');

      await guardar(user);
      const d = await dialogo();
      expect(within(d).getByText('Se eliminará el archivo y se usará la URL')).toBeInTheDocument();
      await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));

      await waitFor(() => expect(actualizarMarca).toHaveBeenCalledWith({ logoUrl: 'https://cdn.vetsaas.test/logo.png' }));
    });

    it('sin archivo subido, la confirmación de una URL nueva no menciona el archivo', async () => {
      const { user } = montar();
      escribir(/^URL del logo/, 'https://cdn.vetsaas.test/logo.png');
      await guardar(user);
      expect(within(await dialogo()).queryByText(/Se eliminará el archivo/)).not.toBeInTheDocument();
    });

    it('subir un archivo actualiza la clínica del tenant y vacía el borrador de la URL', async () => {
      const actualizada = { ...CLINICA, logoUrl: null, logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=nuevo0001' };
      vi.mocked(subirLogo).mockResolvedValue(actualizada);
      conClinica({ ...CLINICA, logoUrl: 'https://cdn.vetsaas.test/viejo.png' });
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:prueba');
      globalThis.URL.revokeObjectURL = vi.fn();
      const { user } = montar();

      const archivo = new File(['x'], 'logo.png', { type: 'image/png' });
      await user.upload(screen.getByLabelText('Elegir imagen'), archivo);
      await user.click(screen.getByRole('button', { name: 'Subir logo' }));
      await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Subir logo' }));

      await waitFor(() => expect(actualizarClinica).toHaveBeenCalledWith(actualizada));
      // Subir un archivo vacía la URL en el servidor: el borrador la sigue.
      expect(screen.getByLabelText(/^URL del logo/)).toHaveValue('');
    });
  });

  describe('especialidades', () => {
    it('muestra las guardadas, guarda el conjunto nuevo y actualiza la clínica del tenant', async () => {
      vi.mocked(actualizarEspecialidades).mockResolvedValue(['CIRUGIA', 'DERMATOLOGIA']);
      const { user } = montar();

      const chip = await screen.findByRole('button', { name: 'Dermatología' });
      expect(screen.getByRole('button', { name: 'Cirugía' })).toHaveAttribute('aria-pressed', 'true');
      await user.click(chip);
      await user.click(screen.getByRole('button', { name: 'Guardar especialidades' }));

      await waitFor(() => expect(actualizarEspecialidades).toHaveBeenCalledWith(['CIRUGIA', 'DERMATOLOGIA']));
      await waitFor(() =>
        expect(actualizarClinica).toHaveBeenCalledWith({ ...CLINICA, especialidades: ['CIRUGIA', 'DERMATOLOGIA'] }),
      );
    });
  });
});
