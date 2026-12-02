import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearClinica } from '../../services/clinicaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ClinicaForm, { construirPayload } from './ClinicaForm';

vi.mock('../../services/clinicaService');

const errorApi = (status, codigo, mensaje, detalles) => ({
  response: { status, data: { success: false, message: mensaje, error: { code: codigo, details: detalles } } },
});

const CLINICA = { id: 'c-9', nombre: 'Clínica Nueva', slug: 'clinica-nueva' };
const ADMIN = { id: 'u-9', nombre: 'Ana Admin', email: 'ana@nueva.test', rol: 'ADMIN_CLINICA' };

const etiquetas = {
  nombre: /^Nombre\*?$/,
  slug: /Identificador en la URL/,
  direccion: /^Dirección/,
  telefono: /^Teléfono\*?$/,
  latitud: /^Latitud/,
  longitud: /^Longitud/,
  logo: /URL del logo/,
  colorPrimario: /^Color primario\*?$/,
  colorSecundario: /^Color secundario\*?$/,
  adminNombre: /Nombre del administrador/,
  adminEmail: /Correo del administrador/,
  adminPassword: /Contraseña inicial/,
  adminTelefono: /Teléfono del administrador/,
};
const campo = (clave) => screen.getByLabelText(etiquetas[clave]);

async function completarObligatorios(user, extras = {}) {
  const valores = {
    nombre: 'Clínica Nueva',
    direccion: 'Av. Siempre Viva 742, Lima',
    latitud: '-12.0464',
    longitud: '-77.0428',
    adminNombre: 'Ana Admin',
    adminEmail: 'ana@nueva.test',
    adminPassword: 'Secreta123',
    ...extras,
  };
  for (const [clave, valor] of Object.entries(valores)) {
    if (valor !== '') await user.type(campo(clave), valor);
  }
}

const crear = (user) => user.click(screen.getByRole('button', { name: 'Crear clínica' }));
const TITULO_CONFIRMACION = 'Crear la clínica y su administrador';
// Envía el formulario y acepta la confirmación previa.
async function crearYConfirmar(user) {
  await crear(user);
  const dialogo = await screen.findByRole('dialog', { name: TITULO_CONFIRMACION });
  await user.click(within(dialogo).getByRole('button', { name: 'Crear clínica' }));
}

function simularGeolocalizacion(getCurrentPosition) {
  Object.defineProperty(window.navigator, 'geolocation', {
    value: getCurrentPosition ? { getCurrentPosition } : undefined,
    configurable: true,
  });
}

function montar(props = {}) {
  const onCerrar = vi.fn();
  const onCreada = vi.fn();
  const resultado = renderConProviders(<ClinicaForm abierto onCerrar={onCerrar} onCreada={onCreada} {...props} />, {
    usuario: usuarioDePrueba('SUPER_ADMIN'),
  });
  return { ...resultado, onCerrar, onCreada };
}

beforeEach(() => {
  vi.mocked(crearClinica).mockResolvedValue({ clinica: CLINICA, admin: ADMIN });
});

afterEach(() => {
  delete window.navigator.geolocation;
});

