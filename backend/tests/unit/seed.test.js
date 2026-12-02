'use strict';

// prisma/seed.js ejecutado contra un PrismaClient FALSO en memoria (sin PostgreSQL).
//
// El seed arranca solo al hacer require (llama a main() y termina con prisma.$disconnect()), así que
// el test sustituye '@prisma/client' con jest.mock, carga el archivo dentro de jest.isolateModules
// (cada carga es una ejecución nueva del seed) y espera a que el seed llame a $disconnect.
//
// Se ejecuta DOS veces sobre la misma "base" para comprobar la idempotencia y, después, se verifican
// las reglas de tenancy, los hashes bcrypt, las clínicas y los catálogos de servicios.

const crypto = require('crypto');
const path = require('path');
const bcrypt = require('bcryptjs');
const { ICONOS } = require('../../src/constants/iconos');
const { esEtiquetaValida } = require('../../src/constants/etiquetas');
const { PLANTILLA_FICHA } = require('../../src/constants/estados');
const { CLAVES_ESPECIE } = require('../../src/constants/especies');
const { MAX_FOTOS_ADOPCION } = require('../../src/constants/tienda');

const RUTA_SEED = path.resolve(__dirname, '../../prisma/seed.js');
const PASSWORD_DEV = 'Demo1234';

// ---------------------------------------------------------------------------
// PrismaClient falso: solo lo que usa el seed (upsert por email/slug/clinicaId_nombre/clinicaId_etiqueta, findFirst, create).
// Las variables que usa la fábrica de jest.mock deben llamarse mock*.
// ---------------------------------------------------------------------------

let mockDb;
let mockAlDesconectar;

const mockClaveUnica = (where) => {
  if (where.email !== undefined) return (fila) => fila.email === where.email;
  if (where.slug !== undefined) return (fila) => fila.slug === where.slug;
  if (where.clinicaId_nombre !== undefined) {
    const { clinicaId, nombre } = where.clinicaId_nombre;
    return (fila) => fila.clinicaId === clinicaId && fila.nombre === nombre;
  }
  if (where.clinicaId_etiqueta !== undefined) {
    const { clinicaId, etiqueta } = where.clinicaId_etiqueta;
    return (fila) => fila.clinicaId === clinicaId && fila.etiqueta === etiqueta;
  }
  if (where.clienteId_clinicaId !== undefined) {
    const { clienteId, clinicaId } = where.clienteId_clinicaId;
    return (fila) => fila.clienteId === clienteId && fila.clinicaId === clinicaId;
  }
  throw new Error(`PrismaClient falso: where no soportado ${JSON.stringify(where)}`);
};

const mockDelegado = (tabla) => ({
  async upsert({ where, create, update }) {
    const existente = mockDb[tabla].find(mockClaveUnica(where));
    if (existente) return Object.assign(existente, update);
    const fila = { id: crypto.randomUUID(), ...create };
    mockDb[tabla].push(fila);
    return fila;
  },
  async findFirst({ where }) {
    return mockDb[tabla].find((fila) => Object.entries(where).every(([k, v]) => fila[k] === v)) ?? null;
  },
  async create({ data }) {
    const fila = { id: crypto.randomUUID(), ...data };
    mockDb[tabla].push(fila);
    return fila;
  },
  async update({ where, data }) {
    const existente = mockDb[tabla].find((fila) => fila.id === where.id);
    if (!existente) throw new Error(`PrismaClient falso: ${tabla}.update sin fila ${where.id}`);
    return Object.assign(existente, data);
  },
});

class MockPrismaClient {
  constructor() {
    this.usuario = mockDelegado('usuario');
    this.clinica = mockDelegado('clinica');
    this.clinicaEspecialidad = mockDelegado('clinicaEspecialidad');
    this.servicio = mockDelegado('servicio');
    this.mascota = mockDelegado('mascota');
    this.producto = mockDelegado('producto');
    this.pedido = mockDelegado('pedido');
    this.pedidoItem = mockDelegado('pedidoItem');
    this.mascotaAdopcion = mockDelegado('mascotaAdopcion');
    this.fotoAdopcion = mockDelegado('fotoAdopcion');
    this.solicitudAdopcion = mockDelegado('solicitudAdopcion');
    this.favoritoClinica = mockDelegado('favoritoClinica');
    this.recomendacion = mockDelegado('recomendacion');
  }

