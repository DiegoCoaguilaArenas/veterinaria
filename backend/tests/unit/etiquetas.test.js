'use strict';

const { ETIQUETAS, CLAVES_ETIQUETAS, esEtiquetaValida, etiquetaPorClave } = require('../../src/constants/etiquetas');
const { ICONOS } = require('../../src/constants/iconos');
const { normalizar, tokenizar, coincideRaiz } = require('../../src/modules/chatbot/normalizar');

const CLAVES_ESPERADAS = [
  'VACUNACION', 'DERMATOLOGIA', 'ODONTOLOGIA', 'TRAUMATOLOGIA', 'IMAGENES', 'EMERGENCIAS', 'EXOTICOS',
  'CONSULTA_GENERAL', 'DESPARASITACION', 'CIRUGIA', 'CARDIOLOGIA', 'OFTALMOLOGIA', 'LABORATORIO',
  'PELUQUERIA', 'TELEMEDICINA', 'FELINOS', 'NUTRICION', 'REHABILITACION',
];

describe('constants/etiquetas: catálogo cerrado', () => {
  it('contiene exactamente las 18 etiquetas del plan, en ese orden', () => {
    expect(ETIQUETAS.map((e) => e.clave)).toEqual(CLAVES_ESPERADAS);
    expect(CLAVES_ETIQUETAS).toEqual(CLAVES_ESPERADAS);
  });

  it('las claves son únicas, en MAYÚSCULAS (con guion bajo) y caben en el VarChar(40) de la BD', () => {
    expect(new Set(CLAVES_ETIQUETAS).size).toBe(CLAVES_ETIQUETAS.length);
    for (const clave of CLAVES_ETIQUETAS) {
      expect(clave).toMatch(/^[A-Z][A-Z_]*$/);
      expect(clave.length).toBeLessThanOrEqual(40);
    }
  });

  it('cada entrada tiene clave, nombre, icono, raíces y frases', () => {
    for (const e of ETIQUETAS) {
      expect(Object.keys(e).sort()).toEqual(['clave', 'frases', 'icono', 'nombre', 'raices']);
      expect(typeof e.nombre).toBe('string');
      expect(e.nombre.trim()).not.toBe('');
      expect(e.raices.length).toBeGreaterThan(0);
      expect(e.frases.length).toBeGreaterThan(0);
    }
  });

  it('todos los iconos están en la lista blanca de src/constants/iconos.js', () => {
    for (const e of ETIQUETAS) {
      expect([e.clave, ICONOS.includes(e.icono)]).toEqual([e.clave, true]);
    }
  });

  it('las raíces están normalizadas (minúsculas, sin tildes ni signos), son de UNA palabra y no se repiten', () => {
    for (const e of ETIQUETAS) {
      for (const raiz of e.raices) {
        expect([e.clave, raiz, normalizar(raiz)]).toEqual([e.clave, raiz, raiz]);
        expect(raiz).not.toMatch(/\s/);
      }
      expect(new Set(e.raices).size).toBe(e.raices.length);
    }
  });

  it('las frases están normalizadas y no se repiten', () => {
    for (const e of ETIQUETAS) {
      for (const frase of e.frases) {
        expect([e.clave, frase, normalizar(frase)]).toEqual([e.clave, frase, frase]);
      }
      expect(new Set(e.frases).size).toBe(e.frases.length);
    }
  });

  it('ninguna raíz es una palabra vacía (se descartaría al tokenizar el texto del usuario)', () => {
    for (const e of ETIQUETAS) {
      for (const raiz of e.raices) {
        expect([e.clave, raiz, tokenizar(raiz).tokens]).toEqual([e.clave, raiz, [raiz]]);
      }
    }
  });

  it('está congelado a todos los niveles (catálogo, entradas, raíces, frases y lista de claves)', () => {
    expect(Object.isFrozen(ETIQUETAS)).toBe(true);
    expect(Object.isFrozen(CLAVES_ETIQUETAS)).toBe(true);
    for (const e of ETIQUETAS) {
      expect(Object.isFrozen(e)).toBe(true);
      expect(Object.isFrozen(e.raices)).toBe(true);
      expect(Object.isFrozen(e.frases)).toBe(true);
    }
    expect(() => {
      'use strict';
      ETIQUETAS.push({});
    }).toThrow(TypeError);
    expect(() => {
      'use strict';
      ETIQUETAS[0].clave = 'OTRA';
    }).toThrow(TypeError);
  });

  it('normaliza al cargar: tildes, mayúsculas y duplicados desaparecen (como definir() del chatbot)', () => {
    // «Cirugía» en el texto del usuario debe coincidir con la raíz normalizada `cirug`.
    const cirugia = etiquetaPorClave('CIRUGIA');
    const { tokens } = tokenizar('¿Hacen CIRUGÍA menor?');
    expect(tokens.some((t) => cirugia.raices.some((r) => coincideRaiz(t, r)))).toBe(true);
    // «legaña» -> `legana`: la ñ se normaliza.
    expect(etiquetaPorClave('OFTALMOLOGIA').raices).toContain('legana');
  });

  describe('el diccionario reconoce necesidades típicas', () => {
    const detecta = (clave, texto) => {
      const e = etiquetaPorClave(clave);
      const { texto: norm, tokens } = tokenizar(texto);
      return tokens.some((t) => e.raices.some((r) => coincideRaiz(t, r))) || e.frases.some((f) => norm.includes(f));
    };

    it.each([
      ['VACUNACION', 'necesito vacunar a mi perro'],
      ['DERMATOLOGIA', 'mi perro tiene alergia en la piel'],
      ['ODONTOLOGIA', 'limpieza dental para mi gato'],
      ['OFTALMOLOGIA', 'mi perro tiene el ojo rojo'],
      ['EXOTICOS', 'tengo una tortuga enferma'],
      ['TELEMEDICINA', 'quiero una consulta por videollamada'],
      ['PELUQUERIA', 'baño y corte de pelo'],
      ['EMERGENCIAS', 'fue atropellado, es urgente'],
    ])('%s <- «%s»', (clave, texto) => {
      expect(detecta(clave, texto)).toBe(true);
    });

    it('un texto sin relación no coincide con ninguna etiqueta', () => {
      for (const e of ETIQUETAS) expect([e.clave, detecta(e.clave, 'quiero pizza para la cena')]).toEqual([e.clave, false]);
    });
  });
});

