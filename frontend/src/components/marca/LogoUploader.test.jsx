import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eliminarLogo, subirLogo } from '../../services/clinicaService';
import { renderConProviders } from '../../test/utils';
import LogoUploader, { TAMANO_MAXIMO_LOGO } from './LogoUploader';

vi.mock('../../services/clinicaService');

const CLINICA = { id: 'clinica-1', nombre: 'Patitas Felices', logoUrl: null, logoArchivoUrl: null };
const CON_ARCHIVO = { ...CLINICA, logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=abc12345' };

const errorApi = (status, code, message) => ({ response: { status, data: { message, error: { code } } } });
const archivo = (nombre = 'logo.png', tipo = 'image/png', tamano) => {
  const f = new File(['contenido'], nombre, { type: tipo });
  if (tamano !== undefined) Object.defineProperty(f, 'size', { value: tamano });
  return f;
};

let contador;
let urlOriginal;
const entrada = () => screen.getByLabelText(/Elegir imagen|Cambiar imagen/);
const elegir = (f) => fireEvent.change(entrada(), { target: { files: [f] } });

function montar(clinica = CLINICA) {
  const onCambio = vi.fn();
  const utils = renderConProviders(<LogoUploader clinica={clinica} onCambio={onCambio} />);
  return { ...utils, onCambio };
}

beforeEach(() => {
  contador = 0;
  urlOriginal = { crear: URL.createObjectURL, liberar: URL.revokeObjectURL };
  URL.createObjectURL = vi.fn(() => `blob:vista-${++contador}`);
  URL.revokeObjectURL = vi.fn();
  vi.mocked(subirLogo).mockReset();
  vi.mocked(eliminarLogo).mockReset();
});

afterEach(() => {
  cleanup(); // desmonta antes de quitar los dobles de URL (el desmontaje libera la vista previa)
  URL.createObjectURL = urlOriginal.crear;
  URL.revokeObjectURL = urlOriginal.liberar;
});

describe('LogoUploader: estado inicial', () => {
  it('el selector solo admite PNG, JPEG y WebP', () => {
    montar();
    expect(entrada()).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp');
    expect(entrada()).toHaveAttribute('type', 'file');
  });

  it('sin logo muestra las iniciales y «Elegir imagen»; sin archivo subido no hay «Eliminar logo»', () => {
    montar();
    expect(screen.getByText('Sin logo')).toBeInTheDocument();
    expect(screen.getByText('PF')).toBeInTheDocument();
    expect(screen.getByText('Elegir imagen')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /eliminar logo/i })).not.toBeInTheDocument();
    expect(screen.getByText(/archivo subido tiene prioridad sobre la URL/)).toBeInTheDocument();
  });

  it('con archivo subido lo muestra y ofrece cambiarlo o eliminarlo', () => {
    montar(CON_ARCHIVO);
    expect(screen.getByText('Logo subido')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Logo actual de Patitas Felices' })).toHaveAttribute(
      'src',
      expect.stringContaining('/public/clinicas/clinica-1/logo?v=abc12345'),
    );
    expect(screen.getByText('Cambiar imagen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar logo' })).toBeInTheDocument();
  });

  it('con solo una URL externa lo indica y no ofrece eliminar (no hay archivo)', () => {
    montar({ ...CLINICA, logoUrl: 'https://cdn.vetsaas.test/logo.png' });
    expect(screen.getByText('Logo desde una URL')).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://cdn.vetsaas.test/logo.png');
    expect(screen.queryByRole('button', { name: /eliminar logo/i })).not.toBeInTheDocument();
  });
});

