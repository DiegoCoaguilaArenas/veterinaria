'use strict';

/**
 * Carpeta 23 de la colección Postman: ficha informativa, contenido del inicio (banners y clínicas destacadas), reseñas con
 * popularidad y cuentas de la plataforma con sus invitaciones. Se separa de generar-coleccion.js para no crecer más ese
 * archivo; recibe `req` (identidad) y `S` (lib/scripts). Cada bloque borra o revierte lo que crea, así que la carpeta puede repetirse.
 */

const DESCRIPCION =
  'Ficha informativa (solo el SUPER_ADMIN la escribe; la ve el público), banners y clínicas destacadas del inicio (el SUPER_ADMIN gestiona; el inicio ' +
  'los lee sin token), reseñas del cliente sobre su cita COMPLETADA (la de la carpeta 13) con la popularidad pública, y cuentas de la plataforma por ' +
  'invitación (token de un solo uso). Cada bloque deja todo como estaba: la ficha vuelve a vaciarse, el banner y la reseña se borran, las destacadas se ' +
  'vacían y la cuenta invitada se desactiva.';

function carpetaContenido({ req, S }) {
  const ROL_403 = { status: 403, code: 'ROL_NO_PERMITIDO' };
  const V = S.V;
  const FICHA = '/clinicas/{{clinicaPatitasId}}/ficha-informativa';
  const FICHA_PUBLICA = '/public/clinicas/{{clinicaPatitasId}}/ficha-informativa';
  const publico = (desc, metodo, ruta, extra = {}) => req({ desc, metodo, ruta, rol: null, ...extra });

  return [
    // --- Ficha informativa ----------------------------------------------------------------------------------------
    req({
      desc: 'El superadministrador guarda la ficha de Patitas Felices',
      metodo: 'PUT',
      ruta: FICHA,
      rol: 'superAdmin',
      body: { descripcion: 'Ficha Postman {{runId}}', sitioWeb: 'https://patitas.example.pe', horarioTexto: 'Lunes a sábado' },
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Guarda lo enviado y deja el resto en null',
        'pm.expect(json.data.descripcion).to.contain("Postman");',
        'pm.expect(json.data.sitioWeb).to.equal("https://patitas.example.pe");',
        'pm.expect(json.data.facebook).to.equal(null);',
        'pm.expect(Object.keys(json.data)).to.have.lengthOf(5);'
      ),
    }),
    req({ desc: 'Un texto con etiquetas HTML se rechaza', metodo: 'PUT', ruta: FICHA, rol: 'superAdmin', body: { descripcion: '<b>Hola</b>' }, status: 400, code: 'VALIDATION_ERROR', requiere: ['clinicaPatitasId'], tests: S.detallesIncluyen(['descripcion']) }),
    req({ desc: 'Un enlace que no es http(s) se rechaza', metodo: 'PUT', ruta: FICHA, rol: 'superAdmin', body: { sitioWeb: 'javascript:alert(1)' }, status: 400, code: 'VALIDATION_ERROR', requiere: ['clinicaPatitasId'], tests: S.detallesIncluyen(['sitioWeb']) }),
    req({ desc: 'El administrador de la clínica no escribe la ficha (403)', metodo: 'PUT', ruta: FICHA, rol: 'adminPatitas', body: { descripcion: 'Intruso' }, requiere: ['clinicaPatitasId'], ...ROL_403 }),
    req({ desc: 'Una clínica inexistente no tiene ficha (404)', metodo: 'PUT', ruta: '/clinicas/{{uuidInexistente}}/ficha-informativa', rol: 'superAdmin', body: { descripcion: 'x' }, status: 404, code: 'CLINICA_NO_ENCONTRADA' }),
    req({
      desc: 'El superadministrador lee la ficha',
      metodo: 'GET',
      ruta: FICHA,
      rol: 'superAdmin',
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba('Es la que acaba de guardar', 'pm.expect(json.data.descripcion).to.contain("Postman");'),
    }),
    req({ desc: 'El administrador de la clínica no lee la ficha por la ruta de administración (403)', metodo: 'GET', ruta: FICHA, rol: 'adminPatitas', requiere: ['clinicaPatitasId'], ...ROL_403 }),
    publico('Sin token, la ficha pública muestra los cinco campos', 'GET', FICHA_PUBLICA, {
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba('Muestra lo guardado', 'pm.expect(json.data.descripcion).to.contain("Postman");', 'pm.expect(json.data.horarioTexto).to.equal("Lunes a sábado");'),
    }),
    publico('Una clínica inexistente responde 404', 'GET', '/public/clinicas/{{uuidInexistente}}/ficha-informativa', { status: 404, code: 'CLINICA_NO_ENCONTRADA' }),
    req({
      desc: 'Limpieza: la ficha vuelve a quedar vacía',
      metodo: 'PUT',
      ruta: FICHA,
      rol: 'superAdmin',
      body: {},
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba('Los cinco campos en null', 'pm.expect(json.data.descripcion).to.equal(null);', 'pm.expect(json.data.sitioWeb).to.equal(null);'),
    }),

    // --- Banners ------------------------------------------------------------------------------------------------------
    req({
      desc: 'El superadministrador crea un banner',
      metodo: 'POST',
      ruta: '/banners',
      rol: 'superAdmin',
      body: { titulo: 'Postman {{runId}}', texto: 'Banner de prueba', etiquetaBoton: 'Ver', enlace: '/clinicas', estilo: 'ACENTO' },
      status: 201,
      tests: [
        ...S.guardar('bannerPostmanId', 'json.data.id'),
        ...S.prueba('Queda activo, con su estilo y su enlace', 'pm.expect(json.data.activo).to.equal(true);', 'pm.expect(json.data.estilo).to.equal("ACENTO");', 'pm.expect(json.data.enlace).to.equal("/clinicas");'),
      ],
    }),
    req({ desc: 'Un título con HTML se rechaza', metodo: 'POST', ruta: '/banners', rol: 'superAdmin', body: { titulo: '<b>x</b> Postman' }, status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['titulo']) }),
    req({ desc: 'Un enlace javascript: se rechaza', metodo: 'POST', ruta: '/banners', rol: 'superAdmin', body: { titulo: 'Postman enlace', enlace: 'javascript:alert(1)' }, status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['enlace']) }),
    req({ desc: 'El administrador de clínica no crea banners (403)', metodo: 'POST', ruta: '/banners', rol: 'adminPatitas', body: { titulo: 'Postman intruso' }, ...ROL_403 }),
    req({ desc: 'Sin token no se crean banners', metodo: 'POST', ruta: '/banners', rol: null, body: { titulo: 'Postman sin token' }, status: 401, code: 'TOKEN_INVALIDO' }),
    req({
      desc: 'El superadministrador lista todos los banners',
      metodo: 'GET',
      ruta: '/banners',
      rol: 'superAdmin',
      status: 200,
      requiere: ['bannerPostmanId'],
      tests: S.listaIncluyeId('Incluye el banner de la pasada', 'json.data', 'bannerPostmanId'),
    }),
    req({ desc: 'El cliente no lista banners (403)', metodo: 'GET', ruta: '/banners', rol: 'cliente', ...ROL_403 }),
    publico('Sin token, el inicio ve el banner activo', 'GET', '/public/banners', {
      status: 200,
      requiere: ['bannerPostmanId'],
      tests: S.listaIncluyeId('Incluye el banner de la pasada', 'json.data', 'bannerPostmanId'),
    }),
    req({
      desc: 'El superadministrador oculta el banner',
      metodo: 'PATCH',
      ruta: '/banners/{{bannerPostmanId}}',
      rol: 'superAdmin',
      body: { activo: false, texto: null },
      status: 200,
      requiere: ['bannerPostmanId'],
      tests: S.prueba('Queda inactivo y sin texto', 'pm.expect(json.data.activo).to.equal(false);', 'pm.expect(json.data.texto).to.equal(null);'),
    }),
    publico('El banner oculto ya no sale en el inicio', 'GET', '/public/banners', {
      status: 200,
      requiere: ['bannerPostmanId'],
      tests: S.listaNoIncluyeId('No incluye el banner oculto', 'json.data', 'bannerPostmanId'),
    }),
    req({ desc: 'Un cuerpo vacío se rechaza', metodo: 'PATCH', ruta: '/banners/{{bannerPostmanId}}', rol: 'superAdmin', body: {}, status: 400, code: 'VALIDATION_ERROR', requiere: ['bannerPostmanId'] }),
    req({ desc: 'Un banner inexistente responde 404', metodo: 'PATCH', ruta: '/banners/{{uuidInexistente}}', rol: 'superAdmin', body: { activo: true }, status: 404, code: 'BANNER_NO_ENCONTRADO' }),
    req({ desc: 'El superadministrador borra el banner', metodo: 'DELETE', ruta: '/banners/{{bannerPostmanId}}', rol: 'superAdmin', status: 204, requiere: ['bannerPostmanId'] }),
    req({ desc: 'Borrarlo otra vez responde 404', metodo: 'DELETE', ruta: '/banners/{{bannerPostmanId}}', rol: 'superAdmin', status: 404, code: 'BANNER_NO_ENCONTRADO', requiere: ['bannerPostmanId'] }),
    req({ desc: 'Un id que no es UUID se rechaza', metodo: 'DELETE', ruta: '/banners/no-es-uuid', rol: 'superAdmin', status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['id']) }),

    // --- Clínicas destacadas ----------------------------------------------------------------------------------------------
    req({
      desc: 'El superadministrador fija dos clínicas destacadas, Wasi primero',
      metodo: 'PUT',
      ruta: '/destacados/clinicas',
      rol: 'superAdmin',
      body: { clinicaIds: ['{{clinicaWasiId}}', '{{clinicaPatitasId}}'] },
      status: 200,
      requiere: ['clinicaWasiId', 'clinicaPatitasId'],
      tests: S.prueba(
        'Respeta el orden pedido',
        `pm.expect(json.data.map(function (d) { return d.clinica.id; })).to.eql([${V('clinicaWasiId')}, ${V('clinicaPatitasId')}]);`,
        'pm.expect(json.data[0].orden).to.equal(0);',
        'pm.expect(json.data[1].estado).to.equal("ACTIVA");'
      ),
    }),
    req({
      desc: 'El superadministrador ve la lista manual',
      metodo: 'GET',
      ruta: '/destacados/clinicas',
      rol: 'superAdmin',
      status: 200,
      requiere: ['clinicaWasiId'],
      tests: S.prueba('Primero Wasi', `pm.expect(json.data[0].clinica.id).to.equal(${V('clinicaWasiId')});`),
    }),
    publico('Sin token, el inicio ve las destacadas en ese orden', 'GET', '/public/clinicas/destacadas', {
      status: 200,
      requiere: ['clinicaWasiId'],
      tests: S.prueba('Wasi va primero y trae su ficha pública', `pm.expect(json.data[0].id).to.equal(${V('clinicaWasiId')});`, 'pm.expect(json.data[0]).to.have.property("colorPrimario");'),
    }),
    publico('El límite acota la lista', 'GET', '/public/clinicas/destacadas?limite=1', {
      status: 200,
      tests: S.prueba('Una sola clínica', 'pm.expect(json.data).to.have.lengthOf(1);'),
    }),
    publico('Un límite fuera de rango se rechaza', 'GET', '/public/clinicas/destacadas?limite=99', { status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['limite']) }),
    req({ desc: 'Clínicas repetidas se rechazan', metodo: 'PUT', ruta: '/destacados/clinicas', rol: 'superAdmin', body: { clinicaIds: ['{{clinicaWasiId}}', '{{clinicaWasiId}}'] }, status: 400, code: 'VALIDATION_ERROR', requiere: ['clinicaWasiId'] }),
    req({ desc: 'Una clínica inexistente se rechaza (422)', metodo: 'PUT', ruta: '/destacados/clinicas', rol: 'superAdmin', body: { clinicaIds: ['{{uuidInexistente}}'] }, status: 422, code: 'CLINICA_NO_DISPONIBLE' }),
    req({ desc: 'El cliente no fija destacadas (403)', metodo: 'PUT', ruta: '/destacados/clinicas', rol: 'cliente', body: { clinicaIds: [] }, ...ROL_403 }),
    req({ desc: 'El administrador de clínica no ve la lista manual (403)', metodo: 'GET', ruta: '/destacados/clinicas', rol: 'adminPatitas', ...ROL_403 }),
    req({
      desc: 'Limpieza: se vuelve a la selección automática',
      metodo: 'PUT',
      ruta: '/destacados/clinicas',
      rol: 'superAdmin',
      body: { clinicaIds: [] },
      status: 200,
      tests: S.prueba('La lista manual queda vacía', 'pm.expect(json.data).to.eql([]);'),
    }),
    publico('Sin lista manual el inicio usa la selección automática', 'GET', '/public/clinicas/destacadas', {
      status: 200,
      tests: S.prueba('Hay clínicas activas', 'pm.expect(json.data.length).to.be.at.least(1);'),
    }),

    // --- Reseñas ----------------------------------------------------------------------------------------------------------
    req({
      desc: 'El cliente califica su cita completada (la de la carpeta 13)',
      metodo: 'POST',
      ruta: '/resenas',
      rol: 'cliente',
      body: { citaId: '{{citaHistoriaId}}', calificacion: 5, comentario: 'Reseña Postman {{runId}}' },
      status: 201,
      requiere: ['citaHistoriaId', 'clinicaPatitasId'],
      tests: [
        ...S.guardar('resenaId', 'json.data.id'),
        ...S.prueba('Lleva la clínica de la cita', `pm.expect(json.data.clinica.id).to.equal(${V('clinicaPatitasId')});`, 'pm.expect(json.data.calificacion).to.equal(5);'),
      ],
    }),
    req({ desc: 'La misma cita no se califica dos veces (409)', metodo: 'POST', ruta: '/resenas', rol: 'cliente', body: { citaId: '{{citaHistoriaId}}', calificacion: 4 }, status: 409, code: 'RESENA_DUPLICADA', requiere: ['citaHistoriaId'] }),
    req({ desc: 'Una calificación fuera de 1 a 5 se rechaza', metodo: 'POST', ruta: '/resenas', rol: 'cliente', body: { citaId: '{{citaHistoriaId}}', calificacion: 9 }, status: 400, code: 'VALIDATION_ERROR', requiere: ['citaHistoriaId'], tests: S.detallesIncluyen(['calificacion']) }),
    req({ desc: 'Una cita inexistente responde 404', metodo: 'POST', ruta: '/resenas', rol: 'cliente', body: { citaId: '{{uuidInexistente}}', calificacion: 5 }, status: 404, code: 'CITA_NO_ENCONTRADA' }),
    req({ desc: 'El personal no califica (403)', metodo: 'POST', ruta: '/resenas', rol: 'adminPatitas', body: { citaId: '{{uuidInexistente}}', calificacion: 5 }, ...ROL_403 }),
    req({
      desc: 'El cliente ve sus reseñas',
      metodo: 'GET',
      ruta: '/resenas/mias',
      rol: 'cliente',
      status: 200,
      requiere: ['resenaId'],
      tests: S.listaIncluyeId('Incluye la de la pasada', 'json.data', 'resenaId'),
    }),
    req({ desc: 'El personal no tiene «mis reseñas» (403)', metodo: 'GET', ruta: '/resenas/mias', rol: 'vet1Patitas', ...ROL_403 }),
    req({
      desc: 'El cliente corrige su calificación',
      metodo: 'PATCH',
      ruta: '/resenas/{{resenaId}}',
      rol: 'cliente',
      body: { calificacion: 4 },
      status: 200,
      requiere: ['resenaId'],
      tests: S.prueba('Cambia la calificación y conserva el comentario', 'pm.expect(json.data.calificacion).to.equal(4);', 'pm.expect(json.data.comentario).to.contain("Postman");'),
    }),
    req({ desc: 'Otro cliente no puede tocar la reseña (404)', metodo: 'PATCH', ruta: '/resenas/{{resenaId}}', rol: 'clienteNuevo', body: { calificacion: 1 }, status: 404, code: 'RESENA_NO_ENCONTRADA', requiere: ['resenaId'] }),
    req({ desc: 'Un cuerpo vacío se rechaza', metodo: 'PATCH', ruta: '/resenas/{{resenaId}}', rol: 'cliente', body: {}, status: 400, code: 'VALIDATION_ERROR', requiere: ['resenaId'] }),
    publico('Sin token, la ficha ve el resumen y las reseñas con el autor abreviado', 'GET', '/public/clinicas/{{clinicaPatitasId}}/resenas?limite=50', {
      status: 200,
      requiere: ['resenaId', 'clinicaPatitasId'],
      tests: [
        ...S.listaIncluyeId('Incluye la reseña', 'json.data.resenas', 'resenaId'),
        ...S.prueba(
          'Resumen coherente y sin datos del cliente',
          'pm.expect(json.data.resumen.total).to.be.at.least(1);',
          'pm.expect(json.data.resumen.distribucion).to.have.property("4");',
          'json.data.resenas.forEach(function (r) {',
          '  pm.expect(r).to.not.have.property("clienteId");',
          '  pm.expect(r).to.not.have.property("citaId");',
          '});',
          'pm.expect(json.meta.paginas).to.be.at.least(1);'
        ),
      ],
    }),
    publico('Una clínica inexistente no tiene reseñas (404)', 'GET', '/public/clinicas/{{uuidInexistente}}/resenas', { status: 404, code: 'CLINICA_NO_ENCONTRADA' }),
    publico('El límite máximo de página es 50', 'GET', '/public/clinicas/{{clinicaPatitasId}}/resenas?limite=51', { status: 400, code: 'VALIDATION_ERROR', requiere: ['clinicaPatitasId'], tests: S.detallesIncluyen(['limite']) }),
    publico('Sin token, el ranking de popularidad incluye a Patitas Felices', 'GET', '/public/clinicas/populares', {
      status: 200,
      requiere: ['clinicaPatitasId'],
      tests: S.prueba(
        'Patitas aparece con promedio y total',
        `const p = json.data.find(function (x) { return x.clinica.id === ${V('clinicaPatitasId')}; });`,
        'pm.expect(p).to.be.an("object");',
        'pm.expect(p.promedio).to.be.within(1, 5);',
        'pm.expect(p.total).to.be.at.least(1);'
      ),
    }),
    publico('Un límite fuera de rango se rechaza', 'GET', '/public/clinicas/populares?limite=0', { status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['limite']) }),
    req({ desc: 'El cliente borra su reseña', metodo: 'DELETE', ruta: '/resenas/{{resenaId}}', rol: 'cliente', status: 204, requiere: ['resenaId'] }),
    req({ desc: 'Borrarla otra vez responde 404', metodo: 'DELETE', ruta: '/resenas/{{resenaId}}', rol: 'cliente', status: 404, code: 'RESENA_NO_ENCONTRADA', requiere: ['resenaId'] }),
    req({ desc: 'El personal no borra reseñas (403)', metodo: 'DELETE', ruta: '/resenas/{{resenaId}}', rol: 'adminPatitas', requiere: ['resenaId'], ...ROL_403 }),

    // --- Cuentas de la plataforma e invitaciones ------------------------------------------------------------------------
    req({
      desc: 'El superadministrador lista las cuentas de la plataforma',
      metodo: 'GET',
      ruta: '/plataforma/usuarios',
      rol: 'superAdmin',
      status: 200,
      tests: [
        ...S.prueba(
          'Solo cuentas de la plataforma y sin datos sensibles',
          'pm.expect(json.data.usuarios.length).to.be.at.least(1);',
          'json.data.usuarios.forEach(function (u) {',
          '  pm.expect(["SUPER_ADMIN", "EDITOR_CONTENIDO"]).to.include(u.rol);',
          '  pm.expect(u).to.not.have.property("password");',
          '});',
          'pm.expect(pm.response.text()).to.not.contain("tokenHash");'
        ),
        ...S.guardar('superAdminId', 'json.data.usuarios.find(function (u) { return u.rol === "SUPER_ADMIN"; }).id'),
      ],
    }),
    req({ desc: 'El administrador de clínica no lista cuentas de la plataforma (403)', metodo: 'GET', ruta: '/plataforma/usuarios', rol: 'adminPatitas', ...ROL_403 }),
    req({
      desc: 'El superadministrador invita a una editora de contenido',
      metodo: 'POST',
      ruta: '/plataforma/invitaciones',
      rol: 'superAdmin',
      body: { nombre: 'Invitada Postman', email: 'invitada.{{runId}}@clinipet.test', rol: 'EDITOR_CONTENIDO' },
      status: 201,
      tests: [
        ...S.guardar('invitacionId', 'json.data.invitacion.id'),
        ...S.guardar('tokenInvitacion', 'json.data.token'),
        ...S.prueba('Devuelve el token una sola vez y no lo guarda en la invitación', 'pm.expect(json.data.token).to.have.lengthOf(43);', 'pm.expect(json.data.invitacion).to.not.have.property("token");', 'pm.expect(json.data.invitacion).to.not.have.property("tokenHash");'),
      ],
    }),
    req({ desc: 'El mismo correo con invitación vigente se rechaza (409)', metodo: 'POST', ruta: '/plataforma/invitaciones', rol: 'superAdmin', body: { nombre: 'Invitada Postman', email: 'invitada.{{runId}}@clinipet.test', rol: 'EDITOR_CONTENIDO' }, status: 409, code: 'INVITACION_PENDIENTE' }),
    req({ desc: 'Un correo que ya tiene cuenta se rechaza (409)', metodo: 'POST', ruta: '/plataforma/invitaciones', rol: 'superAdmin', body: { nombre: 'Ya existe', email: '{{emailAdminPatitas}}', rol: 'EDITOR_CONTENIDO' }, status: 409, code: 'EMAIL_DUPLICADO', requiere: ['emailAdminPatitas'] }),
    req({ desc: 'Un rol de clínica no se puede invitar', metodo: 'POST', ruta: '/plataforma/invitaciones', rol: 'superAdmin', body: { nombre: 'Rol malo', email: 'malo.{{runId}}@clinipet.test', rol: 'ADMIN_CLINICA' }, status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['rol']) }),
    req({ desc: 'El administrador de clínica no invita (403)', metodo: 'POST', ruta: '/plataforma/invitaciones', rol: 'adminPatitas', body: { nombre: 'Intruso', email: 'intruso.{{runId}}@clinipet.test', rol: 'SUPER_ADMIN' }, ...ROL_403 }),
    req({
      desc: 'La lista de cuentas muestra la invitación pendiente',
      metodo: 'GET',
      ruta: '/plataforma/usuarios',
      rol: 'superAdmin',
      status: 200,
      requiere: ['invitacionId'],
      tests: S.listaIncluyeId('Incluye la invitación', 'json.data.invitaciones', 'invitacionId'),
    }),
    publico('Sin token de sesión, el enlace de la invitación muestra a quién va dirigida', 'GET', '/public/invitaciones/{{tokenInvitacion}}', {
      status: 200,
      requiere: ['tokenInvitacion'],
      tests: S.prueba('Nombre, correo y rol, sin ids', 'pm.expect(json.data.rol).to.equal("EDITOR_CONTENIDO");', 'pm.expect(json.data.email).to.contain("invitada.");', 'pm.expect(json.data).to.not.have.property("id");'),
    }),
    publico('Un enlace mal formado se rechaza', 'GET', '/public/invitaciones/corto', { status: 400, code: 'VALIDATION_ERROR' }),
    publico('Un enlace desconocido responde 404', 'GET', '/public/invitaciones/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', { status: 404, code: 'INVITACION_NO_ENCONTRADA' }),
    publico('Una contraseña demasiado corta se rechaza', 'POST', '/public/invitaciones/{{tokenInvitacion}}/aceptar', { body: { password: 'corta' }, status: 400, code: 'VALIDATION_ERROR', requiere: ['tokenInvitacion'], tests: S.detallesIncluyen(['password']) }),
    publico('La persona invitada elige su contraseña y se crea su cuenta', 'POST', '/public/invitaciones/{{tokenInvitacion}}/aceptar', {
      body: { password: 'Postman12345' },
      status: 201,
      requiere: ['tokenInvitacion'],
      tests: S.prueba('Cuenta sin clínica, activa y con el rol de la invitación', 'pm.expect(json.data.usuario.rol).to.equal("EDITOR_CONTENIDO");', 'pm.expect(json.data.usuario.clinicaId).to.equal(null);', 'pm.expect(json.data.usuario).to.not.have.property("password");'),
    }),
    publico('El enlace sirve una sola vez', 'POST', '/public/invitaciones/{{tokenInvitacion}}/aceptar', { body: { password: 'Postman12345' }, status: 404, code: 'INVITACION_NO_ENCONTRADA', requiere: ['tokenInvitacion'] }),
    publico('Consultar el enlace ya usado responde 404', 'GET', '/public/invitaciones/{{tokenInvitacion}}', { status: 404, code: 'INVITACION_NO_ENCONTRADA', requiere: ['tokenInvitacion'] }),
    req({
      desc: 'La cuenta nueva aparece en la lista (y la invitación ya no)',
      metodo: 'GET',
      ruta: '/plataforma/usuarios',
      rol: 'superAdmin',
      status: 200,
      requiere: ['invitacionId'],
      tests: [
        ...S.guardar('usuarioInvitadoId', 'json.data.usuarios.find(function (u) { return u.email.indexOf("invitada.") === 0; }).id'),
        ...S.listaNoIncluyeId('La invitación ya no está pendiente', 'json.data.invitaciones', 'invitacionId'),
      ],
    }),
    req({
      desc: 'El superadministrador desactiva la cuenta de la pasada (queda inactiva al terminar)',
      metodo: 'PATCH',
      ruta: '/plataforma/usuarios/{{usuarioInvitadoId}}/estado',
      rol: 'superAdmin',
      body: { activo: false },
      status: 200,
      requiere: ['usuarioInvitadoId'],
      tests: S.prueba('Queda inactiva', 'pm.expect(json.data.activo).to.equal(false);'),
    }),
    req({ desc: 'No puede desactivar su propia cuenta (422)', metodo: 'PATCH', ruta: '/plataforma/usuarios/{{superAdminId}}/estado', rol: 'superAdmin', body: { activo: false }, status: 422, code: 'AUTOACCION_NO_PERMITIDA', requiere: ['superAdminId'] }),
    req({ desc: 'Un cliente no es una cuenta de la plataforma (404)', metodo: 'PATCH', ruta: '/plataforma/usuarios/{{clienteId}}/estado', rol: 'superAdmin', body: { activo: false }, status: 404, code: 'USUARIO_NO_ENCONTRADO', requiere: ['clienteId'] }),
    req({ desc: 'Un valor que no es booleano se rechaza', metodo: 'PATCH', ruta: '/plataforma/usuarios/{{usuarioInvitadoId}}/estado', rol: 'superAdmin', body: { activo: 'no' }, status: 400, code: 'VALIDATION_ERROR', requiere: ['usuarioInvitadoId'] }),
    req({ desc: 'El administrador de clínica no cambia estados (403)', metodo: 'PATCH', ruta: '/plataforma/usuarios/{{usuarioInvitadoId}}/estado', rol: 'adminPatitas', body: { activo: true }, requiere: ['usuarioInvitadoId'], ...ROL_403 }),
    req({
      desc: 'Segunda invitación, para revocarla',
      metodo: 'POST',
      ruta: '/plataforma/invitaciones',
      rol: 'superAdmin',
      body: { nombre: 'Invitada Revocada', email: 'revocada.{{runId}}@clinipet.test', rol: 'SUPER_ADMIN' },
      status: 201,
      tests: S.guardar('invitacion2Id', 'json.data.invitacion.id'),
    }),
    req({ desc: 'El superadministrador revoca la invitación', metodo: 'DELETE', ruta: '/plataforma/invitaciones/{{invitacion2Id}}', rol: 'superAdmin', status: 204, requiere: ['invitacion2Id'] }),
    req({ desc: 'Revocarla otra vez responde 404', metodo: 'DELETE', ruta: '/plataforma/invitaciones/{{invitacion2Id}}', rol: 'superAdmin', status: 404, code: 'INVITACION_NO_ENCONTRADA', requiere: ['invitacion2Id'] }),
    req({ desc: 'Un id que no es UUID se rechaza', metodo: 'DELETE', ruta: '/plataforma/invitaciones/no-es-uuid', rol: 'superAdmin', status: 400, code: 'VALIDATION_ERROR', tests: S.detallesIncluyen(['id']) }),
    req({ desc: 'El cliente no revoca invitaciones (403)', metodo: 'DELETE', ruta: '/plataforma/invitaciones/{{invitacion2Id}}', rol: 'cliente', requiere: ['invitacion2Id'], ...ROL_403 }),
  ];
}

module.exports = { DESCRIPCION, carpetaContenido };