describe('ClinicaForm: estructura', () => {
  it('no pinta nada si está cerrado', () => {
    renderConProviders(<ClinicaForm abierto={false} onCerrar={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('muestra el diálogo con las secciones «Datos de la clínica» y «Administrador inicial»', () => {
    montar();
    const dialogo = screen.getByRole('dialog', { name: 'Nueva clínica' });
    expect(within(dialogo).getByRole('group', { name: 'Datos de la clínica' })).toBeInTheDocument();
    expect(within(dialogo).getByRole('group', { name: 'Administrador inicial' })).toBeInTheDocument();
    for (const clave of Object.keys(etiquetas)) expect(campo(clave)).toBeInTheDocument();
    expect(screen.getByLabelText('Elegir color primario')).toHaveAttribute('type', 'color');
    expect(screen.getByRole('button', { name: /Usar mi ubicación/ })).toBeInTheDocument();
  });

  it('la contraseña está oculta y se puede mostrar y volver a ocultar', async () => {
    const { user } = montar();
    expect(campo('adminPassword')).toHaveAttribute('type', 'password');
    expect(campo('adminPassword')).toHaveAttribute('autocomplete', 'new-password');
    await user.click(screen.getByLabelText('Mostrar contraseña'));
    expect(campo('adminPassword')).toHaveAttribute('type', 'text');
    await user.click(screen.getByLabelText('Mostrar contraseña'));
    expect(campo('adminPassword')).toHaveAttribute('type', 'password');
  });

  it('el selector de color rellena el texto hexadecimal en mayúsculas', () => {
    montar();
    fireEvent.change(screen.getByLabelText('Elegir color primario'), { target: { value: '#ff8800' } });
    expect(campo('colorPrimario')).toHaveValue('#FF8800');
  });
});

describe('ClinicaForm: validación local', () => {
  it('con todo vacío muestra los errores obligatorios, enfoca el primero y no llama a la API', async () => {
    const { user, onCreada } = montar();
    await crear(user);

    expect(screen.getByText('El nombre debe tener entre 2 y 120 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('La dirección debe tener entre 5 y 255 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Escribe la latitud o usa tu ubicación.')).toBeInTheDocument();
    expect(screen.getByText('Escribe la longitud o usa tu ubicación.')).toBeInTheDocument();
    expect(screen.getByText('El nombre debe tener entre 2 y 100 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Escribe el correo del administrador.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument();
    expect(campo('nombre')).toHaveFocus();
    expect(campo('nombre')).toHaveAttribute('aria-invalid', 'true');
    expect(crearClinica).not.toHaveBeenCalled();
    expect(onCreada).not.toHaveBeenCalled();
  });

  it('valida slug, rangos de coordenadas, logo, colores, correo y teléfonos', async () => {
    const { user } = montar();
    await completarObligatorios(user, {
      slug: 'Mi Clínica',
      latitud: '95',
      longitud: '-200',
      logo: 'ftp://logo.png',
      colorPrimario: 'rojo',
      colorSecundario: '#12345',
      adminEmail: 'no-es-correo',
      adminPassword: 'corta',
      telefono: '123',
      adminTelefono: '45',
    });
    await crear(user);

    expect(screen.getByText(/minúsculas, números y guiones/)).toBeInTheDocument();
    expect(screen.getByText('La latitud debe ser un número entre -90 y 90.')).toBeInTheDocument();
    expect(screen.getByText('La longitud debe ser un número entre -180 y 180.')).toBeInTheDocument();
    expect(screen.getByText('La URL debe empezar por http:// o https://.')).toBeInTheDocument();
    expect(screen.getAllByText('Usa el formato #RRGGBB, por ejemplo #0F766E.')).toHaveLength(2);
    expect(screen.getByText('El correo electrónico no es válido.')).toBeInTheDocument();
    expect(screen.getByText('La contraseña debe tener entre 8 y 72 caracteres.')).toBeInTheDocument();
    expect(screen.getAllByText('El teléfono debe tener entre 6 y 30 caracteres.')).toHaveLength(2);
    expect(crearClinica).not.toHaveBeenCalled();
  });

  it('rechaza un slug reservado por el sistema', async () => {
    const { user } = montar();
    await completarObligatorios(user, { slug: 'admin' });
    await crear(user);
    expect(screen.getByText(/reservado por el sistema/)).toBeInTheDocument();
    expect(crearClinica).not.toHaveBeenCalled();
  });

  it('el error de un campo desaparece al editarlo', async () => {
    const { user } = montar();
    await crear(user);
    expect(screen.getByText('El nombre debe tener entre 2 y 120 caracteres.')).toBeInTheDocument();
    await user.type(campo('nombre'), 'Vet');
    expect(screen.queryByText('El nombre debe tener entre 2 y 120 caracteres.')).not.toBeInTheDocument();
  });
});

describe('ClinicaForm: envío', () => {
  it('envía el cuerpo PLANO con números y sin opcionales vacíos, y avisa con onCreada y onCerrar', async () => {
    const { user, onCreada, onCerrar } = montar();
    await completarObligatorios(user);
    await crearYConfirmar(user);

    await waitFor(() => expect(onCreada).toHaveBeenCalledWith({ clinica: CLINICA, admin: ADMIN }));
    expect(crearClinica).toHaveBeenCalledTimes(1);
    expect(crearClinica).toHaveBeenCalledWith({
      nombre: 'Clínica Nueva',
      direccion: 'Av. Siempre Viva 742, Lima',
      latitud: -12.0464,
      longitud: -77.0428,
      adminNombre: 'Ana Admin',
      adminEmail: 'ana@nueva.test',
      adminPassword: 'Secreta123',
    });
    expect(onCerrar).toHaveBeenCalled();
  });

  it('incluye los opcionales cuando se rellenan (slug en minúsculas, colores, logo y teléfonos)', async () => {
    const { user } = montar();
    await completarObligatorios(user, {
      slug: 'mi-clinica',
      telefono: '01 555 1234',
      logo: 'https://cdn.test/logo.png',
      colorPrimario: '#0F766E',
      colorSecundario: '#F59E0B',
      adminTelefono: '987654321',
    });
    await crearYConfirmar(user);

    await waitFor(() => expect(crearClinica).toHaveBeenCalled());
    expect(crearClinica).toHaveBeenCalledWith({
      nombre: 'Clínica Nueva',
      slug: 'mi-clinica',
      direccion: 'Av. Siempre Viva 742, Lima',
      telefono: '01 555 1234',
      latitud: -12.0464,
      longitud: -77.0428,
      logoUrl: 'https://cdn.test/logo.png',
      colorPrimario: '#0F766E',
      colorSecundario: '#F59E0B',
      adminNombre: 'Ana Admin',
      adminEmail: 'ana@nueva.test',
      adminPassword: 'Secreta123',
      adminTelefono: '987654321',
    });
  });

  it('mientras envía deshabilita el botón de crear y el de cancelar', async () => {
    let resolver;
    vi.mocked(crearClinica).mockReturnValue(new Promise((resolve) => (resolver = resolve)));
    const { user } = montar();
    await completarObligatorios(user);
    await crearYConfirmar(user);

    expect(await screen.findByRole('button', { name: 'Crear clínica' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    resolver({ clinica: CLINICA, admin: ADMIN });
  });

  it('la contraseña no se conserva: al cerrar y reabrir el formulario está vacío', async () => {
    function Anfitrion() {
      const [abierto, setAbierto] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setAbierto(true)}>
            Abrir de nuevo
          </button>
          <ClinicaForm abierto={abierto} onCerrar={() => setAbierto(false)} />
        </>
      );
    }
    const { user } = renderConProviders(<Anfitrion />);
    await completarObligatorios(user);
    await crearYConfirmar(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Abrir de nuevo' }));
    expect(campo('adminPassword')).toHaveValue('');
    expect(campo('adminEmail')).toHaveValue('');
    expect(campo('nombre')).toHaveValue('');
  });

  it('Cancelar cierra sin llamar a la API', async () => {
    const { user, onCerrar } = montar();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCerrar).toHaveBeenCalled();
    expect(crearClinica).not.toHaveBeenCalled();
  });
});

describe('ClinicaForm: errores del servidor', () => {
  async function enviarConError(error, extras) {
    vi.mocked(crearClinica).mockRejectedValue(error);
    const resultado = montar();
    await completarObligatorios(resultado.user, extras);
    await crearYConfirmar(resultado.user);
    return resultado;
  }

  it('409 SLUG_DUPLICADO se muestra bajo el campo slug y el modal sigue abierto', async () => {
    const { onCreada, onCerrar } = await enviarConError(
      errorApi(409, 'SLUG_DUPLICADO', 'Ya existe una clínica con ese slug'),
      { slug: 'patitas-felices' },
    );
    expect(await screen.findByText('Ya existe una clínica con ese slug')).toBeInTheDocument();
    expect(campo('slug')).toHaveAttribute('aria-invalid', 'true');
    expect(campo('slug')).toHaveAccessibleDescription(/Ya existe una clínica con ese slug/);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(onCreada).not.toHaveBeenCalled();
    expect(onCerrar).not.toHaveBeenCalled();
    // El mensaje queda en el campo, no duplicado en una alerta general.
    expect(screen.getAllByText('Ya existe una clínica con ese slug')).toHaveLength(1);
  });

  it('409 EMAIL_DUPLICADO se muestra bajo el correo del administrador', async () => {
    await enviarConError(errorApi(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo'));
    expect(await screen.findByText(/Ya existe una cuenta con ese correo/)).toBeInTheDocument();
    expect(campo('adminEmail')).toHaveAttribute('aria-invalid', 'true');
    expect(campo('slug')).not.toHaveAttribute('aria-invalid');
  });

  it('422 SLUG_RESERVADO se muestra bajo el slug', async () => {
    await enviarConError(errorApi(422, 'SLUG_RESERVADO', 'Ese slug está reservado por el sistema'), { slug: 'docs-x' });
    expect(await screen.findByText('Ese slug está reservado por el sistema')).toBeInTheDocument();
    expect(campo('slug')).toHaveAttribute('aria-invalid', 'true');
  });

  it('400 con detalles por campo se asigna a cada input', async () => {
    await enviarConError(
      errorApi(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
        { campo: 'direccion', mensaje: 'Dirección demasiado corta' },
        { campo: 'adminPassword', mensaje: 'Contraseña demasiado débil' },
        { campo: '(raíz)', mensaje: 'Campo desconocido' },
      ]),
    );
    expect(await screen.findByText('Dirección demasiado corta')).toBeInTheDocument();
    expect(campo('direccion')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Contraseña demasiado débil')).toBeInTheDocument();
    expect(campo('adminPassword')).toHaveAttribute('aria-invalid', 'true');
    // Lo que no corresponde a ningún input va a la alerta del formulario.
    expect(screen.getByText('Campo desconocido')).toBeInTheDocument();
  });

  it('otros errores (red, 500) aparecen en una alerta y se pueden reintentar', async () => {
    const { user, onCreada } = await enviarConError(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    expect(await screen.findByText('Error interno del servidor')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crear clínica' })).toBeEnabled();

    vi.mocked(crearClinica).mockResolvedValue({ clinica: CLINICA, admin: ADMIN });
    await crearYConfirmar(user);
    await waitFor(() => expect(onCreada).toHaveBeenCalled());
  });
});

describe('ClinicaForm: Usar mi ubicación', () => {
  it('rellena latitud y longitud con la posición del dispositivo', async () => {
    simularGeolocalizacion((exito) => exito({ coords: { latitude: -13.532, longitude: -71.9675 } }));
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: /Usar mi ubicación/ }));

    await waitFor(() => expect(campo('latitud')).toHaveValue('-13.532'));
    expect(campo('longitud')).toHaveValue('-71.9675');
    expect(screen.getByText(/Ubicación obtenida/)).toBeInTheDocument();
  });

  it('si el permiso se deniega muestra cómo activarlo y deja escribir las coordenadas a mano', async () => {
    simularGeolocalizacion((_exito, fallo) => fallo({ code: 1 }));
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: /Usar mi ubicación/ }));

    expect(await screen.findByText(/No tienes permiso de ubicación activo/)).toBeInTheDocument();
    expect(campo('latitud')).toHaveValue('');
    await user.type(campo('latitud'), '-12,05');
    expect(campo('latitud')).toHaveValue('-12,05');
  });

  it('sin soporte del navegador avisa y no bloquea el formulario', async () => {
    simularGeolocalizacion(undefined);
    const { user } = montar();
    await user.click(screen.getByRole('button', { name: /Usar mi ubicación/ }));
    expect(await screen.findByText(/no permite obtener la ubicación/)).toBeInTheDocument();
  });

  it('acepta coma decimal al escribir las coordenadas', async () => {
    const { user } = montar();
    await completarObligatorios(user, { latitud: '-12,0464', longitud: '-77,0428' });
    await crearYConfirmar(user);
    await waitFor(() => expect(crearClinica).toHaveBeenCalled());
    expect(vi.mocked(crearClinica).mock.calls[0][0]).toMatchObject({ latitud: -12.0464, longitud: -77.0428 });
  });
});

describe('ClinicaForm: confirmación previa', () => {
  it('al enviar abre un diálogo con los datos de la clínica y del administrador, sin la contraseña', async () => {
    const { user } = montar();
    await completarObligatorios(user, { telefono: '01 555 1234', adminTelefono: '987654321' });
    await crear(user);

    const dialogo = await screen.findByRole('dialog', { name: TITULO_CONFIRMACION });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    const d = within(dialogo);
    expect(d.getByText('Clínica Nueva')).toBeInTheDocument();
    expect(d.getByText('Se generará desde el nombre')).toBeInTheDocument();
    expect(d.getByText('Av. Siempre Viva 742, Lima')).toBeInTheDocument();
    expect(d.getByText('01 555 1234')).toBeInTheDocument();
    expect(d.getByText('-12.0464, -77.0428')).toBeInTheDocument();
    expect(d.getByText('Ana Admin')).toBeInTheDocument();
    expect(d.getByText('ana@nueva.test')).toBeInTheDocument();
    expect(d.getByText('987654321')).toBeInTheDocument();
    expect(d.getByText('Contraseña inicial definida')).toBeInTheDocument();
    expect(d.getByText(/compártela por un canal seguro/)).toBeInTheDocument();
    expect(dialogo).not.toHaveTextContent('Secreta123');
    expect(document.body).toHaveTextContent('Clínica Nueva'); // el formulario sigue detrás
    expect(d.getByRole('button', { name: 'Volver' })).toHaveFocus();
    expect(crearClinica).not.toHaveBeenCalled();
  });

  it('muestra el slug escrito en minúsculas y «No indicado» en los teléfonos vacíos', async () => {
    const { user } = montar();
    await completarObligatorios(user, { slug: 'Mi-Clinica' });
    await crear(user);

    const d = within(await screen.findByRole('dialog', { name: TITULO_CONFIRMACION }));
    expect(d.getByText('mi-clinica')).toBeInTheDocument();
    expect(d.getAllByText('No indicado')).toHaveLength(2);
  });

  it('«Volver» no llama a la API, deja el formulario abierto con lo escrito y devuelve el foco al botón', async () => {
    const { user, onCreada, onCerrar } = montar();
    await completarObligatorios(user);
    await crear(user);
    await user.click(within(await screen.findByRole('dialog', { name: TITULO_CONFIRMACION })).getByRole('button', { name: 'Volver' }));

    expect(screen.queryByRole('dialog', { name: TITULO_CONFIRMACION })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Nueva clínica' })).toBeInTheDocument();
    expect(crearClinica).not.toHaveBeenCalled();
    expect(onCreada).not.toHaveBeenCalled();
    expect(onCerrar).not.toHaveBeenCalled();
    expect(campo('nombre')).toHaveValue('Clínica Nueva');
    expect(campo('adminEmail')).toHaveValue('ana@nueva.test');
    expect(campo('adminPassword')).toHaveValue('Secreta123');
    expect(screen.getByRole('button', { name: 'Crear clínica' })).toHaveFocus();
  });

  it('Escape cierra solo la confirmación, no el formulario', async () => {
    const { user, onCerrar } = montar();
    await completarObligatorios(user);
    await crear(user);
    await screen.findByRole('dialog', { name: TITULO_CONFIRMACION });
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: TITULO_CONFIRMACION })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Nueva clínica' })).toBeInTheDocument();
    expect(onCerrar).not.toHaveBeenCalled();
    expect(crearClinica).not.toHaveBeenCalled();
  });

  it('los errores de validación no abren el diálogo de confirmación', async () => {
    const { user } = montar();
    await crear(user);
    expect(screen.queryByRole('dialog', { name: TITULO_CONFIRMACION })).not.toBeInTheDocument();
  });

  it('un doble clic en «Crear clínica» del diálogo crea una sola vez', async () => {
    const { user, onCreada } = montar();
    await completarObligatorios(user);
    await crear(user);
    await user.dblClick(
      within(await screen.findByRole('dialog', { name: TITULO_CONFIRMACION })).getByRole('button', { name: 'Crear clínica' }),
    );
    await waitFor(() => expect(onCreada).toHaveBeenCalled());
    expect(crearClinica).toHaveBeenCalledTimes(1);
  });
});

describe('construirPayload', () => {
  it('recorta espacios, convierte a número y omite opcionales vacíos', () => {
    const payload = construirPayload({
      nombre: '  Vet  ',
      slug: '',
      direccion: ' Calle 123 ',
      telefono: '  ',
      latitud: '-1.5',
      longitud: '2',
      logoUrl: '',
      colorPrimario: '',
      colorSecundario: '',
      adminNombre: ' Ana ',
      adminEmail: ' a@b.co ',
      adminPassword: ' con espacios ',
      adminTelefono: '',
    });
    expect(payload).toEqual({
      nombre: 'Vet',
      direccion: 'Calle 123',
      latitud: -1.5,
      longitud: 2,
      adminNombre: 'Ana',
      adminEmail: 'a@b.co',
      adminPassword: ' con espacios ', // la contraseña no se recorta
    });
  });
});