describe('esEtiquetaValida', () => {
  it.each(CLAVES_ESPERADAS)('acepta %s', (clave) => {
    expect(esEtiquetaValida(clave)).toBe(true);
  });

  it.each([
    ['minúsculas', 'vacunacion'],
    ['con espacios', ' VACUNACION '],
    ['desconocida', 'ASTROLOGIA'],
    ['vacía', ''],
    ['propiedad heredada', 'constructor'],
    ['null', null],
    ['undefined', undefined],
    ['número', 5],
    ['objeto', {}],
    ['arreglo', ['VACUNACION']],
  ])('rechaza una clave %s', (_nombre, valor) => {
    expect(esEtiquetaValida(valor)).toBe(false);
  });
});

describe('etiquetaPorClave', () => {
  it('devuelve la entrada del catálogo (la misma instancia congelada)', () => {
    const e = etiquetaPorClave('FELINOS');
    expect(e).toBe(ETIQUETAS.find((x) => x.clave === 'FELINOS'));
    expect(e).toMatchObject({ clave: 'FELINOS', nombre: 'Felinos', icono: 'Cat' });
  });

  it('devuelve null para una clave inexistente o que no es texto', () => {
    expect(etiquetaPorClave('NADA')).toBeNull();
    expect(etiquetaPorClave(undefined)).toBeNull();
    expect(etiquetaPorClave('__proto__')).toBeNull();
  });
});
