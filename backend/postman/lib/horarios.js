'use strict';

/**
 * Carpeta 21 de la colección Postman: horarios de veterinarios (Fase B de docs/PLAN_HORARIOS_RECOMENDACIONES.md).
 * Se separa de generar-coleccion.js para no crecer más ese archivo; recibe `req` (identidad) y `S` (lib/scripts).
 */

const DESCRIPCION =
  'Fase B del plan de horarios. El administrador y la veterinaria 1 definen el horario de la veterinaria 1 (semana tipo y excepciones por fecha, con fechas del año 2099 para no depender del día): ' +
  'sin horario la disponibilidad pública no restringe nada; con horario se devuelven los bloques de la semana tipo o los de la excepción; los solapes, más de dos bloques, fechas pasadas y campos ajenos dan 400. ' +
  'Una compañera recibe 403 HORARIO_AJENO, otra clínica 404 y el cliente 403. Con un horario que nunca cubre la hora de la cita, la solicitud del cliente da 422 FUERA_DE_HORARIO. ' +
  'La carpeta empieza y termina SIN horario para poder repetirse (que el personal puede programar fuera de horario se prueba en Jest, para no ocupar horas de otras carpetas).';

function carpetaHorarios({ req, S }) {
  const HOR = '/disponibilidad/veterinarios';
  const VET = '{{vetPatitasId}}';
  const pub = (fecha, id = VET, clinica = '{{clinicaPatitasId}}') => `/public/clinicas/${clinica}/veterinarios/${id}/disponibilidad?fecha=${fecha}`;
  const SEMANA = [
    { diaSemana: 1, inicio: '09:00', fin: '13:00' },
    { diaSemana: 1, inicio: '15:00', fin: '19:00' },
    { diaSemana: 4, inicio: '09:00', fin: '12:00' },
  ];
  const EXCEPCIONES = [
    { fecha: '2099-12-25', libre: true },
    { fecha: '2099-12-31', bloques: [{ inicio: '10:00', fin: '12:00' }] },
  ];
  const vacio = { semana: [], excepciones: [] };
  // Una ventana de 15 min a medianoche (Lima) los 7 días: una cita de 30 min nunca cabe.
  const ventanaMinima = { semana: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ diaSemana: d, inicio: '00:00', fin: '00:15' })), excepciones: [] };
  const hora = (h) => `${String(h).padStart(2, '0')}:00`;
  const tresBloques = [8, 10, 12].map((h) => ({ diaSemana: 2, inicio: hora(h), fin: hora(h + 1) }));
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const guardar = (desc, body, extra = {}) =>
    req({ desc, metodo: 'PUT', ruta: `${HOR}/${VET}`, rol: 'adminPatitas', body, requiere: ['vetPatitasId'], ...extra });
  const publico = (desc, ruta, extra = {}) =>
    req({ desc, metodo: 'GET', ruta, rol: null, requiere: ['vetPatitasId', 'clinicaPatitasId'], ...extra });

  return [
    // --- Punto de partida limpio -------------------------------------------------------------------------------
    guardar('Limpieza previa: dejar a la veterinaria 1 sin horario', vacio, {
      status: 200,
      tests: S.prueba('Sin horario definido', 'pm.expect(json.data.definido).to.equal(false);'),
    }),
    req({
      desc: 'Sin horario, el administrador lo ve vacío (definido false)',
      metodo: 'GET',
      ruta: `${HOR}/${VET}`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['vetPatitasId'],
      tests: S.prueba(
        'Vacío y con la zona horaria de la clínica',
        'pm.expect(json.data.definido).to.equal(false);',
        'pm.expect(json.data.semana).to.have.lengthOf(0);',
        'pm.expect(json.data.excepciones).to.have.lengthOf(0);',
        'pm.expect(json.data.zonaHoraria).to.equal("America/Lima");'
      ),
    }),
    publico('Disponibilidad pública sin horario: no restringe', pub('2099-12-27'), {
      status: 200,
      tests: S.prueba(
        'restringido false y sin bloques',
        'pm.expect(json.data.restringido).to.equal(false);',
        'pm.expect(json.data.bloques).to.have.lengthOf(0);',
        'pm.expect(json.data.ocupados).to.be.an("array");'
      ),
    }),

    // --- Guardar y leer --------------------------------------------------------------------------------------------
    guardar('El administrador guarda semana tipo y excepciones', { semana: SEMANA, excepciones: EXCEPCIONES }, {
      status: 200,
      tests: S.prueba(
        'Devuelve el horario tal como queda',
        'pm.expect(json.data.definido).to.equal(true);',
        'pm.expect(json.data.semana).to.have.lengthOf(3);',
        'pm.expect(json.data.excepciones).to.have.lengthOf(2);',
        'pm.expect(json.data.excepciones[0]).to.eql({ fecha: "2099-12-25", libre: true, bloques: [] });',
        'pm.expect(json.data.excepciones[1].bloques[0]).to.eql({ inicio: "10:00", fin: "12:00" });'
      ),
    }),
    req({
      desc: 'La veterinaria 1 consulta su propio horario',
      metodo: 'GET',
      ruta: `${HOR}/${VET}`,
      rol: 'vet1Patitas',
      status: 200,
      requiere: ['vetPatitasId'],
      tests: S.prueba(
        'Trae los bloques ordenados',
        'pm.expect(json.data.semana[0]).to.eql({ diaSemana: 1, inicio: "09:00", fin: "13:00" });',
        'pm.expect(json.data.semana[2].diaSemana).to.equal(4);'
      ),
    }),
    publico('Disponibilidad pública de un domingo: la semana tipo no lo incluye', pub('2099-12-27'), {
      status: 200,
      tests: S.prueba('Restringido y sin bloques', 'pm.expect(json.data.restringido).to.equal(true);', 'pm.expect(json.data.bloques).to.have.lengthOf(0);'),
    }),
    publico('Disponibilidad pública de un día libre (excepción)', pub('2099-12-25'), {
      status: 200,
      tests: S.prueba('Restringido y sin bloques', 'pm.expect(json.data.restringido).to.equal(true);', 'pm.expect(json.data.bloques).to.have.lengthOf(0);'),
    }),
    publico('Disponibilidad pública de una fecha con bloques propios (la excepción reemplaza la semana)', pub('2099-12-31'), {
      status: 200,
      tests: S.prueba('Solo el bloque de la excepción', 'pm.expect(json.data.bloques).to.eql([{ inicio: "10:00", fin: "12:00" }]);'),
    }),
    req({
      desc: 'La veterinaria 1 guarda su propio horario',
      metodo: 'PUT',
      ruta: `${HOR}/${VET}`,
      rol: 'vet1Patitas',
      body: { semana: SEMANA.slice(0, 1), excepciones: [] },
      status: 200,
      requiere: ['vetPatitasId'],
      tests: S.prueba('Reemplaza todo: un solo bloque y ninguna excepción', 'pm.expect(json.data.semana).to.have.lengthOf(1);', 'pm.expect(json.data.excepciones).to.have.lengthOf(0);'),
    }),

    // --- Validaciones ---------------------------------------------------------------------------------------------
    guardar(
      'Bloques solapados del mismo día se rechazan',
      { semana: [{ diaSemana: 1, inicio: '09:00', fin: '13:00' }, { diaSemana: 1, inicio: '12:00', fin: '14:00' }], excepciones: [] },
      { status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['semana']) }
    ),
    guardar('Más de dos bloques en un día se rechazan', { semana: tresBloques, excepciones: [] }, {
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['semana']),
    }),
    guardar('Una excepción con fecha pasada se rechaza', { semana: [], excepciones: [{ fecha: '2020-01-01', libre: true }] }, {
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['excepciones.0.fecha']),
    }),
    guardar('La clínica no se puede indicar en el cuerpo', { ...vacio, clinicaId: '{{clinicaWasiId}}' }, {
      status: 400,
      code: 'VALIDATION_ERROR',
      requiere: ['clinicaWasiId'],
    }),
    req({ desc: 'Un id que no es UUID se rechaza', metodo: 'GET', ruta: `${HOR}/no-es-uuid`, rol: 'adminPatitas', status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['id']) }),
    publico('Disponibilidad pública sin fecha se rechaza', `/public/clinicas/{{clinicaPatitasId}}/veterinarios/${VET}/disponibilidad`, {
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['fecha']),
    }),
    publico('Disponibilidad pública con una fecha que no existe se rechaza', pub('2099-02-31'), {
      status: 400,
      code: 'VALIDATION_ERROR',
      tests: S.detallesIncluyen(['fecha']),
    }),

    // --- Permisos y aislamiento ----------------------------------------------------------------------------------
    req({ desc: 'Una compañera no ve el horario de la veterinaria 1', metodo: 'GET', ruta: `${HOR}/${VET}`, rol: 'vet2Patitas', status: 403, code: 'HORARIO_AJENO', requiere: ['vetPatitasId'] }),
    req({ desc: 'Una compañera no guarda el horario de la veterinaria 1', metodo: 'PUT', ruta: `${HOR}/${VET}`, rol: 'vet2Patitas', body: vacio, status: 403, code: 'HORARIO_AJENO', requiere: ['vetPatitasId'] }),
    req({ desc: 'El administrador de otra clínica no encuentra a la veterinaria (404)', metodo: 'GET', ruta: `${HOR}/${VET}`, rol: 'adminWasi', status: 404, code: 'VETERINARIO_NO_ENCONTRADO', requiere: ['vetPatitasId'] }),
    req({ desc: 'El cliente no gestiona horarios', metodo: 'GET', ruta: `${HOR}/${VET}`, rol: 'cliente', ...ROL_403, requiere: ['vetPatitasId'] }),
    req({ desc: 'El superadministrador no gestiona horarios', metodo: 'PUT', ruta: `${HOR}/${VET}`, rol: 'superAdmin', body: vacio, ...ROL_403, requiere: ['vetPatitasId'] }),
    req({ desc: 'Sin token no se consulta el horario', metodo: 'GET', ruta: `${HOR}/${VET}`, rol: null, status: 401, code: 'TOKEN_INVALIDO', requiere: ['vetPatitasId'] }),
    publico('Disponibilidad pública de una clínica inexistente (404)', pub('2099-12-27', VET, '{{uuidInexistente}}'), {
      status: 404,
      code: 'CLINICA_NO_ENCONTRADA',
    }),
    publico('Disponibilidad pública de un veterinario inexistente (404)', pub('2099-12-27', '{{uuidInexistente}}'), {
      status: 404,
      code: 'VETERINARIO_NO_ENCONTRADO',
    }),

    // --- Efecto en las reservas del cliente ------------------------------------------------------------------------
    guardar('Horario que nunca cubre una cita de 30 min (ventana de 15 min a medianoche)', ventanaMinima, { status: 200 }),
    req({
      desc: 'El cliente pide una cita fuera del horario de la veterinaria',
      metodo: 'POST',
      ruta: '/citas',
      rol: 'cliente',
      body: {
        clinicaId: '{{clinicaPatitasId}}',
        veterinarioId: VET,
        mascotaId: '{{mascotaId}}',
        servicioId: '{{servicioConsultaId}}',
        fechaHora: '{{fechaCitaA}}',
      },
      status: 422,
      code: 'FUERA_DE_HORARIO',
      requiere: ['vetPatitasId', 'clinicaPatitasId', 'mascotaId', 'servicioConsultaId', 'fechaCitaA'],
    }),

    // --- Limpieza -------------------------------------------------------------------------------------------------
    guardar('Limpieza: la veterinaria 1 vuelve a no tener horario', vacio, {
      status: 200,
      tests: S.prueba('Sin horario definido', 'pm.expect(json.data.definido).to.equal(false);'),
    }),
    req({
      desc: 'Termina sin horario de la prueba',
      metodo: 'GET',
      ruta: `${HOR}/${VET}`,
      rol: 'adminPatitas',
      status: 200,
      requiere: ['vetPatitasId'],
      tests: S.prueba('definido false', 'pm.expect(json.data.definido).to.equal(false);'),
    }),
  ];
}

module.exports = { carpetaHorarios, DESCRIPCION };
