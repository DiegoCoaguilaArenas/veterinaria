'use strict';

// Reglas PURAS de la búsqueda de clínicas por necesidad (src/modules/clinicas/busqueda.rules.js):
// interpretación del texto con el diccionario de sinónimos, coincidencias, relevancia y orden.

const {
  MAX_TEXTO_BUSQUEDA,
  MAX_ETIQUETAS_INTERPRETADAS,
  MAX_ETIQUETAS_ELEGIDAS,
  MAX_COINCIDENCIAS_POR_ETIQUETA,
  PUNTOS_RAIZ,
  PUNTOS_FRASE,
  PESO_ESPECIALIDAD,
  PESO_SERVICIO,
  TIPO_COINCIDENCIA,
  clavesValidas,
  ordenarClaves,
  catalogoPublico,
  describirEtiquetas,
  puntuarEtiquetas,
  interpretarNecesidad,
  etiquetasDelServicio,
  construirCoincidencias,
  calcularRelevancia,
  compararResultados,
  diferenciaEspecialidades,
} = require('../../src/modules/clinicas/busqueda.rules');
const { ETIQUETAS, CLAVES_ETIQUETAS } = require('../../src/constants/etiquetas');

const claves = (q) => puntuarEtiquetas(q).map((e) => e.clave);
const puntosDe = (q, clave) => (puntuarEtiquetas(q).find((e) => e.clave === clave) || { puntos: 0 }).puntos;

describe('constantes', () => {
  it('los pesos y los topes son los del plan', () => {
    expect([PUNTOS_RAIZ, PUNTOS_FRASE]).toEqual([1, 2]);
    expect([PESO_ESPECIALIDAD, PESO_SERVICIO]).toEqual([3, 2]);
    expect(MAX_TEXTO_BUSQUEDA).toBe(200);
    expect(MAX_ETIQUETAS_INTERPRETADAS).toBe(3);
    expect(MAX_ETIQUETAS_ELEGIDAS).toBe(5);
    expect(MAX_COINCIDENCIAS_POR_ETIQUETA).toBe(2);
    expect(TIPO_COINCIDENCIA).toEqual({ ESPECIALIDAD: 'ESPECIALIDAD', SERVICIO: 'SERVICIO' });
  });
});

