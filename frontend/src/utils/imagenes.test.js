import { describe, expect, it } from 'vitest';
import { ACEPTA_IMAGEN, TAMANO_MAXIMO_IMAGEN, TIPOS_IMAGEN, formatoPeso, mensajeErrorImagen, validarImagen } from './imagenes';

const archivo = (tipo, bytes = 10) => new File([new Uint8Array(bytes)], 'f', { type: tipo });

describe('validarImagen', () => {
  it.each(['image/png', 'image/jpeg', 'image/webp'])('acepta %s', (tipo) => {
    expect(validarImagen(archivo(tipo))).toBeNull();
  });

  it.each(['image/svg+xml', 'image/gif', 'application/pdf', ''])('rechaza el tipo «%s»', (tipo) => {
    expect(validarImagen(archivo(tipo))).toMatch(/Formato no admitido/);
  });

  it('rechaza un archivo vacío y uno de más de 1 MiB', () => {
    expect(validarImagen(archivo('image/png', 0))).toMatch(/vacío/);
    expect(validarImagen(archivo('image/png', TAMANO_MAXIMO_IMAGEN + 1))).toMatch(/máximo es 1 MB/);
    expect(validarImagen(archivo('image/png', TAMANO_MAXIMO_IMAGEN))).toBeNull();
  });

  it('sin archivo pide elegir uno', () => {
    expect(validarImagen(null)).toMatch(/Elige una imagen/);
  });

  it('el atributo accept coincide con los tipos admitidos', () => {
    expect(ACEPTA_IMAGEN).toBe(TIPOS_IMAGEN.join(','));
  });
});

describe('formatoPeso', () => {
  it('KB redondeados (mínimo 1) y MB con coma decimal', () => {
    expect(formatoPeso(10)).toBe('1 KB');
    expect(formatoPeso(2048)).toBe('2 KB');
    expect(formatoPeso(1.5 * 1024 * 1024)).toBe('1,5 MB');
  });
});

describe('mensajeErrorImagen', () => {
  it('traduce los códigos del backend', () => {
    expect(mensajeErrorImagen({ codigo: 'ARCHIVO_DEMASIADO_GRANDE' })).toMatch(/1 MB/);
    expect(mensajeErrorImagen({ status: 413 })).toMatch(/1 MB/);
    expect(mensajeErrorImagen({ codigo: 'TIPO_ARCHIVO_NO_PERMITIDO' })).toMatch(/PNG, JPEG o WebP/);
    expect(mensajeErrorImagen({ status: 415 })).toMatch(/PNG, JPEG o WebP/);
    expect(mensajeErrorImagen({ codigo: 'ARCHIVO_REQUERIDO' })).toMatch(/Elige una imagen/);
  });

  it('usa el mensaje del servidor o uno genérico', () => {
    expect(mensajeErrorImagen({ codigo: 'X', mensaje: 'Algo falló' })).toBe('Algo falló');
    expect(mensajeErrorImagen(null)).toMatch(/No se pudo/);
  });
});
