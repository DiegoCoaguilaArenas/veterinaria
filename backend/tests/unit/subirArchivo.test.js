'use strict';

// Middleware de subida (src/middlewares/subirArchivo.js): multer en memoria con límites estrictos y la traducción
// de sus errores a AppError. Se prueba sobre una app Express mínima con el errorHandler real (sin Prisma).

const express = require('express');
const request = require('supertest');
const multer = require('multer');
const errorHandler = require('../../src/middlewares/errorHandler');
const AppError = require('../../src/utils/AppError');
const { subirLogo, traducirErrorMulter, CAMPO_LOGO, MAX_BYTES_LOGO, LIMITES_LOGO } = require('../../src/middlewares/subirArchivo');
const { PNG_VALIDO, pngDeTamano } = require('../helpers/imagenes');

function crearApp() {
  const app = express();
  app.post('/subir', subirLogo(), (req, res) => {
    res.json({ tamano: req.file.size, campo: req.file.fieldname, nombre: req.file.originalname, enMemoria: Buffer.isBuffer(req.file.buffer) });
  });
  app.use(errorHandler);
  return app;
}

const enviar = (archivo = {}) => {
  const { campo = 'logo', contenido = PNG_VALIDO, nombre = 'logo.png', tipo = 'image/png' } = archivo;
  return request(crearApp()).post('/subir').attach(campo, contenido, { filename: nombre, contentType: tipo });
};

describe('constantes y límites', () => {
  it('campo `logo`, 1 MiB, 1 archivo, 0 campos de texto, 1 parte y nombre de campo de 20 caracteres', () => {
    expect(CAMPO_LOGO).toBe('logo');
    expect(MAX_BYTES_LOGO).toBe(1024 * 1024);
    expect(LIMITES_LOGO).toEqual({ fileSize: 1048576, files: 1, fields: 0, parts: 1, fieldNameSize: 20 });
    expect(Object.isFrozen(LIMITES_LOGO)).toBe(true);
  });
});

describe('subirLogo: casos válidos', () => {
  it('un archivo en el campo `logo`: llega a req.file como Buffer en memoria (nada se escribe en disco)', async () => {
    const res = await enviar();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tamano: PNG_VALIDO.length, campo: 'logo', nombre: 'logo.png', enMemoria: true });
  });

  it('exactamente 1 MiB pasa', async () => {
    const res = await enviar({ contenido: pngDeTamano(MAX_BYTES_LOGO) });

    expect(res.status).toBe(200);
    expect(res.body.tamano).toBe(MAX_BYTES_LOGO);
  });

  it('no valida el tipo (eso lo hace el servicio por magic bytes): un texto pasa el middleware', async () => {
    const res = await enviar({ contenido: Buffer.from('texto'), nombre: 'x.txt', tipo: 'text/plain' });

    expect(res.status).toBe(200);
  });
});

describe('subirLogo: errores de multer traducidos', () => {
  it('LIMIT_FILE_SIZE (1 MiB + 1 byte) -> 413 ARCHIVO_DEMASIADO_GRANDE', async () => {
    const res = await enviar({ contenido: pngDeTamano(MAX_BYTES_LOGO + 1) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('ARCHIVO_DEMASIADO_GRANDE');
    expect(res.body.success).toBe(false);
  });

  it('un archivo mucho mayor (3 MiB) también -> 413', async () => {
    const res = await enviar({ contenido: pngDeTamano(3 * MAX_BYTES_LOGO) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('ARCHIVO_DEMASIADO_GRANDE');
  });

  it('archivo ausente (cuerpo no multipart) -> 400 ARCHIVO_REQUERIDO', async () => {
    const res = await request(crearApp()).post('/subir').send({ logo: 'texto' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ARCHIVO_REQUERIDO');
  });

  it('multipart sin ningún archivo (solo parte vacía por un campo ajeno) -> 400', async () => {
    const res = await request(crearApp()).post('/subir').field('otro', 'x');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR'); // fields: 0 -> campo de texto no admitido
  });

  it('LIMIT_UNEXPECTED_FILE (campo `foto`) -> 400 VALIDATION_ERROR con el campo en details', async () => {
    const res = await enviar({ campo: 'foto' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([{ campo: 'foto', mensaje: 'El archivo debe enviarse en el campo "logo"' }]);
  });

  it('dos archivos (demasiadas partes) -> 400 VALIDATION_ERROR', async () => {
    const res = await request(crearApp())
      .post('/subir')
      .attach('logo', PNG_VALIDO, 'a.png')
      .attach('logo', PNG_VALIDO, 'b.png');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('campo de texto + archivo -> 400 VALIDATION_ERROR', async () => {
    const res = await request(crearApp()).post('/subir').field('clinicaId', 'x').attach('logo', PNG_VALIDO, 'a.png');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('nombre de campo de más de 20 caracteres -> 400 VALIDATION_ERROR', async () => {
    const res = await enviar({ campo: 'c'.repeat(40) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('multipart mal formado (error de busboy, no de multer) -> 400 VALIDATION_ERROR, nunca 500', async () => {
    const res = await request(crearApp())
      .post('/subir')
      .set('Content-Type', 'multipart/form-data; boundary=xyz')
      .send('basura sin delimitadores');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.text).not.toContain('"stack"');
  });
});

describe('traducirErrorMulter (códigos de multer que la red no provoca fácilmente)', () => {
  const errorDe = (code, campo) => new multer.MulterError(code, campo);

  it.each(['LIMIT_PART_COUNT', 'LIMIT_FILE_COUNT', 'LIMIT_FIELD_KEY', 'LIMIT_FIELD_VALUE', 'LIMIT_FIELD_COUNT', 'MISSING_FIELD_NAME'])(
    '%s -> 400 VALIDATION_ERROR',
    (code) => {
      const error = traducirErrorMulter(errorDe(code));

      expect(error).toBeInstanceOf(AppError);
      expect(error.status).toBe(400);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details).toHaveLength(1);
    }
  );

  it('LIMIT_FILE_SIZE -> 413 ARCHIVO_DEMASIADO_GRANDE', () => {
    const error = traducirErrorMulter(errorDe('LIMIT_FILE_SIZE', 'logo'));

    expect([error.status, error.code]).toEqual([413, 'ARCHIVO_DEMASIADO_GRANDE']);
  });

  it('LIMIT_UNEXPECTED_FILE sin nombre de campo usa un texto genérico', () => {
    const error = traducirErrorMulter(errorDe('LIMIT_UNEXPECTED_FILE'));

    expect(error.status).toBe(400);
    expect(error.details[0].campo).toBe('(archivo)');
  });

  it('cualquier otro error (no de multer) -> 400 VALIDATION_ERROR con mensaje de multipart', () => {
    const error = traducirErrorMulter(new Error('Unexpected end of form'));

    expect([error.status, error.code]).toEqual([400, 'VALIDATION_ERROR']);
    expect(error.details[0].mensaje).toMatch(/multipart/);
  });
});