describe('LogoUploader: validación previa en el cliente', () => {
  it.each([
    ['GIF', archivo('animado.gif', 'image/gif')],
    ['SVG', archivo('logo.svg', 'image/svg+xml')],
    ['PDF', archivo('doc.pdf', 'application/pdf')],
  ])('rechaza %s sin subirlo', (_, f) => {
    montar();
    elegir(f);

    expect(screen.getByRole('alert')).toHaveTextContent('Formato no admitido. Usa una imagen PNG, JPEG o WebP.');
    expect(screen.queryByRole('button', { name: 'Subir logo' })).not.toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(subirLogo).not.toHaveBeenCalled();
  });

  it('rechaza una imagen de más de 1 MiB y explica el máximo', () => {
    montar();
    elegir(archivo('grande.png', 'image/png', TAMANO_MAXIMO_LOGO + 1));

    expect(screen.getByRole('alert')).toHaveTextContent(/pesa 1,0 MB y el máximo es 1 MB/);
    expect(screen.queryByRole('button', { name: 'Subir logo' })).not.toBeInTheDocument();
  });

  it('acepta una imagen de exactamente 1 MiB', () => {
    montar();
    elegir(archivo('justa.webp', 'image/webp', TAMANO_MAXIMO_LOGO));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Subir logo' })).toBeInTheDocument();
  });

  it('rechaza un archivo vacío', () => {
    montar();
    elegir(archivo('vacio.png', 'image/png', 0));
    expect(screen.getByRole('alert')).toHaveTextContent('El archivo está vacío');
  });

  it('elegir un archivo válido después de uno inválido limpia el error', () => {
    montar();
    elegir(archivo('animado.gif', 'image/gif'));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    elegir(archivo());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('cancelar el selector de archivos (sin archivo) no cambia nada', () => {
    montar();
    fireEvent.change(entrada(), { target: { files: [] } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Subir logo' })).not.toBeInTheDocument();
  });
});

describe('LogoUploader: vista previa y su liberación', () => {
  it('muestra la vista previa del archivo elegido con una URL de objeto', () => {
    montar();
    elegir(archivo('nuevo.png'));

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('img', { name: 'Vista previa del archivo elegido' })).toHaveAttribute('src', 'blob:vista-1');
    expect(screen.getByText('nuevo.png')).toBeInTheDocument();
  });

  it('libera la URL al elegir otro archivo, al descartar y al desmontar', () => {
    const { unmount } = montar();
    elegir(archivo('uno.png'));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    elegir(archivo('dos.png'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-1');
    expect(screen.getByRole('img', { name: 'Vista previa del archivo elegido' })).toHaveAttribute('src', 'blob:vista-2');

    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-2');
    expect(screen.queryByRole('img', { name: 'Vista previa del archivo elegido' })).not.toBeInTheDocument();

    elegir(archivo('tres.png'));
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-3');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3);
  });
});

describe('LogoUploader: subir y reemplazar', () => {
  it('pide confirmación (subir) mostrando el archivo y no envía hasta confirmar', async () => {
    vi.mocked(subirLogo).mockResolvedValue({ ...CLINICA, logoArchivoUrl: '/x' });
    const { user } = montar();
    elegir(archivo('nuevo.png', 'image/png', 2048));

    await user.click(screen.getByRole('button', { name: 'Subir logo' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Subir el logo' });
    expect(within(dialogo).getByText('nuevo.png')).toBeInTheDocument();
    expect(within(dialogo).getByText('2 KB')).toBeInTheDocument();
    expect(subirLogo).not.toHaveBeenCalled();
  });

  it('«Volver» en la confirmación no sube y conserva el archivo elegido', async () => {
    const { user } = montar();
    elegir(archivo('nuevo.png'));

    await user.click(screen.getByRole('button', { name: 'Subir logo' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Volver' }));

    expect(subirLogo).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Subir logo' })).toBeInTheDocument();
    expect(screen.getByText('nuevo.png')).toBeInTheDocument();
  });

  it('al confirmar sube el archivo con progreso y señal, avisa y devuelve la clínica actualizada', async () => {
    const actualizada = { ...CLINICA, logoArchivoUrl: '/public/clinicas/clinica-1/logo?v=nuevo0001' };
    let terminar;
    vi.mocked(subirLogo).mockImplementation(
      (f, { onUploadProgress }) =>
        new Promise((resolve) => {
          onUploadProgress({ loaded: 50, total: 200 });
          terminar = () => resolve(actualizada);
        }),
    );
    const { user, onCambio } = montar();
    const f = archivo('nuevo.png');
    elegir(f);

    await user.click(screen.getByRole('button', { name: 'Subir logo' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Subir logo' }));

    expect(subirLogo).toHaveBeenCalledWith(f, { signal: expect.any(AbortSignal), onUploadProgress: expect.any(Function) });
    const barra = await screen.findByRole('progressbar', { name: 'Progreso de la subida del logo' });
    expect(barra).toHaveAttribute('aria-valuenow', '25');
    expect(screen.getByText('25 %')).toBeInTheDocument();

    terminar();
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith(actualizada));
    expect(await screen.findByText('Logo actualizado.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    // El archivo elegido ya se subió: su vista previa se libera.
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:vista-1');
  });

  it('calcula el progreso también cuando el evento trae `progress` en lugar de `total`', async () => {
    let terminar;
    vi.mocked(subirLogo).mockImplementation(
      (f, { onUploadProgress }) =>
        new Promise((resolve) => {
          onUploadProgress({ loaded: 10, progress: 0.4 });
          terminar = () => resolve(CLINICA);
        }),
    );
    const { user } = montar();
    elegir(archivo());

    await user.click(screen.getByRole('button', { name: 'Subir logo' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Subir logo' }));

    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    terminar();
    await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
  });

  it('si ya hay un logo subido, la confirmación es de reemplazo y avisa de que no se puede deshacer', async () => {
    vi.mocked(subirLogo).mockResolvedValue(CON_ARCHIVO);
    const { user, onCambio } = montar(CON_ARCHIVO);
    elegir(archivo('otro.jpg', 'image/jpeg'));

    await user.click(screen.getByRole('button', { name: 'Reemplazar logo' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Reemplazar el logo' });
    expect(within(dialogo).getByText(/se reemplazará por la imagen nueva/)).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Reemplazar logo' }));

    await waitFor(() => expect(onCambio).toHaveBeenCalledWith(CON_ARCHIVO));
  });

  it.each([
    ['413 ARCHIVO_DEMASIADO_GRANDE', errorApi(413, 'ARCHIVO_DEMASIADO_GRANDE', 'Archivo grande'), /supera el máximo de 1 MB/],
    ['415 TIPO_ARCHIVO_NO_PERMITIDO', errorApi(415, 'TIPO_ARCHIVO_NO_PERMITIDO', 'Tipo no permitido'), /no aceptó el formato.*PNG, JPEG o WebP/],
    ['400 ARCHIVO_REQUERIDO', errorApi(400, 'ARCHIVO_REQUERIDO', 'Falta el archivo'), /Elige una imagen antes de subir/],
    ['413 sin código del backend (p. ej. el proxy)', { response: { status: 413, data: '<html>' } }, /supera el máximo de 1 MB/],
    ['500 genérico', errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'), /Error interno del servidor/],
  ])('muestra un error legible: %s', async (_, error, esperado) => {
    vi.mocked(subirLogo).mockRejectedValue(error);
    const { user, onCambio } = montar();
    elegir(archivo());

    await user.click(screen.getByRole('button', { name: 'Subir logo' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Subir logo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(esperado);
    expect(onCambio).not.toHaveBeenCalled();
    // El archivo sigue elegido para reintentar y la barra de progreso desaparece.
    expect(screen.getByRole('button', { name: 'Subir logo' })).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('aborta la subida en curso si se desmonta', async () => {
    let senal;
    vi.mocked(subirLogo).mockImplementation((f, { signal }) => {
      senal = signal;
      return new Promise(() => {});
    });
    const { user, unmount } = montar();
    elegir(archivo());

    await user.click(screen.getByRole('button', { name: 'Subir logo' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Subir logo' }));
    await waitFor(() => expect(senal).toBeDefined());

    unmount();
    expect(senal.aborted).toBe(true);
  });
});

describe('LogoUploader: eliminar', () => {
  it('pide una confirmación destructiva y, al aceptar, elimina y avisa', async () => {
    const sinLogo = { ...CLINICA };
    vi.mocked(eliminarLogo).mockResolvedValue(sinLogo);
    const { user, onCambio } = montar(CON_ARCHIVO);

    await user.click(screen.getByRole('button', { name: 'Eliminar logo' }));
    const dialogo = await screen.findByRole('alertdialog', { name: 'Eliminar el logo' });
    expect(eliminarLogo).not.toHaveBeenCalled();
    await user.click(within(dialogo).getByRole('button', { name: 'Eliminar logo' }));

    await waitFor(() => expect(onCambio).toHaveBeenCalledWith(sinLogo));
    expect(await screen.findByText('Logo eliminado.')).toBeInTheDocument();
  });

  it('«Volver» no elimina nada', async () => {
    const { user, onCambio } = montar(CON_ARCHIVO);

    await user.click(screen.getByRole('button', { name: 'Eliminar logo' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Volver' }));

    expect(eliminarLogo).not.toHaveBeenCalled();
    expect(onCambio).not.toHaveBeenCalled();
  });

  it('un error al eliminar se muestra', async () => {
    vi.mocked(eliminarLogo).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'No se pudo eliminar'));
    const { user } = montar(CON_ARCHIVO);

    await user.click(screen.getByRole('button', { name: 'Eliminar logo' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Eliminar logo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo eliminar');
  });

  it('mientras hay un archivo elegido no se ofrece eliminar (primero se sube o se descarta)', () => {
    montar(CON_ARCHIVO);
    elegir(archivo());
    expect(screen.queryByRole('button', { name: 'Eliminar logo' })).not.toBeInTheDocument();
  });
});