  async $disconnect() {
    if (mockAlDesconectar) mockAlDesconectar();
  }
}

jest.mock('@prisma/client', () => ({ PrismaClient: MockPrismaClient }));

// ---------------------------------------------------------------------------
// Ejecución del seed
// ---------------------------------------------------------------------------

/**
 * Carga prisma/seed.js (una ejecución completa), silencia su salida y devuelve la tabla de
 * credenciales que imprime con console.table. Falla si el seed registra un error.
 */
async function ejecutarSeed() {
  const exitCodeAntes = process.exitCode;
  const terminado = new Promise((resolve) => {
    mockAlDesconectar = resolve;
  });

  const tablas = [];
  const errores = [];
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  const tabla = jest.spyOn(console, 'table').mockImplementation((datos) => tablas.push(datos));
  const error = jest.spyOn(console, 'error').mockImplementation((...args) => errores.push(args));

  try {
    jest.isolateModules(() => {
      require(RUTA_SEED); // arranca main(); termina con prisma.$disconnect()
    });
    await terminado;
  } finally {
    log.mockRestore();
    tabla.mockRestore();
    error.mockRestore();
  }

  if (errores.length > 0) {
    process.exitCode = exitCodeAntes; // el seed marca process.exitCode = 1 al fallar: no contaminar el de Jest
    throw new Error(`El seed registró un error: ${errores[0].map(String).join(' ')}`);
  }
  expect(process.exitCode).toBe(exitCodeAntes);
  return { credenciales: tablas[0] };
}

const contar = () => Object.fromEntries(Object.entries(mockDb).map(([tabla, filas]) => [tabla, filas.length]));
const idsDe = (tabla) => mockDb[tabla].map((fila) => fila.id).sort();
const idsDeTodas = () => Object.fromEntries(Object.keys(mockDb).map((tabla) => [tabla, idsDe(tabla)]));

