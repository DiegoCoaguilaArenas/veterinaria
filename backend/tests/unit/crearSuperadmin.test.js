'use strict';

// prisma/crear-superadmin.js con un PrismaClient FALSO mínimo (sin PostgreSQL).
// Solo se prueba la función exportada: el bloque `require.main === module` (PrismaClient real) no se ejecuta al importar.

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { crearSuperAdmin } = require('../../prisma/crear-superadmin');

const EMAIL = 'admin@vetsaas.example';
const PASSWORD = 'Clave-Segura-2026';

/** Prisma falso: solo usuario.findUnique (por email) y usuario.create. */
function crearPrismaFalso(filasIniciales = []) {
  const filas = [...filasIniciales];
  return {
    filas,
    usuario: {
      findUnique: jest.fn(async ({ where }) => filas.find((f) => f.email === where.email) ?? null),
      create: jest.fn(async ({ data }) => {
        const fila = { id: crypto.randomUUID(), ...data };
        filas.push(fila);
        return fila;
      }),
    },
  };
}

describe('prisma/crear-superadmin.js (PrismaClient simulado)', () => {
  it('crea un SUPER_ADMIN global, activo y con la contraseña como hash bcrypt (compare válido)', async () => {
    const prisma = crearPrismaFalso();

    await expect(crearSuperAdmin(prisma, { email: EMAIL, password: PASSWORD })).resolves.toEqual({ creado: true });

    expect(prisma.filas).toHaveLength(1);
    const [usuario] = prisma.filas;
    expect(usuario).toMatchObject({
      email: EMAIL,
      nombre: 'Super Administrador',
      rol: 'SUPER_ADMIN',
      clinicaId: null,
      activo: true,
    });
    expect(usuario.password).not.toBe(PASSWORD);
    expect(usuario.password).toMatch(/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/);
    expect(await bcrypt.compare(PASSWORD, usuario.password)).toBe(true);
    expect(await bcrypt.compare('otra-clave-123', usuario.password)).toBe(false);
  });

  it('normaliza el email (minúsculas y sin espacios) y usa el nombre indicado', async () => {
    const prisma = crearPrismaFalso();

    await crearSuperAdmin(prisma, { email: `  ${EMAIL.toUpperCase()} `, password: PASSWORD, nombre: '  Marta Ríos ' });

    expect(prisma.filas[0]).toMatchObject({ email: EMAIL, nombre: 'Marta Ríos' });
  });

  it('es idempotente: la segunda ejecución no crea nada ni restablece la contraseña', async () => {
    const prisma = crearPrismaFalso();
    await crearSuperAdmin(prisma, { email: EMAIL, password: PASSWORD });
    const hashOriginal = prisma.filas[0].password;

    await expect(crearSuperAdmin(prisma, { email: EMAIL, password: 'Otra-Clave-Distinta-1' })).resolves.toEqual({
      creado: false,
    });

    expect(prisma.filas).toHaveLength(1);
    expect(prisma.usuario.create).toHaveBeenCalledTimes(1);
    expect(prisma.filas[0].password).toBe(hashOriginal);
    expect(await bcrypt.compare(PASSWORD, prisma.filas[0].password)).toBe(true);
  });

  it('lanza si el email ya pertenece a un usuario con otro rol y no modifica nada', async () => {
    const prisma = crearPrismaFalso([{ id: 'u1', email: EMAIL, rol: 'CLIENTE', password: 'hash-original' }]);

    await expect(crearSuperAdmin(prisma, { email: EMAIL, password: PASSWORD })).rejects.toThrow(/CLIENTE/);

    expect(prisma.usuario.create).not.toHaveBeenCalled();
    expect(prisma.filas).toEqual([{ id: 'u1', email: EMAIL, rol: 'CLIENTE', password: 'hash-original' }]);
  });

  it.each([
    ['sin email', undefined],
    ['email vacío', '   '],
    ['email sin arroba', 'adminvetsaas.example'],
    ['email sin dominio', 'admin@'],
    ['email con espacios', 'ad min@vetsaas.example'],
    ['email demasiado largo', `${'a'.repeat(250)}@x.pe`],
    ['email que no es texto', 42],
  ])('lanza con %s y no toca la base', async (_caso, email) => {
    const prisma = crearPrismaFalso();

    await expect(crearSuperAdmin(prisma, { email, password: PASSWORD })).rejects.toThrow(/email/i);

    expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it.each([
    ['sin contraseña', undefined],
    ['contraseña de 7 caracteres', '1234567'],
    ['contraseña de 73 caracteres', 'a'.repeat(73)],
    ['contraseña que no es texto', 12345678],
  ])('lanza con %s y no toca la base', async (_caso, password) => {
    const prisma = crearPrismaFalso();

    await expect(crearSuperAdmin(prisma, { email: EMAIL, password })).rejects.toThrow(/contraseña/i);

    expect(prisma.usuario.create).not.toHaveBeenCalled();
  });

  it('acepta los límites de contraseña (8 y 72 caracteres)', async () => {
    const prisma = crearPrismaFalso();
    await expect(crearSuperAdmin(prisma, { email: EMAIL, password: 'a'.repeat(8) })).resolves.toEqual({ creado: true });

    const otro = crearPrismaFalso();
    await expect(crearSuperAdmin(otro, { email: EMAIL, password: 'a'.repeat(72) })).resolves.toEqual({ creado: true });
  });

  it('lanza si el nombre supera 100 caracteres', async () => {
    const prisma = crearPrismaFalso();

    await expect(
      crearSuperAdmin(prisma, { email: EMAIL, password: PASSWORD, nombre: 'N'.repeat(101) })
    ).rejects.toThrow(/nombre/i);
  });

  it('un nombre vacío o en blanco usa el nombre por defecto', async () => {
    const prisma = crearPrismaFalso();

    await crearSuperAdmin(prisma, { email: EMAIL, password: PASSWORD, nombre: '   ' });

    expect(prisma.filas[0].nombre).toBe('Super Administrador');
  });

  it('sin argumentos lanza por email inválido (no por un TypeError)', async () => {
    await expect(crearSuperAdmin(crearPrismaFalso())).rejects.toThrow(/email/i);
  });

  it('el mensaje de error nunca contiene la contraseña', async () => {
    const prisma = crearPrismaFalso([{ id: 'u1', email: EMAIL, rol: 'VETERINARIO' }]);

    const error = await crearSuperAdmin(prisma, { email: EMAIL, password: PASSWORD }).catch((e) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toContain(PASSWORD);
  });
});