describe('puntuarEtiquetas: diccionario de sinónimos', () => {
  it('«mi perro se rasca mucho» -> DERMATOLOGIA (raíz «rasca» + frase «se rasca mucho»)', () => {
    expect(puntuarEtiquetas('mi perro se rasca mucho')).toEqual([{ clave: 'DERMATOLOGIA', puntos: PUNTOS_RAIZ + PUNTOS_FRASE }]);
  });

  it('puntos con valores literales (no dependen de las constantes): +1 por raíz distinta, +2 por frase', () => {
    expect(puntuarEtiquetas('mi perro se rasca mucho')).toEqual([{ clave: 'DERMATOLOGIA', puntos: 3 }]); // «rasca» +1, «se rasca mucho» +2
    expect(puntuarEtiquetas('tiene mal aliento')).toEqual([{ clave: 'ODONTOLOGIA', puntos: 2 }]); // solo la frase «mal aliento»
    expect(puntuarEtiquetas('mal aliento y salud bucal')).toEqual([{ clave: 'ODONTOLOGIA', puntos: 5 }]); // 2 frases (+4) y «bucal» (+1)
    expect(puntuarEtiquetas('piel alergia picazon')).toEqual([{ clave: 'DERMATOLOGIA', puntos: 3 }]); // 3 raíces
    expect(puntuarEtiquetas('rayos x placa de torax')).toEqual([{ clave: 'IMAGENES', puntos: 5 }]); // «rayos» +1, 2 frases +4
  });

  it('ignora mayúsculas, tildes y signos', () => {
    expect(claves('¡MI PERRO SE RASCA MUCHO!!!')).toEqual(['DERMATOLOGIA']);
    expect(claves('picazón en la piel')).toEqual(['DERMATOLOGIA']);
    expect(claves('Limpieza DENTAL, por favor')).toEqual(['ODONTOLOGIA']);
  });

  it('las raíces de 4+ letras casan por prefijo (vacuna, vacunas, vacunación) y las cortas solo por igualdad', () => {
    expect(claves('vacuna')).toEqual(['VACUNACION']);
    expect(claves('vacunas')).toEqual(['VACUNACION']);
    expect(claves('vacunación')).toEqual(['VACUNACION']);
    expect(claves('rabia')).toEqual(['VACUNACION']);
    expect(claves('rabiosa')).toEqual([]); // el prefijo es de la PALABRA que empieza por la raíz, no al revés
    // «ojo» (3 letras) solo casa por igualdad: «ojotas» no.
    expect(claves('ojo')).toEqual(['OFTALMOLOGIA']);
    expect(claves('ojotas')).toEqual([]);
  });

  it('+1 por cada raíz DISTINTA (repetir la misma palabra no suma)', () => {
    expect(puntosDe('piel', 'DERMATOLOGIA')).toBe(1);
    expect(puntosDe('piel piel piel piel', 'DERMATOLOGIA')).toBe(1);
    expect(puntosDe('piel alergia', 'DERMATOLOGIA')).toBe(2);
    expect(puntosDe('piel alergia picazon', 'DERMATOLOGIA')).toBe(3);
  });

  it('+2 por cada frase contenida (palabras completas), además de las raíces', () => {
    // «limpieza dental»: frase (+2) y raíz «dental» (+1). «limpieza» no es raíz.
    expect(puntosDe('limpieza dental', 'ODONTOLOGIA')).toBe(PUNTOS_FRASE + PUNTOS_RAIZ);
    // «mal aliento» (+2) no tiene raíces del catálogo.
    expect(puntosDe('tiene mal aliento', 'ODONTOLOGIA')).toBe(PUNTOS_FRASE);
    // dos frases: «mal aliento» y «salud bucal» (+2 +2) y la raíz «bucal» (+1).
    expect(puntosDe('mal aliento y salud bucal', 'ODONTOLOGIA')).toBe(PUNTOS_FRASE * 2 + PUNTOS_RAIZ);
  });

  it('una frase solo cuenta con palabras completas (no dentro de otra palabra)', () => {
    expect(puntosDe('malaliento', 'ODONTOLOGIA')).toBe(0);
    expect(puntosDe('xmal alientoz', 'ODONTOLOGIA')).toBe(0);
    expect(puntosDe('rayos xx', 'IMAGENES')).toBe(PUNTOS_RAIZ); // solo la raíz «rayos»; «rayos x» no es una palabra de «xx»
  });

  it('ordena por puntos (de más a menos) y a igualdad por el orden del catálogo', () => {
    // EMERGENCIAS: «urgente» (+1), «es urgente» (+2), «golpe de calor» (+2) = 5. TRAUMATOLOGIA: «le duele la pata»? no.
    const r = puntuarEtiquetas('se rompió la pata, es urgente, golpe de calor');
    expect(r.map((e) => e.clave)).toEqual(['EMERGENCIAS', 'TRAUMATOLOGIA']);
    expect(r[0].puntos).toBeGreaterThan(r[1].puntos);
  });

  it('empate de puntos: gana el que va antes en el catálogo (ODONTOLOGIA antes que TRAUMATOLOGIA)', () => {
    const r = puntuarEtiquetas('diente hueso');
    expect(r).toEqual([
      { clave: 'ODONTOLOGIA', puntos: 1 },
      { clave: 'TRAUMATOLOGIA', puntos: 1 },
    ]);
    // …y el orden NO depende del orden de las palabras escritas.
    expect(claves('hueso diente')).toEqual(['ODONTOLOGIA', 'TRAUMATOLOGIA']);
  });

  it('solo devuelve etiquetas con 1 punto o más', () => {
    for (const e of puntuarEtiquetas('perro piel dental diente hueso fractura vacuna urgente rayos x gato dieta laser')) {
      expect(e.puntos).toBeGreaterThanOrEqual(1);
    }
  });

  it('texto sin necesidad reconocible, vacío, solo espacios o solo palabras vacías -> []', () => {
    for (const q of ['quiero comprar una bicicleta', '', '   ', '\n\t', 'el la los de y', '!!!']) expect(puntuarEtiquetas(q)).toEqual([]);
  });

  it.each([[undefined], [null], [123], [{}], [['piel']], [true]])('un valor que no es texto (%p) cuenta como vacío', (q) => {
    expect(puntuarEtiquetas(q)).toEqual([]);
  });

  it('frases y raíces de TODAS las etiquetas se reconocen: cada frase del catálogo puntúa a su etiqueta', () => {
    for (const etiqueta of ETIQUETAS) {
      for (const frase of etiqueta.frases) {
        expect([etiqueta.clave, claves(frase).includes(etiqueta.clave)]).toEqual([etiqueta.clave, true]);
      }
    }
  });

  it('entrada hostil muy larga: se recorta a 200 caracteres y se resuelve al instante', () => {
    const relleno = 'piel '.repeat(100000); // 500 000 caracteres
    const inicio = Date.now();
    const r = puntuarEtiquetas(relleno);
    expect(Date.now() - inicio).toBeLessThan(200);
    expect(r).toEqual([{ clave: 'DERMATOLOGIA', puntos: 1 }]);
  });

  it('el recorte a 200 caracteres deja fuera lo que viene después', () => {
    const relleno = 'x'.repeat(MAX_TEXTO_BUSQUEDA); // 200 caracteres sin significado
    expect(claves(`${relleno} piel`)).toEqual([]);
    expect(claves(`${relleno.slice(0, MAX_TEXTO_BUSQUEDA - 5)} piel`)).toEqual(['DERMATOLOGIA']);
  });

  it('entrada hostil: sin espacios, con caracteres de control y emojis no falla', () => {
    expect(puntuarEtiquetas('a'.repeat(100000))).toEqual([]);
    expect(puntuarEtiquetas('\u0000\u0001piel\u0007\u007f🐶🐶🐶')).toEqual([{ clave: 'DERMATOLOGIA', puntos: 1 }]);
  });

  it('no analiza más de 60 palabras (la 61 en adelante no puntúa)', () => {
    const sesenta = Array.from({ length: 60 }, () => 'z').join(' '); // 119 caracteres: caben bajo el recorte de 200
    expect(claves(`${sesenta} piel`)).toEqual([]);
    expect(claves(`${sesenta.slice(0, -4)} piel`)).toEqual(['DERMATOLOGIA']); // con 58 + «piel» sí entra
  });
});