describe('prisma/seed.js (PrismaClient simulado en memoria)', () => {
  let conteoTras1;
  let conteoTras2;
  let idsTras1;
  let idsTras2;
  let credenciales;

  beforeAll(async () => {
    mockDb = {
      usuario: [],
      clinica: [],
      clinicaEspecialidad: [],
      servicio: [],
      mascota: [],
      producto: [],
      pedido: [],
      pedidoItem: [],
      mascotaAdopcion: [],
      fotoAdopcion: [],
      solicitudAdopcion: [],
      favoritoClinica: [],
      recomendacion: [],
    };

    await ejecutarSeed();
    conteoTras1 = contar();
    idsTras1 = idsDeTodas();

    ({ credenciales } = await ejecutarSeed());
    conteoTras2 = contar();
    idsTras2 = idsDeTodas();
  });

  const usuariosPorRol = (rol) => mockDb.usuario.filter((u) => u.rol === rol);
  const serviciosDe = (clinica) => mockDb.servicio.filter((s) => s.clinicaId === clinica.id);

  describe('idempotencia', () => {
    it('ejecutarlo dos veces deja las mismas cantidades (8 usuarios, 2 clínicas, 5 especialidades, 13 servicios, 1 mascota, 13 productos, 8 mascotas en adopción con 15 fotos, 1 pedido de 2 ítems, 1 solicitud, 1 favorito y 14 recomendaciones)', () => {
      expect(conteoTras1).toEqual({
        usuario: 8,
        clinica: 2,
        clinicaEspecialidad: 5,
        servicio: 13,
        mascota: 1,
        producto: 13,
        pedido: 1,
        pedidoItem: 2,
        mascotaAdopcion: 8,
        fotoAdopcion: 15,
        solicitudAdopcion: 1,
        favoritoClinica: 1,
        recomendacion: 14,
      });
      expect(conteoTras2).toEqual(conteoTras1);
    });

    it('la segunda ejecución actualiza las mismas filas: los ids no cambian', () => {
      expect(idsTras2).toEqual(idsTras1);
    });

    it('imprime la tabla de credenciales con las 8 cuentas y la contraseña de desarrollo', () => {
      expect(credenciales).toHaveLength(8);
      expect(credenciales.every((c) => c.password === PASSWORD_DEV)).toBe(true);
      expect(new Set(credenciales.map((c) => c.email)).size).toBe(8);
    });
  });

  describe('usuarios y regla de tenancy', () => {
    it('hay 1 SUPER_ADMIN, 2 ADMIN_CLINICA, 4 VETERINARIO y 1 CLIENTE', () => {
      expect(usuariosPorRol('SUPER_ADMIN')).toHaveLength(1);
      expect(usuariosPorRol('ADMIN_CLINICA')).toHaveLength(2);
      expect(usuariosPorRol('VETERINARIO')).toHaveLength(4);
      expect(usuariosPorRol('CLIENTE')).toHaveLength(1);
    });

    it('SUPER_ADMIN y CLIENTE no tienen clinicaId (cuentas globales)', () => {
      for (const u of [...usuariosPorRol('SUPER_ADMIN'), ...usuariosPorRol('CLIENTE')]) {
        expect([u.email, u.clinicaId ?? null]).toEqual([u.email, null]);
      }
    });

    it('ADMIN_CLINICA y VETERINARIO sí tienen clinicaId, y es el de una clínica existente', () => {
      const idsClinicas = mockDb.clinica.map((c) => c.id);
      for (const u of [...usuariosPorRol('ADMIN_CLINICA'), ...usuariosPorRol('VETERINARIO')]) {
        expect(idsClinicas).toContain(u.clinicaId);
      }
    });

    it('cada clínica tiene 1 administrador y 2 veterinarios', () => {
      for (const clinica of mockDb.clinica) {
        expect(usuariosPorRol('ADMIN_CLINICA').filter((u) => u.clinicaId === clinica.id)).toHaveLength(1);
        expect(usuariosPorRol('VETERINARIO').filter((u) => u.clinicaId === clinica.id)).toHaveLength(2);
      }
    });

    it('todas las cuentas están activas y con el email normalizado (minúsculas, sin espacios) y único', () => {
      const emails = mockDb.usuario.map((u) => u.email);
      expect(new Set(emails).size).toBe(emails.length);
      for (const u of mockDb.usuario) {
        expect(u.activo).toBe(true);
        expect(u.email).toBe(u.email.trim().toLowerCase());
      }
    });

    it('la contraseña se guarda como hash bcrypt (nunca en texto plano) y valida con Demo1234', () => {
      for (const u of mockDb.usuario) {
        expect(u.password).not.toBe(PASSWORD_DEV);
        expect(u.password).toMatch(/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/);
      }
      // Todas las cuentas comparten un único hash: basta una comparación por hash distinto (bcrypt es lento).
      for (const hash of new Set(mockDb.usuario.map((u) => u.password))) {
        expect(bcrypt.compareSync(PASSWORD_DEV, hash)).toBe(true);
      }
      expect(bcrypt.compareSync('otra-clave', mockDb.usuario[0].password)).toBe(false);
    });
  });

  describe('clínicas', () => {
    it('son dos clínicas ACTIVAS con slug y nombre distintos', () => {
      expect(mockDb.clinica).toHaveLength(2);
      const [a, b] = mockDb.clinica;
      expect(a.slug).not.toBe(b.slug);
      expect(a.nombre).not.toBe(b.nombre);
      expect([a.estado, b.estado]).toEqual(['ACTIVA', 'ACTIVA']);
    });

    it('tienen coordenadas reales y distintas entre sí (Decimal(9,6): dentro de rango y con ≤ 6 decimales)', () => {
      const [a, b] = mockDb.clinica;
      for (const c of [a, b]) {
        expect(typeof c.latitud).toBe('number');
        expect(typeof c.longitud).toBe('number');
        expect(c.latitud).toBeGreaterThanOrEqual(-90);
        expect(c.latitud).toBeLessThanOrEqual(90);
        expect(c.longitud).toBeGreaterThanOrEqual(-180);
        expect(c.longitud).toBeLessThanOrEqual(180);
        expect(Math.round(c.latitud * 1e6) / 1e6).toBe(c.latitud);
        expect(Math.round(c.longitud * 1e6) / 1e6).toBe(c.longitud);
      }
      expect(a.latitud).not.toBe(b.latitud);
      expect(a.longitud).not.toBe(b.longitud);
    });

    it('tienen colores (formato #RRGGBB) distintos entre clínicas: marca blanca por tenant', () => {
      const [a, b] = mockDb.clinica;
      for (const c of [a, b]) {
        expect(c.colorPrimario).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(c.colorSecundario).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
      expect(a.colorPrimario).not.toBe(b.colorPrimario);
      expect(a.colorSecundario).not.toBe(b.colorSecundario);
    });
  });

  describe('servicios', () => {
    it('cada clínica tiene su propio catálogo de al menos 5 servicios, con nombres únicos dentro de la clínica', () => {
      for (const clinica of mockDb.clinica) {
        const nombres = serviciosDe(clinica).map((s) => s.nombre);
        expect(nombres.length).toBeGreaterThanOrEqual(5);
        expect(new Set(nombres.map((n) => n.toLowerCase())).size).toBe(nombres.length);
      }
    });

    it('los catálogos son distintos: una clínica ofrece peluquería y la otra no', () => {
      const [a, b] = mockDb.clinica.map((c) => serviciosDe(c).map((s) => s.nombre));
      const conPeluqueria = (nombres) => nombres.some((n) => /peluquer/i.test(n));
      expect(conPeluqueria(a)).not.toBe(conPeluqueria(b));
      expect(a).not.toEqual(b);
    });

    it('todos los nombreIcono están en la lista blanca de src/constants/iconos.js', () => {
      expect(mockDb.servicio.length).toBeGreaterThan(0);
      for (const s of mockDb.servicio) {
        expect([s.nombre, ICONOS.includes(s.nombreIcono)]).toEqual([s.nombre, true]);
      }
    });

    it('duración entre 5 y 480 min y múltiplo de 5, precio >= 0 y servicios activos', () => {
      for (const s of mockDb.servicio) {
        expect(Number.isInteger(s.duracionMin)).toBe(true);
        expect(s.duracionMin).toBeGreaterThanOrEqual(5);
        expect(s.duracionMin).toBeLessThanOrEqual(480);
        expect(s.duracionMin % 5).toBe(0);
        expect(s.precio).toBeGreaterThanOrEqual(0);
        expect(s.activo).toBe(true);
      }
    });
  });

  describe('plantilla, especialidades y etiquetas (búsqueda por necesidad)', () => {
    const clinica = (slug) => mockDb.clinica.find((c) => c.slug === slug);
    const especialidadesDe = (slug) =>
      mockDb.clinicaEspecialidad.filter((e) => e.clinicaId === clinica(slug).id).map((e) => e.etiqueta).sort();

    it('cada clínica tiene plantilla válida: Patitas CLASICA y Wasi EDITORIAL', () => {
      expect(clinica('patitas-felices').plantilla).toBe(PLANTILLA_FICHA.CLASICA);
      expect(clinica('wasi-mascotas').plantilla).toBe(PLANTILLA_FICHA.EDITORIAL);
      for (const c of mockDb.clinica) expect(Object.values(PLANTILLA_FICHA)).toContain(c.plantilla);
    });

    it('Patitas se especializa en DERMATOLOGIA y CIRUGIA; Wasi en ODONTOLOGIA, EMERGENCIAS y EXOTICOS', () => {
      expect(especialidadesDe('patitas-felices')).toEqual(['CIRUGIA', 'DERMATOLOGIA']);
      expect(especialidadesDe('wasi-mascotas')).toEqual(['EMERGENCIAS', 'EXOTICOS', 'ODONTOLOGIA']);
    });

    it('las especialidades son claves del catálogo, sin repetir por clínica y como máximo 5 por clínica', () => {
      for (const e of mockDb.clinicaEspecialidad) expect([e.etiqueta, esEtiquetaValida(e.etiqueta)]).toEqual([e.etiqueta, true]);
      for (const c of mockDb.clinica) {
        const etiquetas = mockDb.clinicaEspecialidad.filter((e) => e.clinicaId === c.id).map((e) => e.etiqueta);
        expect(new Set(etiquetas).size).toBe(etiquetas.length);
        expect(etiquetas.length).toBeLessThanOrEqual(5);
        expect(etiquetas.length).toBeGreaterThan(0);
      }
    });

    it('todos los servicios tienen una etiqueta válida del catálogo', () => {
      for (const s of mockDb.servicio) expect([s.nombre, esEtiquetaValida(s.etiqueta)]).toEqual([s.nombre, true]);
    });

    it('las etiquetas de servicio concuerdan con su nombre (p. ej. Vacunación -> VACUNACION, Rayos X -> IMAGENES)', () => {
      const etiquetaDe = (slug, nombre) => serviciosDe(clinica(slug)).find((s) => s.nombre === nombre).etiqueta;
      expect(etiquetaDe('patitas-felices', 'Vacunación')).toBe('VACUNACION');
      expect(etiquetaDe('patitas-felices', 'Peluquería y baño')).toBe('PELUQUERIA');
      expect(etiquetaDe('patitas-felices', 'Teleconsulta')).toBe('TELEMEDICINA');
      expect(etiquetaDe('wasi-mascotas', 'Rayos X')).toBe('IMAGENES');
      expect(etiquetaDe('wasi-mascotas', 'Odontología veterinaria')).toBe('ODONTOLOGIA');
      expect(etiquetaDe('wasi-mascotas', 'Emergencias')).toBe('EMERGENCIAS');
    });

    it('no se siembran citas demo (el seed no toca la tabla de citas)', () => {
      expect(mockDb.cita).toBeUndefined();
    });
  });

  describe('tienda, adopción y actividad del cliente demo', () => {
    const clinica = (slug) => mockDb.clinica.find((c) => c.slug === slug);
    const productosDe = (slug) => mockDb.producto.filter((p) => p.clinicaId === clinica(slug).id);
    const mascotasDe = (slug) => mockDb.mascotaAdopcion.filter((m) => m.clinicaId === clinica(slug).id);
    const fotosDe = (mascota) => mockDb.fotoAdopcion.filter((f) => f.mascotaAdopcionId === mascota.id);
    const CLAVE_IMAGEN = /^(productos|adopciones)\/[0-9a-f-]{36}\.png$/;

    it('cada clínica tiene su propio catálogo de productos (nombres únicos por clínica y distintos entre clínicas)', () => {
      const a = productosDe('patitas-felices').map((p) => p.nombre);
      const b = productosDe('wasi-mascotas').map((p) => p.nombre);
      expect(a).toHaveLength(6);
      expect(b).toHaveLength(7);
      expect(new Set(a).size).toBe(a.length);
      expect(new Set(b).size).toBe(b.length);
      expect(a.filter((n) => b.includes(n))).toEqual([]);
    });

    it('los productos cumplen las reglas del esquema: categoría válida, precio >= 0, stock entero >= 0 y descripción corta', () => {
      const categorias = ['ALIMENTO', 'ACCESORIO', 'HIGIENE', 'MEDICAMENTO_VENTA_LIBRE', 'OTRO'];
      for (const p of mockDb.producto) {
        expect(categorias).toContain(p.categoria);
        expect(p.precio).toBeGreaterThanOrEqual(0);
        expect(Math.round(p.precio * 100) / 100).toBe(p.precio);
        expect(Number.isInteger(p.stock)).toBe(true);
        expect(p.stock).toBeGreaterThanOrEqual(0);
        expect(p.nombre.length).toBeLessThanOrEqual(100);
        expect(p.descripcion.length).toBeLessThanOrEqual(1000);
      }
    });

    it('hay variedad para probar la interfaz: cada clínica tiene un producto agotado y uno inactivo', () => {
      for (const slug of ['patitas-felices', 'wasi-mascotas']) {
        expect(productosDe(slug).some((p) => p.stock === 0 && p.activo)).toBe(true);
        expect(productosDe(slug).some((p) => !p.activo)).toBe(true);
        expect(new Set(productosDe(slug).map((p) => p.categoria)).size).toBeGreaterThanOrEqual(3);
      }
    });

    it('todos los productos tienen una imagen (clave productos/<uuid>.png) y no se regeneran en la 2.ª ejecución', () => {
      for (const p of mockDb.producto) expect(p.imagenClave).toMatch(CLAVE_IMAGEN);
      expect(mockDb.producto.every((p) => p.imagenClave.startsWith('productos/'))).toBe(true);
      expect(new Set(mockDb.producto.map((p) => p.imagenClave)).size).toBe(mockDb.producto.length);
    });

    it('cada clínica publica 4 mascotas en adopción en los tres estados, con datos válidos', () => {
      for (const slug of ['patitas-felices', 'wasi-mascotas']) {
        const mascotas = mascotasDe(slug);
        expect(mascotas).toHaveLength(4);
        expect(mascotas.map((m) => m.estado).sort()).toEqual(['ADOPTADA', 'DISPONIBLE', 'DISPONIBLE', 'EN_PROCESO']);
        expect(new Set(mascotas.map((m) => m.nombre)).size).toBe(4);
      }
      for (const m of mockDb.mascotaAdopcion) {
        expect(CLAVES_ESPECIE).toContain(m.especie);
        expect(['MACHO', 'HEMBRA']).toContain(m.sexo);
        expect(['PEQUENO', 'MEDIANO', 'GRANDE']).toContain(m.tamano);
        expect(Number.isInteger(m.edadMeses) && m.edadMeses >= 0 && m.edadMeses <= 360).toBe(true);
        expect(m.descripcion.length).toBeGreaterThan(20);
        expect(m.descripcion.length).toBeLessThanOrEqual(2000);
        expect(typeof m.vacunado).toBe('boolean');
        expect(typeof m.esterilizado).toBe('boolean');
      }
    });

    it('solo las ADOPTADAS tienen adoptadaEn; hay perros, gatos y otra especie', () => {
      for (const m of mockDb.mascotaAdopcion) expect([m.nombre, m.adoptadaEn instanceof Date]).toEqual([m.nombre, m.estado === 'ADOPTADA']);
      expect(new Set(mockDb.mascotaAdopcion.map((m) => m.especie))).toEqual(new Set(['PERRO', 'GATO', 'CONEJO', 'AVE']));
    });

    it('cada mascota tiene entre 1 y 4 fotos, con orden 0..n-1 sin huecos (la 0 es la portada) y claves adopciones/<uuid>.png', () => {
      for (const m of mockDb.mascotaAdopcion) {
        const fotos = fotosDe(m).sort((x, y) => x.orden - y.orden);
        expect(fotos.length).toBeGreaterThanOrEqual(1);
        expect(fotos.length).toBeLessThanOrEqual(MAX_FOTOS_ADOPCION);
        expect(fotos.map((f) => f.orden)).toEqual(fotos.map((_, i) => i));
        for (const f of fotos) expect(f.clave).toMatch(CLAVE_IMAGEN);
      }
      expect(Math.max(...mockDb.mascotaAdopcion.map((m) => fotosDe(m).length))).toBe(4); // una con galería completa
    });

    it('el cliente demo tiene un pedido PENDIENTE en Patitas con su total calculado en céntimos y sus ítems copiados', () => {
      const [cliente] = usuariosPorRol('CLIENTE');
      const [pedido, ...otros] = mockDb.pedido;
      expect(otros).toEqual([]);
      expect(pedido).toMatchObject({ clienteId: cliente.id, clinicaId: clinica('patitas-felices').id, metodoPago: 'YAPE_PLIN' });
      const items = mockDb.pedidoItem.filter((i) => i.pedidoId === pedido.id);
      expect(items.map((i) => [i.nombreProducto, i.cantidad]).sort()).toEqual([
        ['Alimento Gato Esterilizado 3 kg', 2],
        ['Shampoo hipoalergénico 250 ml', 1],
      ]);
      const suma = items.reduce((acc, i) => acc + Math.round(i.precioUnitario * 100) * i.cantidad, 0) / 100;
      expect(pedido.total).toBe(suma);
      expect(pedido.total).toBe(178.9);
      for (const i of items) {
        const producto = mockDb.producto.find((p) => p.id === i.productoId);
        expect(producto.clinicaId).toBe(pedido.clinicaId); // un pedido tiene productos de una sola clínica
        expect(i.precioUnitario).toBe(producto.precio);
      }
    });

    it('un pedido PENDIENTE no descuenta stock: el stock queda con el valor de demo', () => {
      const alimento = mockDb.producto.find((p) => p.nombre === 'Alimento Gato Esterilizado 3 kg');
      expect(alimento.stock).toBe(20);
    });

    it('el cliente demo tiene una solicitud de adopción sobre una mascota DISPONIBLE de Wasi (Canela) y un favorito', () => {
      const [cliente] = usuariosPorRol('CLIENTE');
      expect(mockDb.solicitudAdopcion).toHaveLength(1);
      const [solicitud] = mockDb.solicitudAdopcion;
      const canela = mockDb.mascotaAdopcion.find((m) => m.id === solicitud.mascotaAdopcionId);
      expect(canela).toMatchObject({ nombre: 'Canela', estado: 'DISPONIBLE', clinicaId: clinica('wasi-mascotas').id });
      expect(solicitud).toMatchObject({ clienteId: cliente.id, telefonoContacto: '+51 999 111 222' });
      expect(solicitud.mensaje.length).toBeGreaterThanOrEqual(10);
      expect(mockDb.favoritoClinica).toEqual([expect.objectContaining({ clienteId: cliente.id, clinicaId: clinica('patitas-felices').id })]);
    });
  });

  describe('recomendaciones por especie', () => {
    const { CLAVES_ESPECIE } = require('../../src/constants/especies');
    const { CATEGORIA_RECOMENDACION, TITULO_MIN, TITULO_MAX, CONTENIDO_MIN, CONTENIDO_MAX } = require('../../src/constants/recomendaciones');
    const { contieneHtml } = require('../../src/modules/recomendaciones/recomendacion.rules');
    const clinica = (slug) => mockDb.clinica.find((c) => c.slug === slug);
    const recomendacionesDe = (slug) => mockDb.recomendacion.filter((r) => r.clinicaId === clinica(slug).id);

    it('cada clínica tiene las suyas, escritas por veterinarios de ESA clínica (los dos de cada una escriben)', () => {
      for (const slug of ['patitas-felices', 'wasi-mascotas']) {
        const lista = recomendacionesDe(slug);
        expect(lista.length).toBeGreaterThanOrEqual(6);
        const autores = new Set(lista.map((r) => r.autorId));
        expect(autores.size).toBe(2);
        for (const autorId of autores) {
          const autor = mockDb.usuario.find((u) => u.id === autorId);
          expect(autor).toMatchObject({ rol: 'VETERINARIO', clinicaId: clinica(slug).id });
        }
      }
    });

    it('cumplen las reglas del esquema: especie y categoría válidas, textos dentro de los límites y sin HTML', () => {
      for (const r of mockDb.recomendacion) {
        expect(CLAVES_ESPECIE).toContain(r.especie);
        expect(Object.values(CATEGORIA_RECOMENDACION)).toContain(r.categoria);
        expect(r.titulo.length).toBeGreaterThanOrEqual(TITULO_MIN);
        expect(r.titulo.length).toBeLessThanOrEqual(TITULO_MAX);
        expect(r.contenido.length).toBeGreaterThanOrEqual(CONTENIDO_MIN);
        expect(r.contenido.length).toBeLessThanOrEqual(CONTENIDO_MAX);
        expect(contieneHtml(r.titulo) || contieneHtml(r.contenido)).toBe(false);
        expect(typeof r.activa).toBe('boolean');
      }
    });

    it('hay variedad para probar la ficha y el panel: varias especies y categorías por clínica y una recomendación oculta', () => {
      for (const slug of ['patitas-felices', 'wasi-mascotas']) {
        const lista = recomendacionesDe(slug);
        expect(new Set(lista.map((r) => r.especie)).size).toBeGreaterThanOrEqual(3);
        expect(new Set(lista.map((r) => r.categoria)).size).toBeGreaterThanOrEqual(3);
        expect(lista.some((r) => !r.activa)).toBe(true);
        expect(lista.some((r) => r.activa)).toBe(true);
      }
    });

    it('no se repiten (clínica, especie, categoría, título) tras ejecutarlo dos veces', () => {
      const claves = mockDb.recomendacion.map((r) => [r.clinicaId, r.especie, r.categoria, r.titulo].join('|'));
      expect(new Set(claves).size).toBe(claves.length);
    });
  });

  describe('cliente y mascota', () => {
    it('el CLIENTE tiene exactamente una mascota (no se duplica en la 2.ª ejecución)', () => {
      const [cliente] = usuariosPorRol('CLIENTE');
      const mascotas = mockDb.mascota.filter((m) => m.usuarioId === cliente.id);
      expect(mascotas).toHaveLength(1);
      expect(mascotas[0]).toMatchObject({ nombre: 'Firulais', especie: 'Perro' });
      expect(mascotas[0].fechaNacimiento).toBeInstanceOf(Date);
    });
  });
});
