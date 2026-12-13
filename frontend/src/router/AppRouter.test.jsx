import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarCitas, listarSolicitudes, resumenSolicitudes } from '../services/citaService';
import { obtenerClinicaPorSlug, obtenerMiClinica } from '../services/clinicaService';
import { historialMascota } from '../services/historiaService';
import { listarMascotas, obtenerMascota } from '../services/mascotaService';
import { obtenerAdopcionPublica, listarAdopciones, listarAdopcionesPublicas } from '../services/adopcionService';
import { listarFavoritos } from '../services/favoritoService';
import { listarPedidos, resumenPedidos } from '../services/pedidoService';
import { listarProductos, listarProductosPublicos } from '../services/productoService';
import { listarServiciosPublicos } from '../services/servicioService';
import { listarSolicitudesAdopcion, resumenSolicitudesAdopcion } from '../services/solicitudAdopcionService';
import { obtenerHorario } from '../services/disponibilidadService';
import { listarRecomendaciones, listarRecomendacionesPublicas } from '../services/recomendacionService';
import { listarVeterinarios } from '../services/veterinarioService';
import { renderConProviders, usuarioDePrueba } from '../test/utils';
import AppRouter from './AppRouter';

vi.mock('../services/citaService');
vi.mock('../services/clinicaService');
vi.mock('../services/servicioService');
vi.mock('../services/historiaService');
vi.mock('../services/mascotaService');
vi.mock('../services/adopcionService');
vi.mock('../services/favoritoService');
vi.mock('../services/pedidoService');
vi.mock('../services/solicitudAdopcionService');
vi.mock('../services/productoService');
vi.mock('../services/veterinarioService');
vi.mock('../services/disponibilidadService');
vi.mock('../services/recomendacionService');
vi.mock('../services/bannerService');
vi.mock('../services/resenaService');
vi.mock('../services/plataformaService');

const CLINICA = {
  id: 'clinica-1',
  nombre: 'Veterinaria Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Larco 1150, Miraflores, Lima',
  logoUrl: null,
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
};

beforeEach(() => {
  vi.mocked(obtenerClinicaPorSlug).mockResolvedValue(CLINICA);
  vi.mocked(obtenerMiClinica).mockResolvedValue(CLINICA);
  // La ficha real carga el catálogo público de la clínica.
  vi.mocked(listarServiciosPublicos).mockResolvedValue([]);
  // Páginas nuevas (equipo, mascotas, historial): sin datos, pero sin salir a la red.
  vi.mocked(listarVeterinarios).mockResolvedValue({ data: [], meta: { total: 0 } });
  // Recomendaciones por especie (panel y pestaña «Consejos» de la ficha): sin datos.
  vi.mocked(listarRecomendaciones).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 10, paginas: 1 } });
  vi.mocked(listarRecomendacionesPublicas).mockResolvedValue({ data: [], meta: { total: 0, pagina: 1, limite: 12, paginas: 1 } });
  // Horario de atención (panel): sin horario definido.
  vi.mocked(obtenerHorario).mockResolvedValue({ veterinarioId: 'v1', zonaHoraria: 'America/Lima', definido: false, semana: [], excepciones: [] });
  vi.mocked(listarCitas).mockResolvedValue([]);
  // Bandeja y contador de solicitudes del panel (el layout sondea el resumen).
  vi.mocked(listarSolicitudes).mockResolvedValue({ data: [], meta: { total: 0, limite: 200 } });
  vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  // Tienda: catálogo público, productos y pedidos del panel, mis pedidos y el contador de pedidos (solo ADMIN).
  const VACIO = { data: [], meta: { total: 0, pagina: 1, limite: 10, paginas: 0 } };
  vi.mocked(listarProductosPublicos).mockResolvedValue(VACIO);
  vi.mocked(listarProductos).mockResolvedValue(VACIO);
  vi.mocked(listarPedidos).mockResolvedValue(VACIO);
  vi.mocked(resumenPedidos).mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  // Adopción: catálogo público, detalle, mascotas y bandeja del panel, mis solicitudes y el contador (ADMIN y VET).
  vi.mocked(listarAdopcionesPublicas).mockResolvedValue(VACIO);
  vi.mocked(obtenerAdopcionPublica).mockResolvedValue({
    id: 'a1', nombre: 'Rocky', especie: 'PERRO', especieNombre: 'Perro', raza: null, sexo: 'MACHO', edadMeses: 30, tamano: 'MEDIANO',
    vacunado: true, esterilizado: false, estado: 'DISPONIBLE', descripcion: 'Muy cariñoso con todos', estadoSalud: null, caracter: null,
    createdAt: '2026-11-20T10:00:00.000Z', fotos: [], portadaUrl: null,
    clinica: { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1150', telefono: null },
  });
  vi.mocked(listarAdopciones).mockResolvedValue(VACIO);
  vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(VACIO);
  vi.mocked(resumenSolicitudesAdopcion).mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  vi.mocked(listarFavoritos).mockResolvedValue([]);
  vi.mocked(listarMascotas).mockResolvedValue([]);
  vi.mocked(obtenerMascota).mockResolvedValue({ id: 'm1', nombre: 'Firulais', especie: 'Perro', raza: null });
  vi.mocked(historialMascota).mockResolvedValue({ data: [], meta: { total: 0 } });
});