describe('interpretarNecesidad', () => {
  it('devuelve las claves deducidas del texto (nunca el texto escrito)', () => {
    const r = interpretarNecesidad('mi perro se rasca mucho');
    expect(r).toEqual(['DERMATOLOGIA']);
    expect(JSON.stringify(r)).not.toContain('perro');
  });

  it('sin texto ni chips -> []', () => {
    expect(interpretarNecesidad('')).toEqual([]);
    expect(interpretarNecesidad(undefined)).toEqual([]);
    expect(interpretarNecesidad('zzz', [])).toEqual([]);
  });

  it('se quedan como máximo 3 etiquetas deducidas del texto, las de más puntos', () => {
    const q = 'perro piel dental diente hueso fractura vacuna urgente rayos x ecografia gato dieta laser';
    expect(puntuarEtiquetas(q).length).toBeGreaterThan(MAX_ETIQUETAS_INTERPRETADAS);

    const r = interpretarNecesidad(q);

    expect(r).toHaveLength(MAX_ETIQUETAS_INTERPRETADAS);
    expect(r).toEqual(puntuarEtiquetas(q).slice(0, 3).map((e) => e.clave));
    expect(r[0]).toBe('IMAGENES'); // el que más puntos tiene
  });

  it('los chips elegidos van PRIMERO (prioridad) y se suman a los deducidos', () => {
    expect(interpretarNecesidad('mi perro se rasca mucho', ['CIRUGIA'])).toEqual(['CIRUGIA', 'DERMATOLOGIA']);
    expect(interpretarNecesidad('', ['CIRUGIA', 'FELINOS'])).toEqual(['CIRUGIA', 'FELINOS']);
  });

  it('un chip que ya se deduciría no se repite y conserva su prioridad', () => {
    expect(interpretarNecesidad('piel y dientes', ['ODONTOLOGIA'])).toEqual(['ODONTOLOGIA', 'DERMATOLOGIA']);
  });

  it('los chips no ocupan cupo de los 3 deducidos (se suman)', () => {
    const q = 'perro piel dental diente hueso fractura vacuna urgente rayos x ecografia gato dieta laser';
    const r = interpretarNecesidad(q, ['LABORATORIO']);
    expect(r[0]).toBe('LABORATORIO');
    expect(r).toHaveLength(1 + MAX_ETIQUETAS_INTERPRETADAS);
  });

  it('los chips inválidos, repetidos o que no son texto se descartan', () => {
    expect(interpretarNecesidad('', ['NO_EXISTE', 'CIRUGIA', 'CIRUGIA', 'dermatologia', 7, null])).toEqual(['CIRUGIA']);
    expect(interpretarNecesidad('', 'CIRUGIA')).toEqual([]); // no es una lista
    expect(interpretarNecesidad('', null)).toEqual([]);
  });

  it('es determinista: el mismo texto da siempre el mismo resultado', () => {
    const q = 'dolor de muelas y mal aliento, también vacunas';
    expect(interpretarNecesidad(q)).toEqual(interpretarNecesidad(q));
  });
});

