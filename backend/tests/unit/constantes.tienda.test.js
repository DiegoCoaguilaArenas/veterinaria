'use strict';

// Constantes de la tienda y la adopción: deben coincidir con los enums de prisma/schema.prisma y con los límites
// decididos con el usuario (docs/PLAN_TIENDA_ADOPCION.md).

const fs = require('fs');
const path = require('path');
const tienda = require('../../src/constants/tienda');
const { ESPECIES_ADOPCION, CLAVES_ESPECIE, catalogoEspecies } = require('../../src/constants/especies');

const ESQUEMA = fs.readFileSync(path.resolve(__dirname, '../../prisma/schema.prisma'), 'utf8');

/** Valores de un enum del esquema Prisma. */
function valoresDeEnum(nombre) {
  const bloque = ESQUEMA.match(new RegExp(`enum ${nombre} \\{([^}]*)\\}`))[1];
  return bloque
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//') && !l.startsWith('@@'));
}

describe('constantes que espejan los enums de Prisma', () => {
  it.each([
    ['CategoriaProducto', tienda.CATEGORIA_PRODUCTO],
    ['EstadoPedido', tienda.ESTADO_PEDIDO],
    ['MetodoPagoPedido', tienda.METODO_PAGO],
    ['EstadoAdopcion', tienda.ESTADO_ADOPCION],
    ['SexoAdopcion', tienda.SEXO_ADOPCION],
    ['TamanoAdopcion', tienda.TAMANO_ADOPCION],
    ['EstadoSolicitudAdopcion', tienda.ESTADO_SOLICITUD_ADOPCION],
  ])('%s tiene exactamente los mismos valores que el esquema', (nombre, constante) => {
    expect(Object.values(constante).sort()).toEqual(valoresDeEnum(nombre).sort());
    expect(Object.entries(constante).every(([k, v]) => k === v)).toBe(true);
    expect(Object.isFrozen(constante)).toBe(true);
  });

  it('cada categoría tiene un nombre legible', () => {
    expect(Object.keys(tienda.NOMBRE_CATEGORIA).sort()).toEqual(Object.keys(tienda.CATEGORIA_PRODUCTO).sort());
    expect(Object.values(tienda.NOMBRE_CATEGORIA).every((n) => n.length > 2)).toBe(true);
  });

  it('los grupos de estados son subconjuntos de su enum', () => {
    expect(tienda.ESTADOS_PEDIDO_CON_STOCK).toEqual(['CONFIRMADO', 'LISTO']);
    expect(tienda.ESTADOS_ADOPCION_ABIERTOS).toEqual(['DISPONIBLE', 'EN_PROCESO']);
    expect(tienda.ESTADOS_ADOPCION_ABIERTOS).not.toContain(tienda.ESTADO_ADOPCION.ADOPTADA);
  });
});

describe('límites decididos con el usuario', () => {
  it('1 imagen por producto, 4 fotos por mascota, 5 pendientes por cliente, 20 ítems de máx. 20 unidades', () => {
    expect(tienda.MAX_IMAGENES_PRODUCTO).toBe(1);
    expect(tienda.MAX_FOTOS_ADOPCION).toBe(4);
    expect(tienda.MAX_PEDIDOS_PENDIENTES_CLIENTE).toBe(5);
    expect(tienda.MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE).toBe(5);
    expect(tienda.MAX_ITEMS_PEDIDO).toBe(20);
    expect(tienda.MAX_CANTIDAD_ITEM).toBe(20);
  });
});

describe('especies de adopción', () => {
  it('lista cerrada e inmutable con su nombre legible', () => {
    expect(CLAVES_ESPECIE).toEqual(['PERRO', 'GATO', 'CONEJO', 'AVE', 'OTRO']);
    expect(Object.isFrozen(ESPECIES_ADOPCION)).toBe(true);
    expect(Object.isFrozen(CLAVES_ESPECIE)).toBe(true);
  });

  it('catalogoEspecies devuelve [{ clave, nombre }] en el orden de la lista', () => {
    expect(catalogoEspecies()).toEqual([
      { clave: 'PERRO', nombre: 'Perro' },
      { clave: 'GATO', nombre: 'Gato' },
      { clave: 'CONEJO', nombre: 'Conejo' },
      { clave: 'AVE', nombre: 'Ave' },
      { clave: 'OTRO', nombre: 'Otro' },
    ]);
  });
});

describe('esquema Prisma: la migración nueva refleja el esquema y sus CHECK manuales', () => {
  const migraciones = path.resolve(__dirname, '../../prisma/migrations');
  const nombre = fs.readdirSync(migraciones).find((d) => d.endsWith('_tienda_adopcion'));
  const sql = fs.readFileSync(path.join(migraciones, nombre, 'migration.sql'), 'utf8');

  it('es UNA sola migración nueva, posterior a las dos primeras (después vienen horarios y recomendaciones)', () => {
    const todas = fs.readdirSync(migraciones).filter((d) => /^\d{14}_/.test(d)).sort();
    expect(todas).toHaveLength(9);
    expect(todas[2]).toBe(nombre);
    expect(todas[3]).toMatch(/_horarios_veterinario$/);
    expect(todas[4]).toMatch(/_recomendaciones$/);
    // Después: ficha informativa, contenido del inicio (rol de editor, banners y destacadas), reseñas e invitaciones.
    expect(todas[5]).toMatch(/_ficha_informativa$/);
    expect(todas[6]).toMatch(/_inicio_contenido$/);
    expect(todas[7]).toMatch(/_resenas$/);
    expect(todas[8]).toMatch(/_invitaciones$/);
  });

  it.each([
    'productos',
    'pedidos',
    'pedido_items',
    'mascotas_adopcion',
    'fotos_adopcion',
    'solicitudes_adopcion',
    'favoritos_clinicas',
  ])('crea la tabla %s', (tabla) => {
    expect(sql).toContain(`CREATE TABLE "${tabla}"`);
  });

  it.each([
    'categoria_producto',
    'estado_pedido',
    'metodo_pago_pedido',
    'estado_adopcion',
    'sexo_adopcion',
    'tamano_adopcion',
    'estado_solicitud_adopcion',
  ])('crea el tipo enumerado %s', (tipo) => {
    expect(sql).toContain(`CREATE TYPE "${tipo}"`);
  });

  it('incluye los CHECK que Prisma no expresa: stock >= 0, precio >= 0 y cantidad > 0', () => {
    expect(sql).toContain('CHECK ("stock" >= 0)');
    expect(sql).toContain('CHECK ("precio" >= 0)');
    expect(sql).toContain('CHECK ("cantidad" > 0)');
    expect(sql).toContain('CHECK ("precio_unitario" >= 0)');
    expect(sql).toContain('CHECK ("edad_meses" BETWEEN 0 AND 360)');
  });

  it('todas las claves foráneas son ON DELETE RESTRICT (las bajas son lógicas)', () => {
    const fks = sql.match(/ADD CONSTRAINT "[a-z_]+_fkey"[^;]*;/g);
    expect(fks).toHaveLength(11);
    for (const fk of fks) expect(fk).toContain('ON DELETE RESTRICT');
  });

  it('crea la unicidad de (clinica_id, nombre) en productos y de (cliente_id, clinica_id) en favoritos', () => {
    expect(sql).toContain('CREATE UNIQUE INDEX "productos_clinica_id_nombre_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "favoritos_clinicas_cliente_id_clinica_id_key"');
  });
});