const titulo = (nombre) => screen.findByRole('heading', { level: 1, name: nombre });

describe('AppRouter: todas las rutas del plan son navegables', () => {
  it.each([
    ['/', null, 'El mejor cuidado para quien más te quiere.'],
    ['/clinicas', null, 'Buscar clínicas'],
    ['/consejos', null, 'Consejos para su día a día'],
    ['/tienda', null, 'Tienda de productos'],
    ['/403', null, 'Acceso no autorizado'],
    ['/ruta-que-no-existe', null, 'Página no encontrada'],
    ['/login', null, 'Iniciar sesión'],
    ['/registro', null, 'Crear cuenta'],
    ['/c/patitas-felices', null, 'Veterinaria Patitas Felices'],
    ['/c/patitas-felices/tienda', null, 'Veterinaria Patitas Felices'],
    ['/c/patitas-felices/adopcion', null, 'Veterinaria Patitas Felices'],
    ['/c/patitas-felices/consejos', null, 'Veterinaria Patitas Felices'],
    ['/adopcion', null, 'Adopta una mascota'],
    ['/adopcion/a1', null, 'Rocky'],
    ['/c/patitas-felices/reservar', 'CLIENTE', 'Reservar cita'],
    ['/cuenta', 'CLIENTE', 'Hola, Usuario'],
    ['/cuenta/citas', 'CLIENTE', 'Mis citas'],
    ['/cuenta/pedidos', 'CLIENTE', 'Mis pedidos'],
    ['/cuenta/adopciones', 'CLIENTE', 'Mis solicitudes de adopción'],
    ['/cuenta/favoritos', 'CLIENTE', 'Mis favoritas'],
    ['/cuenta/mascotas', 'CLIENTE', 'Mis mascotas'],
    ['/cuenta/mascotas/m1/historial', 'CLIENTE', 'Historial clínico'],
    ['/cuenta/password', 'CLIENTE', 'Contraseña'],
    ['/panel', 'ADMIN_CLINICA', 'Inicio'],
    ['/panel', 'VETERINARIO', 'Inicio'],
    ['/panel/solicitudes', 'ADMIN_CLINICA', 'Solicitudes'],
    ['/panel/solicitudes', 'VETERINARIO', 'Solicitudes'],
    ['/panel/citas', 'ADMIN_CLINICA', 'Citas de la clínica'],
    ['/panel/servicios', 'ADMIN_CLINICA', 'Servicios'],
    ['/panel/servicios', 'VETERINARIO', 'Servicios'],
    ['/panel/productos', 'ADMIN_CLINICA', 'Productos'],
    ['/panel/productos', 'VETERINARIO', 'Productos'],
    ['/panel/pedidos', 'ADMIN_CLINICA', 'Pedidos'],
    ['/panel/pedidos', 'VETERINARIO', 'Pedidos'],
    ['/panel/adopciones', 'ADMIN_CLINICA', 'Mascotas en adopción'],
    ['/panel/adopciones', 'VETERINARIO', 'Mascotas en adopción'],
    ['/panel/solicitudes-adopcion', 'ADMIN_CLINICA', 'Solicitudes de adopción'],
    ['/panel/solicitudes-adopcion', 'VETERINARIO', 'Solicitudes de adopción'],
    ['/panel/equipo', 'ADMIN_CLINICA', 'Equipo'],
    ['/panel/horario', 'ADMIN_CLINICA', 'Horario de atención'],
    ['/panel/horario', 'VETERINARIO', 'Horario de atención'],
    ['/panel/recomendaciones', 'ADMIN_CLINICA', 'Recomendaciones'],
    ['/panel/recomendaciones', 'VETERINARIO', 'Recomendaciones'],
    ['/panel/password', 'ADMIN_CLINICA', 'Contraseña'],
    ['/panel/password', 'VETERINARIO', 'Contraseña'],
    ['/panel/marca', 'ADMIN_CLINICA', 'Configurar estilo'],
    ['/superadmin/clinicas', 'SUPER_ADMIN', 'Clínicas'],
    ['/superadmin/destacados', 'SUPER_ADMIN', 'Destacados y popularidad'],
    ['/superadmin/ficha', 'SUPER_ADMIN', 'Ficha informativa'],
    ['/superadmin/banners', 'SUPER_ADMIN', 'Banners'],
    ['/superadmin/usuarios', 'SUPER_ADMIN', 'Usuarios y permisos'],
    ['/superadmin/destacados', 'EDITOR_CONTENIDO', 'Destacados y popularidad'],
    ['/superadmin/banners', 'EDITOR_CONTENIDO', 'Banners'],
    ['/panel/productos/nuevo', 'ADMIN_CLINICA', 'Nuevo producto'],
    ['/panel/adopciones/nueva', 'ADMIN_CLINICA', 'Publicar una mascota'],
    ['/panel/adopciones/nueva', 'VETERINARIO', 'Publicar una mascota'],
    ['/panel/recomendaciones/nueva', 'ADMIN_CLINICA', 'Nueva recomendación'],
    ['/panel/recomendaciones/nueva', 'VETERINARIO', 'Nueva recomendación'],
  ])('%s como %s muestra «%s»', async (ruta, rol, encabezado) => {
    renderConProviders(<AppRouter />, { ruta, usuario: rol ? usuarioDePrueba(rol) : null });
    expect(await titulo(encabezado)).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(ruta);
  });

  it.each([
    ['/cuenta/citas', 'VETERINARIO'],
    ['/cuenta/mascotas', 'ADMIN_CLINICA'],
    ['/cuenta/pedidos', 'VETERINARIO'],
    ['/cuenta/pedidos', 'ADMIN_CLINICA'],
    ['/cuenta/adopciones', 'VETERINARIO'],
    ['/cuenta/favoritos', 'VETERINARIO'],
    ['/cuenta/favoritos', 'ADMIN_CLINICA'],
    ['/cuenta/adopciones', 'ADMIN_CLINICA'],
    ['/panel/adopciones', 'CLIENTE'],
    ['/panel/solicitudes-adopcion', 'CLIENTE'],
    ['/panel/solicitudes-adopcion', 'SUPER_ADMIN'],
    ['/panel/productos', 'CLIENTE'],
    ['/panel/pedidos', 'CLIENTE'],
    ['/panel/pedidos', 'SUPER_ADMIN'],
    ['/c/patitas-felices/reservar', 'ADMIN_CLINICA'],
    ['/panel', 'CLIENTE'],
    ['/panel/solicitudes', 'CLIENTE'],
    ['/panel/solicitudes', 'SUPER_ADMIN'],
    ['/panel/citas', 'VETERINARIO'],
    ['/panel/marca', 'VETERINARIO'],
    ['/panel/equipo', 'VETERINARIO'],
    ['/panel/equipo', 'CLIENTE'],
    ['/panel/horario', 'CLIENTE'],
    ['/panel/horario', 'SUPER_ADMIN'],
    ['/panel/recomendaciones', 'CLIENTE'],
    ['/panel/recomendaciones', 'SUPER_ADMIN'],
    ['/panel/password', 'CLIENTE'],
    ['/panel/password', 'SUPER_ADMIN'],
    ['/cuenta/password', 'VETERINARIO'],
    ['/cuenta/password', 'ADMIN_CLINICA'],
    ['/cuenta/mascotas/m1/historial', 'ADMIN_CLINICA'],
    ['/superadmin/clinicas', 'ADMIN_CLINICA'],
    ['/superadmin/destacados', 'ADMIN_CLINICA'],
    ['/superadmin/usuarios', 'VETERINARIO'],
    ['/superadmin/clinicas', 'EDITOR_CONTENIDO'],
    ['/superadmin/ficha', 'EDITOR_CONTENIDO'],
    ['/superadmin/usuarios', 'EDITOR_CONTENIDO'],
    ['/panel/agenda', 'EDITOR_CONTENIDO'],
    ['/cuenta/citas', 'EDITOR_CONTENIDO'],
    ['/panel/productos/nuevo', 'VETERINARIO'],
    ['/panel/productos/p1/editar', 'VETERINARIO'],
    ['/panel/adopciones/nueva', 'CLIENTE'],
    ['/panel/recomendaciones/nueva', 'CLIENTE'],
  ])('%s con el rol %s (ajeno) termina en /403', async (ruta, rol) => {
    renderConProviders(<AppRouter />, { ruta, usuario: usuarioDePrueba(rol) });
    expect(await titulo('Acceso no autorizado')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/403');
  });

  it.each([
    '/cuenta/citas',
    '/cuenta/pedidos',
    '/cuenta/adopciones',
    '/cuenta/favoritos',
    '/cuenta/password',
    '/cuenta/mascotas/m1/historial',
    '/panel/agenda',
    '/panel/solicitudes',
    '/panel/productos',
    '/panel/pedidos',
    '/panel/adopciones',
    '/panel/solicitudes-adopcion',
    '/panel/equipo',
    '/panel/horario',
    '/panel/recomendaciones',
    '/panel/password',
    '/superadmin/clinicas',
    '/superadmin/destacados',
    '/superadmin/ficha',
    '/superadmin/banners',
    '/superadmin/usuarios',
    '/panel/productos/nuevo',
    '/panel/adopciones/nueva',
    '/panel/recomendaciones/nueva',
    '/c/patitas-felices/reservar',
  ])(
    'sin sesión, %s lleva a /login?volver=<ruta>',
    async (ruta) => {
      renderConProviders(<AppRouter />, { ruta });
      expect(await titulo('Iniciar sesión')).toBeInTheDocument();
      expect(screen.getByTestId('ubicacion')).toHaveTextContent(`/login?volver=${encodeURIComponent(ruta)}`);
    },
  );

  it.each([
    ['CLIENTE', '/cuenta/citas'],
    ['SUPER_ADMIN', '/superadmin/clinicas'],
  ])('un %s con sesión que abre /login va a %s', async (rol, destino) => {
    renderConProviders(<AppRouter />, { ruta: '/login', usuario: usuarioDePrueba(rol) });
    expect(await screen.findByTestId('ubicacion')).toHaveTextContent(destino);
  });
});

describe('layouts', () => {
  it('el panel muestra el menú del rol y ya no anuncia módulos «próximos»', async () => {
    const { unmount } = renderConProviders(<AppRouter />, { ruta: '/panel', usuario: usuarioDePrueba('ADMIN_CLINICA') });
    await titulo('Inicio');
    const menuAdmin = screen.getAllByRole('navigation', { name: 'Panel de la clínica' })[0];
    const enlacesAdmin = Array.from(menuAdmin.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    // Secciones: Inicio · Reservas · Tienda · Adopción · Clínica (Equipo entre Servicios y Marca; Contraseña cierra el menú).
    expect(enlacesAdmin).toEqual([
      '/panel',
      '/panel/solicitudes',
      '/panel/agenda',
      '/panel/horario',
      '/panel/citas',
      '/panel/productos',
      '/panel/pedidos',
      '/panel/adopciones',
      '/panel/solicitudes-adopcion',
      '/panel/servicios',
      '/panel/recomendaciones',
      '/panel/equipo',
      '/panel/marca',
      '/panel/password',
    ]);
    expect(menuAdmin).toHaveTextContent('Equipo');
    expect(menuAdmin).toHaveTextContent('Contraseña');
    expect(screen.queryByText(/próximamente/i)).not.toBeInTheDocument();
    unmount();

    renderConProviders(<AppRouter />, { ruta: '/panel', usuario: usuarioDePrueba('VETERINARIO') });
    await titulo('Inicio');
    const menuVet = screen.getAllByRole('navigation', { name: 'Panel de la clínica' })[0];
    const enlacesVet = Array.from(menuVet.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(enlacesVet).toEqual([
      '/panel',
      '/panel/solicitudes',
      '/panel/agenda',
      '/panel/horario',
      '/panel/productos',
      '/panel/pedidos',
      '/panel/adopciones',
      '/panel/solicitudes-adopcion',
      '/panel/servicios',
      '/panel/recomendaciones',
      '/panel/password',
    ]);
    expect(menuVet).not.toHaveTextContent('Citas de la clínica');
    expect(menuVet).not.toHaveTextContent('Equipo');
    expect(menuVet).not.toHaveTextContent('Marca');
  });

  it('la cuenta del cliente tiene barra móvil con Buscar, Mis citas, Mascotas, Pedidos, Adopción y Salir (6 elementos, sin Contraseña)', async () => {
    const { user, auth } = renderConProviders(<AppRouter />, { ruta: '/cuenta/citas', usuario: usuarioDePrueba('CLIENTE') });
    await titulo('Mis citas');
    const barra = screen.getByRole('navigation', { name: 'Navegación móvil' });
    for (const texto of ['Buscar', 'Mis citas', 'Mascotas', 'Pedidos', 'Adopción', 'Salir']) expect(barra).toHaveTextContent(texto);
    expect(barra.querySelectorAll('a, button')).toHaveLength(6);
    expect(barra).not.toHaveTextContent('Contraseña');

    await user.click(screen.getAllByRole('button', { name: 'Salir' })[0]);
    expect(auth.logout).toHaveBeenCalled();
  });

  it('la cuenta del cliente enlaza «Contraseña» en la barra superior (desde md) y en la cabecera móvil', async () => {
    renderConProviders(<AppRouter />, { ruta: '/cuenta/citas', usuario: usuarioDePrueba('CLIENTE') });
    await titulo('Mis citas');
    const superior = screen.getByRole('navigation', { name: 'Mi cuenta' });
    expect(within(superior).getByRole('link', { name: 'Contraseña' })).toHaveAttribute('href', '/cuenta/password');
    // El enlace de la cabecera móvil (oculto desde md con CSS) también apunta a la misma página.
    const enlaces = screen.getAllByRole('link', { name: 'Contraseña' });
    expect(enlaces).toHaveLength(2);
    for (const enlace of enlaces) expect(enlace).toHaveAttribute('href', '/cuenta/password');
  });

  it('el enlace «Contraseña» del cliente lleva a la página y el del personal, a la suya', async () => {
    const { user, unmount } = renderConProviders(<AppRouter />, { ruta: '/cuenta/citas', usuario: usuarioDePrueba('CLIENTE') });
    await titulo('Mis citas');
    await user.click(screen.getAllByRole('link', { name: 'Contraseña' })[0]);
    expect(await titulo('Contraseña')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/cuenta/password');
    unmount();

    const staff = renderConProviders(<AppRouter />, { ruta: '/panel', usuario: usuarioDePrueba('VETERINARIO') });
    await titulo('Inicio');
    await staff.user.click(
      within(screen.getAllByRole('navigation', { name: 'Panel de la clínica' })[0]).getByRole('link', { name: 'Contraseña' }),
    );
    expect(await titulo('Contraseña')).toBeInTheDocument();
    expect(screen.getByTestId('ubicacion')).toHaveTextContent('/panel/password');
  });

  it('la ficha de una clínica (plantilla Consultorio) usa la cabecera de la plataforma y titula con el nombre de la clínica', async () => {
    renderConProviders(<AppRouter />, { ruta: '/c/patitas-felices' });
    expect(await titulo('Veterinaria Patitas Felices')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Secciones' })).toBeInTheDocument();
    expect(obtenerClinicaPorSlug).toHaveBeenCalledWith('patitas-felices', expect.anything());
  });

  it('los layouts incluyen el enlace "Saltar al contenido" y un <main id="contenido">', async () => {
    renderConProviders(<AppRouter />, { ruta: '/clinicas' });
    await titulo('Buscar clínicas');
    expect(screen.getByRole('link', { name: 'Saltar al contenido' })).toHaveAttribute('href', '#contenido');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'contenido');
  });

  it('el 403 ofrece "Ir a mi inicio" y "Cerrar sesión"; el 404, "Ir al buscador"', async () => {
    const { user, auth, unmount } = renderConProviders(<AppRouter />, { ruta: '/403', usuario: usuarioDePrueba('CLIENTE') });
    await titulo('Acceso no autorizado');
    expect(screen.getByRole('link', { name: 'Ir a mi inicio' })).toHaveAttribute('href', '/cuenta/citas');
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(auth.logout).toHaveBeenCalled();
    unmount();

    renderConProviders(<AppRouter />, { ruta: '/no-existe' });
    await titulo('Página no encontrada');
    expect(screen.getByRole('link', { name: 'Ir al buscador' })).toHaveAttribute('href', '/');
  });
});