describe('clavesValidas y ordenarClaves', () => {
  it('clavesValidas conserva el orden, quita repetidas e inválidas', () => {
    expect(clavesValidas(['FELINOS', 'X', 'CIRUGIA', 'FELINOS'])).toEqual(['FELINOS', 'CIRUGIA']);
    expect(clavesValidas(undefined)).toEqual([]);
  });

  it('ordenarClaves sigue el orden del catálogo, sin repetidas y sin claves retiradas', () => {
    expect(ordenarClaves(['CIRUGIA', 'DERMATOLOGIA', 'VACUNACION', 'CIRUGIA'])).toEqual(['VACUNACION', 'DERMATOLOGIA', 'CIRUGIA']);
    expect(ordenarClaves(['ETIQUETA_RETIRADA', 'CIRUGIA'])).toEqual(['CIRUGIA']);
    expect(ordenarClaves([])).toEqual([]);
  });
});

describe('catalogoPublico y describirEtiquetas', () => {
  it('catalogoPublico: solo { clave, nombre, icono }, en el orden del catálogo, sin raíces ni frases', () => {
    const lista = catalogoPublico();
    expect(lista.map((e) => e.clave)).toEqual(CLAVES_ETIQUETAS);
    for (const e of lista) expect(Object.keys(e)).toEqual(['clave', 'nombre', 'icono']);
    expect(JSON.stringify(lista)).not.toContain('raices');
    expect(JSON.stringify(lista)).not.toContain('frases');
  });

  it('describirEtiquetas añade el nombre de cada clave', () => {
    expect(describirEtiquetas(['DERMATOLOGIA', 'IMAGENES'])).toEqual([
      { clave: 'DERMATOLOGIA', nombre: 'Dermatología' },
      { clave: 'IMAGENES', nombre: 'Diagnóstico por imágenes' },
    ]);
    expect(describirEtiquetas([])).toEqual([]);
  });
});

