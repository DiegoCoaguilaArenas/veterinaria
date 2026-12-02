'use strict';

/**
 * Carpeta 22 de la colección Postman: recomendaciones por especie (Fase C de docs/PLAN_HORARIOS_RECOMENDACIONES.md).
 * Se separa de generar-coleccion.js para no crecer más ese archivo; recibe `req` (identidad) y `S` (lib/scripts).
 */

const DESCRIPCION =
  'Fase C del plan de horarios y recomendaciones. Las dos veterinarias de Patitas Felices escriben una recomendación cada una (título con el id de la pasada); ' +
  'se comprueban las validaciones (HTML, campos ajenos, especie y texto), el listado del personal (esMia / puedeModificar, filtros) y la vista pública sin token ' +
  '(solo las activas y sin autor). Una veterinaria no puede modificar ni borrar la de su compañera (403 RECOMENDACION_AJENA) pero el administrador sí; ' +
  'otra clínica recibe 404 y el cliente 403. La carpeta borra lo que crea, así que puede repetirse.';

function carpetaRecomendaciones({ req, S }) {
  const REC = '/recomendaciones';
  const PUB = '/public/clinicas/{{clinicaPatitasId}}/recomendaciones';
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const cuerpo = (letra, sobre = {}) => ({
    especie: 'PERRO',
    categoria: 'CUIDADO',
    titulo: `Postman {{runId}} ${letra}`,
    contenido: `Recomendación de prueba ${letra}: paseos diarios y agua fresca siempre disponible.`,
    ...sobre,
  });
  const crear = (desc, rol, body, extra = {}) => req({ desc, metodo: 'POST', ruta: REC, rol, body, ...extra });
  const publico = (desc, ruta, extra = {}) => req({ desc, metodo: 'GET', ruta, rol: null, requiere: ['clinicaPatitasId'], ...extra });
  const de = (variable) => `${REC}/{{${variable}}}`;
  const lista = 'json.data';

  return [
    // --- Crear --------------------------------------------------------------------------------------------------
    crear('La veterinaria 1 crea una recomendación', 'vet1Patitas', cuerpo('A'), {
      status: 201,
      tests: [
        ...S.guardar('recomendacionAId', 'json.data.id'),
        ...S.prueba(
          'La escribe ella: es suya, la puede modificar y no devuelve la clínica',
          'pm.expect(json.data.esMia).to.equal(true);',
          'pm.expect(json.data.puedeModificar).to.equal(true);',
          'pm.expect(json.data.activa).to.equal(true);',
          'pm.expect(json.data.especieNombre).to.equal("Perro");',
          'pm.expect(json.data).to.not.have.property("clinicaId");'
        ),
      ],
    }),
    crear('La veterinaria 2 crea otra (activa)', 'vet2Patitas', cuerpo('B', { especie: 'GATO', categoria: 'LIMPIEZA' }), {
      status: 201,
      tests: S.guardar('recomendacionBId', 'json.data.id'),
    }),

    // --- Validaciones --------------------------------------------------------------------------------------------
    crear('Un título con etiquetas HTML se rechaza', 'vet1Patitas', cuerpo('X', { titulo: '<b>Hola</b> {{runId}}' }), {
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['titulo']),
    }),
    crear('El autor y la clínica no se pueden indicar en el cuerpo', 'vet1Patitas', cuerpo('X', { autorId: '{{vet2PatitasId}}', clinicaId: '{{clinicaWasiId}}' }), {
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['vet2PatitasId', 'clinicaWasiId'],
    }),
    crear('Una especie desconocida se rechaza', 'vet1Patitas', cuerpo('X', { especie: 'DRAGON' }), {
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['especie']),
    }),
    crear('Un contenido demasiado corto se rechaza', 'vet1Patitas', cuerpo('X', { contenido: 'corto' }), {
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['contenido']),
    }),

    // --- Listado del personal ------------------------------------------------------------------------------------
    req({
      desc: 'La veterinaria 1 ve las dos: la suya y la de su compañera',
      metodo: 'GET',
      ruta: `${REC}?limite=50`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['recomendacionAId', 'recomendacionBId'],
      tests: [
        ...S.listaIncluyeId('Incluye la A', lista, 'recomendacionAId'),
        ...S.listaIncluyeId('Incluye la B', lista, 'recomendacionBId'),
        ...S.prueba(
          'La A es suya y la B no (no puede modificarla)',
          `const a = json.data.find(function (x) { return x.id === ${S.V('recomendacionAId')}; });`,
          `const b = json.data.find(function (x) { return x.id === ${S.V('recomendacionBId')}; });`,
          'pm.expect(a.esMia).to.equal(true);',
          'pm.expect(b.esMia).to.equal(false);',
          'pm.expect(b.puedeModificar).to.equal(false);',
          'pm.expect(b.autor).to.have.property("nombre");',
          'pm.expect(json.meta).to.have.property("total");'
        ),
      ],
    }),
    req({
      desc: 'El filtro «mías» deja solo las de la veterinaria 1',
      metodo: 'GET',
      ruta: `${REC}?mias=true&limite=50`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['recomendacionAId', 'recomendacionBId'],
      tests: [
        ...S.listaIncluyeId('Incluye la A', lista, 'recomendacionAId'),
        ...S.listaNoIncluyeId('No incluye la B', lista, 'recomendacionBId'),
        ...S.prueba('Todas son suyas', 'pm.expect(json.data.every(function (x) { return x.esMia; })).to.equal(true);'),
      ],
    }),
    req({
      desc: 'Filtrar por especie y categoría',
      metodo: 'GET',
      ruta: `${REC}?especie=GATO&categoria=LIMPIEZA&limite=50`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['recomendacionAId', 'recomendacionBId'],
      tests: [
        ...S.listaIncluyeId('Incluye la B', lista, 'recomendacionBId'),
        ...S.listaNoIncluyeId('No incluye la A (perros)', lista, 'recomendacionAId'),
        ...S.prueba('El administrador puede modificarlas todas', 'pm.expect(json.data.every(function (x) { return x.puedeModificar; })).to.equal(true);'),
      ],
    }),
    req({ desc: 'Una especie desconocida en el filtro se rechaza', metodo: 'GET', ruta: `${REC}?especie=DRAGON`, rol: 'adminPatitas', status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['especie']) }),

    // --- Vista pública --------------------------------------------------------------------------------------------
    publico('Sin token, la ficha ve las activas de la clínica, sin autor ni estado', `${PUB}?limite=50`, {
      status: 200,
      requiere: ['recomendacionAId', 'recomendacionBId'],
      tests: [
        ...S.listaIncluyeId('Incluye la A', lista, 'recomendacionAId'),
        ...S.listaIncluyeId('Incluye la B', lista, 'recomendacionBId'),
        ...S.prueba(
          'Sin autor, sin estado y sin clínica',
          'json.data.forEach(function (x) {',
          '  pm.expect(x).to.not.have.property("autor");',
          '  pm.expect(x).to.not.have.property("activa");',
          '  pm.expect(x).to.not.have.property("clinicaId");',
          '});',
          'pm.expect(json.meta.paginas).to.be.at.least(1);'
        ),
      ],
    }),
    publico('La vista pública filtra por especie', `${PUB}?especie=GATO&limite=50`, {
      status: 200,
      requiere: ['recomendacionAId', 'recomendacionBId'],
      tests: [
        ...S.listaIncluyeId('Incluye la B', lista, 'recomendacionBId'),
        ...S.listaNoIncluyeId('No incluye la A', lista, 'recomendacionAId'),
        ...S.prueba('Todas son de gatos', 'pm.expect(json.data.every(function (x) { return x.especie === "GATO"; })).to.equal(true);'),
      ],
    }),
    publico('El límite máximo de página es 50', `${PUB}?limite=51`, { status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['limite']) }),
    req({ desc: 'Una clínica inexistente no tiene recomendaciones', metodo: 'GET', ruta: '/public/clinicas/{{uuidInexistente}}/recomendaciones', rol: null, status: 404, code: 'CLINICA_NO_ENCONTRADA' }),

    // --- Modificar: autor y administrador ---------------------------------------------------------------------------
    req({
      desc: 'La autora oculta la suya de la ficha pública',
      metodo: 'PATCH',
      ruta: de('recomendacionAId'),
      rol: 'vet1Patitas',
      body: { activa: false },
      status: 200,
      requiere: ['recomendacionAId'],
      tests: S.prueba('Queda inactiva y conserva el título', 'pm.expect(json.data.activa).to.equal(false);', 'pm.expect(json.data.titulo).to.contain("Postman");'),
    }),
    publico('La oculta ya no sale en la vista pública', `${PUB}?limite=50`, {
      status: 200,
      requiere: ['recomendacionAId', 'recomendacionBId'],
      tests: [...S.listaNoIncluyeId('No incluye la A', lista, 'recomendacionAId'), ...S.listaIncluyeId('Sigue la B', lista, 'recomendacionBId')],
    }),
    req({
      desc: 'El administrador la sigue viendo (oculta) en el panel',
      metodo: 'GET',
      ruta: `${REC}?activa=false&limite=50`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['recomendacionAId'],
      tests: S.listaIncluyeId('Incluye la A oculta', lista, 'recomendacionAId'),
    }),
    req({
      desc: 'El administrador corrige la de una veterinaria',
      metodo: 'PATCH',
      ruta: de('recomendacionBId'),
      rol: 'adminPatitas',
      body: { titulo: 'Postman {{runId}} B (corregida)' },
      status: 200,
      requiere: ['recomendacionBId'],
      tests: S.prueba('El título cambia y el autor sigue siendo el original', 'pm.expect(json.data.titulo).to.contain("corregida");', 'pm.expect(json.data.esMia).to.equal(false);'),
    }),

    // --- Permisos y aislamiento ---------------------------------------------------------------------------------------
    req({ desc: 'Una veterinaria no modifica la de su compañera', metodo: 'PATCH', ruta: de('recomendacionBId'), rol: 'vet1Patitas', body: { activa: false }, status: 403, code: 'RECOMENDACION_AJENA', requiere: ['recomendacionBId'] }),
    req({ desc: 'Una veterinaria no borra la de su compañera', metodo: 'DELETE', ruta: de('recomendacionBId'), rol: 'vet1Patitas', status: 403, code: 'RECOMENDACION_AJENA', requiere: ['recomendacionBId'] }),
    req({ desc: 'El administrador de otra clínica no encuentra la recomendación (404)', metodo: 'PATCH', ruta: de('recomendacionAId'), rol: 'adminWasi', body: { activa: true }, status: 404, code: 'RECOMENDACION_NO_ENCONTRADA', requiere: ['recomendacionAId'] }),
    req({ desc: 'Un cuerpo vacío se rechaza', metodo: 'PATCH', ruta: de('recomendacionAId'), rol: 'vet1Patitas', body: {}, status: 400, code: 'VALIDATION_ERROR', requiere: ['recomendacionAId'] }),
    req({ desc: 'Un id que no es UUID se rechaza', metodo: 'DELETE', ruta: `${REC}/no-es-uuid`, rol: 'adminPatitas', status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['id']) }),
    req({ desc: 'El cliente no gestiona recomendaciones', metodo: 'GET', ruta: REC, rol: 'cliente', ...ROL_403 }),
    req({ desc: 'El superadministrador no gestiona recomendaciones', metodo: 'POST', ruta: REC, rol: 'superAdmin', body: cuerpo('X'), ...ROL_403 }),
    req({ desc: 'Sin token no se crea', metodo: 'POST', ruta: REC, rol: null, body: cuerpo('X'), status: 401, code: 'TOKEN_INVALIDO' }),

    // --- Limpieza ----------------------------------------------------------------------------------------------------
    req({ desc: 'La autora borra la suya', metodo: 'DELETE', ruta: de('recomendacionAId'), rol: 'vet1Patitas', status: 204, requiere: ['recomendacionAId'] }),
    req({ desc: 'Borrarla otra vez responde 404', metodo: 'DELETE', ruta: de('recomendacionAId'), rol: 'vet1Patitas', status: 404, code: 'RECOMENDACION_NO_ENCONTRADA', requiere: ['recomendacionAId'] }),
    req({ desc: 'El administrador borra la de la veterinaria 2', metodo: 'DELETE', ruta: de('recomendacionBId'), rol: 'adminPatitas', status: 204, requiere: ['recomendacionBId'] }),
    req({
      desc: 'Termina sin recomendaciones de la prueba',
      metodo: 'GET',
      ruta: `${REC}?limite=50`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['recomendacionAId', 'recomendacionBId'],
      tests: [...S.listaNoIncluyeId('No incluye la A', lista, 'recomendacionAId'), ...S.listaNoIncluyeId('No incluye la B', lista, 'recomendacionBId')],
    }),
  ];
}

module.exports = { carpetaRecomendaciones, DESCRIPCION };