describe('etiquetasDelServicio', () => {
  it('con etiqueta: solo coincide con ELLA (el nombre no cuenta)', () => {
    const s = { nombre: 'Vacunación', etiqueta: 'CIRUGIA' };
    expect(etiquetasDelServicio(s, ['CIRUGIA'])).toEqual(['CIRUGIA']);
    expect(etiquetasDelServicio(s, ['VACUNACION'])).toEqual([]);
    expect(etiquetasDelServicio(s, ['VACUNACION', 'CIRUGIA'])).toEqual(['CIRUGIA']);
  });

  it('sin etiqueta: coincide si una palabra del nombre encaja con una raíz de la etiqueta', () => {
    expect(etiquetasDelServicio({ nombre: 'Vacunación antirrábica', etiqueta: null }, ['VACUNACION'])).toEqual(['VACUNACION']);
    expect(etiquetasDelServicio({ nombre: 'Limpieza DENTAL', etiqueta: null }, ['ODONTOLOGIA'])).toEqual(['ODONTOLOGIA']);
    expect(etiquetasDelServicio({ nombre: 'Radiografía de tórax', etiqueta: null }, ['IMAGENES'])).toEqual(['IMAGENES']);
  });

  it('sin etiqueta y sin raíz en el nombre: no coincide; etiqueta undefined cuenta como sin etiqueta', () => {
    expect(etiquetasDelServicio({ nombre: 'Consulta de rutina', etiqueta: null }, ['CIRUGIA'])).toEqual([]);
    expect(etiquetasDelServicio({ nombre: 'Baño dental', etiqueta: undefined }, ['ODONTOLOGIA'])).toEqual(['ODONTOLOGIA']);
  });

  it('sin etiqueta puede coincidir con varias de las buscadas, en el orden de `buscadas`', () => {
    const s = { nombre: 'Cirugía y rayos', etiqueta: null };
    expect(etiquetasDelServicio(s, ['IMAGENES', 'CIRUGIA'])).toEqual(['IMAGENES', 'CIRUGIA']);
  });
});

describe('construirCoincidencias', () => {
  const svc = (id, nombre, etiqueta = null) => ({ id, nombre, etiqueta });

  it('especialidad: «Se especializa en <Nombre>»', () => {
    expect(construirCoincidencias(['DERMATOLOGIA'], ['DERMATOLOGIA'], [])).toEqual([
      { tipo: 'ESPECIALIDAD', etiqueta: 'DERMATOLOGIA', texto: 'Se especializa en Dermatología' },
    ]);
  });

  it('servicio: «Ofrece el servicio <nombre del servicio>» con { id, nombre }', () => {
    expect(construirCoincidencias(['IMAGENES'], [], [svc('s1', 'Rayos X', 'IMAGENES')])).toEqual([
      {
        tipo: 'SERVICIO',
        etiqueta: 'IMAGENES',
        servicio: { id: 's1', nombre: 'Rayos X' },
        texto: 'Ofrece el servicio Rayos X',
      },
    ]);
  });

  it('máx. 2 servicios por etiqueta, ordenados por nombre y luego id', () => {
    const servicios = [svc('c', 'Zeta', 'CIRUGIA'), svc('b', 'Alfa', 'CIRUGIA'), svc('a', 'Alfa', 'CIRUGIA'), svc('d', 'Media', 'CIRUGIA')];

    const r = construirCoincidencias(['CIRUGIA'], [], servicios);

    expect(r.map((c) => c.servicio.id)).toEqual(['a', 'b']);
    expect(r).toHaveLength(MAX_COINCIDENCIAS_POR_ETIQUETA);
  });

  it('el tope de 2 es POR etiqueta (la especialidad no cuenta en él)', () => {
    const servicios = [svc('1', 'A', 'CIRUGIA'), svc('2', 'B', 'CIRUGIA'), svc('3', 'C', 'CIRUGIA'), svc('4', 'D', 'FELINOS'), svc('5', 'E', 'FELINOS'), svc('6', 'F', 'FELINOS')];

    const r = construirCoincidencias(['CIRUGIA', 'FELINOS'], ['CIRUGIA'], servicios);

    expect(r.map((c) => `${c.tipo}:${c.etiqueta}`)).toEqual([
      'ESPECIALIDAD:CIRUGIA', 'SERVICIO:CIRUGIA', 'SERVICIO:CIRUGIA', 'SERVICIO:FELINOS', 'SERVICIO:FELINOS',
    ]);
  });

  it('sigue el orden de las etiquetas buscadas (primero la especialidad y luego los servicios de cada una)', () => {
    const r = construirCoincidencias(['FELINOS', 'CIRUGIA'], ['CIRUGIA', 'FELINOS'], [svc('1', 'Cirugía menor', 'CIRUGIA')]);

    expect(r.map((c) => `${c.tipo}:${c.etiqueta}`)).toEqual(['ESPECIALIDAD:FELINOS', 'ESPECIALIDAD:CIRUGIA', 'SERVICIO:CIRUGIA']);
  });

  it('una especialidad que no se busca no aparece; un servicio sin etiqueta coincide por su nombre', () => {
    const r = construirCoincidencias(['ODONTOLOGIA'], ['CIRUGIA'], [svc('1', 'Limpieza dental', null), svc('2', 'Baño', null)]);

    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: 'SERVICIO', etiqueta: 'ODONTOLOGIA', servicio: { id: '1' } });
  });

  it('sin especialidades ni servicios que encajen -> []', () => {
    expect(construirCoincidencias(['CIRUGIA'], ['FELINOS'], [svc('1', 'Baño', null), svc('2', 'Vacuna', 'VACUNACION')])).toEqual([]);
  });

  it('no modifica la lista de servicios recibida', () => {
    const servicios = [svc('b', 'B', 'CIRUGIA'), svc('a', 'A', 'CIRUGIA')];
    construirCoincidencias(['CIRUGIA'], [], servicios);
    expect(servicios.map((s) => s.id)).toEqual(['b', 'a']);
  });
});

describe('calcularRelevancia y compararResultados', () => {
  const esp = { tipo: 'ESPECIALIDAD' };
  const ser = { tipo: 'SERVICIO' };

  it('3 por especialidad y 2 por servicio', () => {
    expect(calcularRelevancia([])).toBe(0);
    expect(calcularRelevancia([esp])).toBe(3);
    expect(calcularRelevancia([ser])).toBe(2);
    expect(calcularRelevancia([esp, ser, ser])).toBe(7);
  });

  it('ordena por relevancia (desc), luego distancia (asc, sin distancia al final) y luego nombre', () => {
    const lista = [
      { nombre: 'Zeta', relevancia: 2, distanciaKm: 1 },
      { nombre: 'Beta', relevancia: 5, distanciaKm: 9 },
      { nombre: 'Alfa', relevancia: 5, distanciaKm: 3 },
      { nombre: 'Gamma', relevancia: 5, distanciaKm: null },
      { nombre: 'Árbol', relevancia: 2, distanciaKm: 1 },
      { nombre: 'Delta', relevancia: 2, distanciaKm: 0.5 },
    ];

    expect([...lista].sort(compararResultados).map((c) => c.nombre)).toEqual(['Alfa', 'Beta', 'Gamma', 'Delta', 'Árbol', 'Zeta']);
  });

  it('sin ubicación (todas null) el desempate es el nombre', () => {
    const lista = [
      { nombre: 'Clínica B', relevancia: 3, distanciaKm: null },
      { nombre: 'Clínica A', relevancia: 3, distanciaKm: null },
    ];
    expect([...lista].sort(compararResultados).map((c) => c.nombre)).toEqual(['Clínica A', 'Clínica B']);
  });
});

describe('diferenciaEspecialidades', () => {
  it('qué sobra y qué falta para pasar de un conjunto a otro', () => {
    expect(diferenciaEspecialidades(['A', 'B'], ['B', 'C'])).toEqual({ sobran: ['A'], nuevas: ['C'] });
    expect(diferenciaEspecialidades([], ['A'])).toEqual({ sobran: [], nuevas: ['A'] });
    expect(diferenciaEspecialidades(['A'], [])).toEqual({ sobran: ['A'], nuevas: [] });
    expect(diferenciaEspecialidades(['A'], ['A'])).toEqual({ sobran: [], nuevas: [] });
  });
});
