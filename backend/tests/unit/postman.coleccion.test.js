'use strict';

// La colección Postman (backend/postman) no se desincroniza del código ni del seed.
//
// El JSON versionado lo genera postman/generar-coleccion.js (npm run postman:build). Estas pruebas
// comprueban que sigue al día y que cumple las convenciones (nombres únicos, {{baseUrl}}, auth
// explícita, tests propios), que cubre las 53 operaciones del spec OpenAPI y que los usuarios del
// entorno y del servidor de prueba son los del seed real. No arrancan servidor ni usan Newman:
// la ejecución de la colección es `npm run postman:test`.

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { crearEspecificacion } = require('../../src/docs/openapi');
const {
  construirColeccion,
  construirEntorno,
  serializar,
  TOTAL_REQUESTS,
  ARCHIVO_COLECCION,
  ARCHIVO_ENTORNO,
} = require('../../postman/generar-coleccion');

const os = require('os');
const { detectarTipoImagen } = require('../../src/modules/clinicas/clinica.rules');
const { FIXTURES, DIRECTORIO_FIXTURES, MAX_BYTES_LOGO, rutaFixture, asegurarFixtures } = require('../../postman/lib/fixtures');
const { MAX_BYTES_LOGO: MAX_BYTES_API } = require('../../src/middlewares/subirArchivo');

const RAIZ = path.resolve(__dirname, '../..');
const RUTA_SERVIDOR_PRUEBA = path.join(RAIZ, 'postman/servidor-prueba.js');
const RUTA_SEED = path.join(RAIZ, 'prisma/seed.js');

const leer = (ruta) => fs.readFileSync(ruta, 'utf8');

/** Todos los requests de la colección, en orden, con el nombre de su carpeta. */
function requestsDe(coleccion) {
  const lista = [];
  const recorrer = (items, carpeta) => {
    for (const item of items) {
      if (item.item) recorrer(item.item, item.name);
      else lista.push({ carpeta, item });
    }
  };
  recorrer(coleccion.item, '');
  return lista;
}

const scriptDe = (item, evento) => {
  const e = (item.event || []).find((x) => x.listen === evento);
  return e ? e.script.exec.join('\n') : '';
};

describe('Colección Postman (backend/postman)', () => {
  const coleccion = construirColeccion();
  const requests = requestsDe(coleccion);

  function igualOExplica(leido, generado, nombre) {
    try {
      expect(leido).toEqual(generado);
    } catch (err) {
      err.message = `${nombre} desactualizado: ejecuta "npm run postman:build" y vuelve a probar.\n\n${err.message}`;
      throw err;
    }
  }

  test('el JSON versionado de la colección coincide con lo que genera el generador', () => {
    igualOExplica(JSON.parse(leer(ARCHIVO_COLECCION)), coleccion, 'Clinipet.postman_collection.json');
    // Mismo formato byte a byte: así "npm run postman:build" no deja diferencias en el control de versiones.
    expect(leer(ARCHIVO_COLECCION)).toBe(serializar(coleccion));
  });

  test('el JSON versionado del entorno coincide con lo que genera el generador', () => {
    igualOExplica(JSON.parse(leer(ARCHIVO_ENTORNO)), construirEntorno(), 'Clinipet-Local.postman_environment.json');
    expect(leer(ARCHIVO_ENTORNO)).toBe(serializar(construirEntorno()));
  });

  test('la generación es determinista (dos construcciones dan lo mismo)', () => {
    expect(serializar(construirColeccion())).toBe(serializar(construirColeccion()));
  });

  test('usa el esquema v2.1.0 de Postman y el total exportado coincide con los requests', () => {
    expect(coleccion.info.schema).toBe('https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
    expect(requests).toHaveLength(TOTAL_REQUESTS);
  });

  test('las carpetas son las esperadas y siguen el orden de ejecución', () => {
    const nombres = coleccion.item.map((carpeta) => carpeta.name.split(' ')[0]);
    expect(nombres).toEqual(['00', '01', '02', '03', '04', '05', '06a', '06b', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23']);
    for (const carpeta of coleccion.item) expect(carpeta.item.length).toBeGreaterThan(0);
  });

  describe('mascotaId lo obtiene la propia colección (ya no se rellena a mano)', () => {
    const carpeta01 = coleccion.item.find((c) => c.name.startsWith('01 '));
    const ultimo01 = carpeta01.item[carpeta01.item.length - 1];

    test('no es una variable del entorno y sí una variable de estado de la colección', () => {
      expect(construirEntorno().values.map((v) => v.key)).not.toContain('mascotaId');
      const estado = coleccion.variable.find((v) => v.key === 'mascotaId');
      expect(estado).toEqual({ key: 'mascotaId', value: '', type: 'string' });
      // 00.1 borra el estado (y cualquier copia vieja de mascotaId que quedara en el entorno).
      const inicial = scriptDe(requests[0].item, 'prerequest');
      expect(inicial).toContain('"mascotaId"');
      expect(inicial).toContain("pm.environment.unset('mascotaId')");
    });

    test('el último request de la carpeta 01 es GET /mascotas del cliente y guarda mascotaId', () => {
      expect(ultimo01.request.method).toBe('GET');
      expect(ultimo01.request.url.raw).toBe('{{baseUrl}}/mascotas');
      expect(ultimo01.request.auth.bearer[0].value).toBe('{{tokenCliente}}');
      expect(ultimo01.name).toMatch(/→ 200$/);
      const tests = scriptDe(ultimo01, 'test');
      expect(tests).toContain('pm.collectionVariables.set("mascotaId", valor)');
      expect(tests).toContain('Firulais');
    });

    test('todo request de 06b, 08, 12, 13, 15 y 21 que usa mascotaId lo exige en su guardia (la guardia normal, sin casos especiales)', () => {
      const usan = requests.filter(({ item }) => JSON.stringify(item.request).includes('{{mascotaId}}'));
      expect(usan.length).toBeGreaterThan(0);
      const carpetas = new Set(usan.map((r) => r.carpeta.split(' ')[0]));
      expect([...carpetas].sort()).toEqual(['06b', '08', '12', '13', '15', '21']);
      for (const { item } of usan) {
        expect(scriptDe(item, 'prerequest')).toContain('"mascotaId"');
      }
      // La carpeta 06b entera depende de mascotaId (también los requests que solo usan los ids de las citas).
      for (const { item } of requests.filter((r) => r.carpeta.startsWith('06b'))) {
        expect(scriptDe(item, 'prerequest')).toContain('"mascotaId"');
      }
    });

    test('no queda rastro de la pasada "sin mascotaId" ni de la guardia antigua', () => {
      const todo = JSON.stringify(coleccion);
      expect(todo).not.toContain('requiere mascotaId');
      expect(todo).not.toContain('soloSinMascota');
      for (const archivo of ['postman/generar-coleccion.js', 'postman/probar-con-fake.js', 'postman/lib/scripts.js']) {
        const texto = leer(path.join(RAIZ, archivo));
        expect(texto).not.toContain('REQUESTS_CON_MASCOTA');
        expect(texto).not.toContain('REQUESTS_SOLO_SIN_MASCOTA');
        expect(texto).not.toContain('soloSinMascota');
      }
    });
  });

  describe('idempotencia: las carpetas nuevas se limpian solas', () => {
    const carpeta = (prefijo) => coleccion.item.find((c) => c.name.startsWith(`${prefijo} `)).item;
    const cuerpo = (item) => (item.request.body ? item.request.body.raw : '');

    test('la carpeta 10 termina restaurando los colores originales de la marca', () => {
      const marcas = carpeta('10').filter((i) => i.request.method === 'PUT' && i.request.url.raw.endsWith('/clinicas/mia/marca'));
      const ultima = marcas[marcas.length - 1];
      expect(cuerpo(ultima)).toContain('{{colorPrimarioOriginal}}');
      expect(cuerpo(ultima)).toContain('{{colorSecundarioOriginal}}');
      // Los originales se guardan antes de tocar nada (el primer request de la carpeta es el GET /clinicas/mia).
      const primero = carpeta('10')[0];
      expect(primero.request.url.raw).toBe('{{baseUrl}}/clinicas/mia');
      expect(scriptDe(primero, 'test')).toContain('pm.collectionVariables.set("colorPrimarioOriginal"');
    });

    test('la carpeta 11 deja SUSPENDIDA la clínica que crea (nunca la reactiva)', () => {
      const cambios = carpeta('11').filter((i) => i.request.method === 'PATCH' && i.request.url.raw.includes('/estado'));
      expect(cambios.some((i) => cuerpo(i).includes('SUSPENDIDA') && i.request.url.raw.includes('{{clinicaNuevaId}}'))).toBe(true);
      expect(carpeta('11').some((i) => cuerpo(i).includes('"ACTIVA"'))).toBe(false);
      // La clínica y el correo del administrador salen de la pasada (runId): ejecuciones sucesivas no chocan.
      const inicial = scriptDe(requests[0].item, 'prerequest');
      expect(inicial).toContain("'postman-' + runId");
      expect(inicial).toContain("'@postman.test'");
    });

    test('la carpeta 08 elimina la mascota que crea', () => {
      const items = carpeta('08');
      const crea = items.find((i) => i.request.method === 'POST' && scriptDe(i, 'test').includes('"mascotaPostmanId"'));
      expect(crea).toBeDefined();
      const borra = items.filter(
        (i) =>
          i.request.method === 'DELETE' &&
          i.request.url.raw.endsWith('/mascotas/{{mascotaPostmanId}}') &&
          i.request.auth.bearer[0].value === '{{tokenCliente}}'
      );
      expect(borra.length).toBeGreaterThan(0);
    });

    test('el administrador de la clínica nueva usa un token y un correo de la pasada (no del entorno)', () => {
      const login = carpeta('11').find(
        (i) => i.request.method === 'POST' && i.request.url.raw.endsWith('/auth/login') && i.name.includes('→ 200')
      );
      expect(cuerpo(login)).toContain('{{emailAdminNuevo}}');
      expect(scriptDe(login, 'test')).toContain('pm.collectionVariables.set("tokenAdminNuevo"');
      expect(construirEntorno().values.map((v) => v.key)).not.toContain('emailAdminNuevo');
      expect(coleccion.variable.map((v) => v.key)).toEqual(
        expect.arrayContaining(['emailAdminNuevo', 'tokenAdminNuevo', 'slugClinicaNueva', 'clinicaNuevaId'])
      );
    });
  });

  describe('idempotencia: veterinarios (12) e historia clínica (13) no dejan nada que bloquee la pasada siguiente', () => {
    const carpeta = (prefijo) => coleccion.item.find((c) => c.name.startsWith(`${prefijo} `)).item;
    const cuerpo = (item) => (item.request.body ? item.request.body.raw : '');
    const token = (item) => (item.request.auth.bearer ? item.request.auth.bearer[0].value : null);
    const es = (item, metodo, ruta) => item.request.method === metodo && item.request.url.raw === `{{baseUrl}}${ruta}`;
    const posicion = (items, predicado) => items.findIndex(predicado);

    test('la carpeta 12 da de alta al veterinario con un correo de la pasada y lo deja INACTIVO', () => {
      const items = carpeta('12');
      const alta = items.find((i) => es(i, 'POST', '/veterinarios') && i.name.includes('→ 201'));
      expect(alta).toBeDefined();
      expect(token(alta)).toBe('{{tokenAdminPatitas}}');
      expect(JSON.parse(cuerpo(alta)).email).toBe('{{emailVetNuevo}}');
      expect(scriptDe(alta, 'test')).toContain('pm.collectionVariables.set("veterinarioNuevoId"');

      const estados = items.filter((i) => /^\{\{baseUrl\}\}\/veterinarios\/\{\{[A-Za-z0-9]+\}\}\/estado$/.test(i.request.url.raw));
      const ultimo = estados[estados.length - 1];
      // La última acción de estado de toda la carpeta es una desactivación del veterinario nuevo (nunca queda activo).
      expect(token(ultimo)).toBe('{{tokenAdminPatitas}}');
      expect(ultimo.request.url.raw).toBe('{{baseUrl}}/veterinarios/{{veterinarioNuevoId}}/estado');
      expect(JSON.parse(cuerpo(ultimo))).toEqual({ activo: false });
      expect(ultimo.name).toMatch(/→ 200$/);

      const inicial = scriptDe(requests[0].item, 'prerequest');
      expect(inicial).toContain("'vet.' + runId + '@postman.test'");
      expect(construirEntorno().values.map((v) => v.key)).not.toContain('emailVetNuevo');
      expect(coleccion.variable.map((v) => v.key)).toEqual(
        expect.arrayContaining([
          'veterinarioNuevoId',
          'emailVetNuevo',
          'tokenVetNuevo',
          'citaVetNuevoId',
          'citaHistoriaId',
          'fechaCitaH',
          'fechaCitaVetNuevo',
        ])
      );
    });

    test('la carpeta 12 prueba el bloqueo por citas pendientes y cancela la cita antes de desactivar', () => {
      const items = carpeta('12');
      const reserva = posicion(items, (i) => es(i, 'POST', '/citas') && i.name.includes('→ 201'));
      const bloqueo = posicion(
        items,
        (i) => i.name.endsWith('→ 409') && scriptDe(i, 'test').includes('VETERINARIO_CON_CITAS_PENDIENTES')
      );
      const cancela = posicion(
        items,
        (i) => es(i, 'PATCH', '/citas/{{citaVetNuevoId}}/estado') && cuerpo(i).includes('CANCELADA')
      );
      const baja = posicion(
        items,
        (i) => es(i, 'PATCH', '/veterinarios/{{veterinarioNuevoId}}/estado') && i.name.endsWith('→ 200')
      );
      expect(reserva).toBeGreaterThanOrEqual(0);
      expect(bloqueo).toBeGreaterThan(reserva);
      expect(cancela).toBeGreaterThan(bloqueo);
      expect(baja).toBeGreaterThan(cancela);
      // El cliente reserva con el veterinario nuevo en una fecha propia de la pasada.
      expect(cuerpo(items[reserva])).toContain('{{fechaCitaVetNuevo}}');
      expect(cuerpo(items[reserva])).toContain('{{veterinarioNuevoId}}');
    });

    test('la carpeta 12 cambia la contraseña del veterinario nuevo y comprueba el login con la antigua, la nueva y tras la baja', () => {
      const items = carpeta('12');
      const cambio = items.find((i) => es(i, 'PATCH', '/auth/password') && i.name.endsWith('→ 200'));
      expect(cambio).toBeDefined();
      expect(token(cambio)).toBe('{{tokenVetNuevo}}');
      const despues = items.filter((i) => es(i, 'POST', '/auth/login') && items.indexOf(i) > items.indexOf(cambio));
      const status = despues.map((i) => i.name.slice(-3));
      expect(status).toEqual(expect.arrayContaining(['401', '200', '403']));
    });

    test('la carpeta 13 registra la historia con una cita PRESENCIAL (iniciar-virtual exige estar a 15 minutos de la hora)', () => {
      const items = carpeta('13');
      const reserva = items.find((i) => es(i, 'POST', '/citas'));
      expect(token(reserva)).toBe('{{tokenCliente}}');
      expect(cuerpo(reserva)).toContain('{{fechaCitaH}}');
      expect(cuerpo(reserva)).not.toContain('VIRTUAL');
      expect(items.some((i) => i.request.url.raw.includes('/iniciar-virtual'))).toBe(false);
      expect(scriptDe(reserva, 'test')).toContain('pm.collectionVariables.set("citaHistoriaId"');
    });

    test('la carpeta 13 lleva su cita a EN_CURSO, escribe la historia y termina COMPLETADA (nunca bloquea el horario)', () => {
      const items = carpeta('13');
      const delEstado = (i) => es(i, 'PATCH', '/citas/{{citaHistoriaId}}/estado');
      expect(items.filter(delEstado).map((i) => JSON.parse(cuerpo(i)).estado)).toEqual(['CONFIRMADA', 'EN_CURSO', 'COMPLETADA']);
      const enCurso = posicion(items, (i) => delEstado(i) && cuerpo(i).includes('EN_CURSO'));
      const completada = posicion(items, (i) => delEstado(i) && cuerpo(i).includes('COMPLETADA'));
      const registro = posicion(items, (i) => es(i, 'POST', '/citas/{{citaHistoriaId}}/historia') && i.name.endsWith('→ 201'));
      expect(registro).toBeGreaterThan(enCurso);
      expect(completada).toBeGreaterThan(registro);
      // El cliente solo ve la historia tras completar la cita: 404 antes y 200 después.
      const clienteGet = items.filter((i) => es(i, 'GET', '/citas/{{citaHistoriaId}}/historia') && token(i) === '{{tokenCliente}}');
      expect(clienteGet.map((i) => i.name.slice(-3))).toEqual(['404', '200']);
      expect(items.indexOf(clienteGet[0])).toBeLessThan(completada);
      expect(items.indexOf(clienteGet[1])).toBeGreaterThan(completada);
      // Ninguna cita de la carpeta se cancela: acaba COMPLETADA.
      expect(items.some((i) => i.request.method === 'PATCH' && cuerpo(i).includes('CANCELADA'))).toBe(false);
    });

    test('las fechas nuevas de 00.1 no chocan con las de 06b, caben en la ventana de reserva y cambian entre pasadas', () => {
      const MIN = 60 * 1000;
      const script = scriptDe(requests[0].item, 'prerequest');
      const calcular = (ahora) => {
        const variables = {};
        class FechaFija extends Date {
          constructor(...args) {
            if (args.length === 0) super(ahora);
            else super(...args);
          }

          static now() {
            return ahora;
          }
        }
        const pm = {
          collectionVariables: {
            set: (k, v) => {
              variables[k] = v;
            },
            unset: () => {},
          },
          environment: { unset: () => {} },
          variables: { get: () => 'http://localhost/api' }, // la guardia de 00.1 solo exige baseUrl
          execution: {
            skipRequest: () => {
              throw new Error('00.1 no debería saltarse');
            },
          },
        };
        vm.runInNewContext(script, { pm, Date: FechaFija, Math });
        return variables;
      };
      const ms = (iso) => new Date(iso).getTime();
      const instantes = [
        Date.UTC(2030, 0, 14, 12, 0, 0),
        Date.UTC(2030, 0, 14, 23, 59, 30), // último minuto del día
        Date.UTC(2030, 5, 30, 0, 0, 0),
        Date.UTC(2030, 2, 1, 15, 59, 0), // minuto 959 del ciclo: el último bloque
      ];
      for (const ahora of instantes) {
        const v = calcular(ahora);
        // Con la misma veterinaria 1: A, B y V (06b) y H (13) ocupan cuatro tramos de 30 minutos distintos.
        const tramos = [v.fechaCitaA, v.fechaCitaB, v.fechaCitaV, v.fechaCitaH].map(ms).sort((a, b) => a - b);
        for (let i = 1; i < tramos.length; i += 1) expect(tramos[i] - tramos[i - 1]).toBeGreaterThanOrEqual(30 * MIN);
        expect(ms(v.fechaCitaH)).toBe(ms(v.fechaCitaA) + 90 * MIN);
        for (const fecha of [v.fechaCitaH, v.fechaCitaVetNuevo]) {
          expect(ms(fecha)).toBeGreaterThan(ahora + 15 * MIN);
          expect(ms(fecha) + 30 * MIN).toBeLessThanOrEqual(ahora + 90 * 24 * 60 * MIN);
        }
        expect(v.emailVetNuevo).toBe(`vet.${v.runId}@postman.test`);
      }
      // Dos pasadas en minutos distintos usan bloques horarios distintos.
      expect(calcular(instantes[0]).fechaCitaH).not.toBe(calcular(instantes[0] + MIN).fechaCitaH);
    });
  });

  describe('carpeta 15 (Solicitudes y pacientes): flujo, privacidad y limpieza', () => {
    const items = coleccion.item.find((c) => c.name.startsWith('15 ')).item;
    const nombre = (i) => i.name;
    const token = (i) => (i.request.auth.bearer ? i.request.auth.bearer[0].value : null);
    const cuerpo = (i) => (i.request.body ? JSON.parse(i.request.body.raw) : null);
    const ruta = (i) => `${i.request.method} ${i.request.url.raw.replace('{{baseUrl}}', '')}`;
    const buscar = (parte) => items.find((i) => nombre(i).includes(parte));

    test('ejerce las 5 operaciones nuevas y todos los códigos de la fase', () => {
      const rutas = items.map(ruta).join('\n');
      for (const esperado of [
        'GET /citas/solicitudes?',
        'GET /citas/solicitudes\n',
        'GET /citas/solicitudes/resumen',
        'PATCH /citas/{{solicitudAId}}/leida',
        'GET /pacientes?q=',
        'GET /pacientes\n',
        'GET /pacientes/buscar?email=',
      ]) {
        expect(rutas + '\n').toContain(esperado);
      }
      const nombres = items.map(nombre).join('\n');
      for (const codigo of [
        '→ 409', // SOLICITUD_DUPLICADA, HORARIO_NO_DISPONIBLE
        '→ 404', // CITA_NO_ENCONTRADA, PACIENTE_NO_ENCONTRADO
        '→ 403',
        '→ 400',
        '→ 422',
      ]) {
        expect(nombres).toContain(codigo);
      }
      for (const code of ['SOLICITUD_DUPLICADA', 'HORARIO_NO_DISPONIBLE', 'PACIENTE_NO_ENCONTRADO', 'NO_ES_VETERINARIO_ASIGNADO', 'CITA_NO_ENCONTRADA']) {
        expect(items.some((i) => scriptDe(i, 'test').includes(`"${code}"`))).toBe(true);
      }
    });

    test('dos solicitudes solapadas se crean (201) y la segunda aceptación da 409; la rechazada lleva motivo', () => {
      const a = buscar('solicitud A)');
      const b = buscar('solicitud B)');
      expect(a.name).toMatch(/→ 201$/);
      expect(b.name).toMatch(/→ 201$/);
      expect(cuerpo(a).fechaHora).toBe('{{fechaSolicitudA}}');
      expect(cuerpo(b).fechaHora).toBe('{{fechaSolicitudB}}');
      const aceptaB = buscar('acepta la solicitud B');
      expect(aceptaB.name).toMatch(/→ 409$/);
      expect(scriptDe(aceptaB, 'test')).toContain('HORARIO_NO_DISPONIBLE');
      const rechaza = buscar('rechaza la solicitud B con motivo');
      expect(cuerpo(rechaza)).toEqual({ estado: 'RECHAZADA', motivoRechazo: expect.any(String) });
      expect(buscar('sin indicar el motivo').name).toMatch(/→ 400$/);
    });

    test('la veterinaria 2 (que ninguna otra carpeta usa para citas) recibe las solicitudes, así que no chocan con A, B, V ni H', () => {
      for (const i of items.filter((x) => x.request.method === 'POST' && x.request.url.raw.endsWith('/citas'))) {
        const c = cuerpo(i);
        if (c.veterinarioId) expect(['{{vet2PatitasId}}', '{{vetPatitasId}}']).toContain(c.veterinarioId);
        else expect(token(i)).toBe('{{tokenVet2Patitas}}'); // la veterinaria agenda para sí misma
      }
    });

    test('la bandeja no expone datos personales y solo el veterinario asignado marca como leída (el administrador no)', () => {
      const bandeja = buscar('abre la bandeja');
      expect(scriptDe(bandeja, 'test')).toContain('emailEnmascarado');
      expect(scriptDe(bandeja, 'test')).toContain('"telefono"');
      expect(scriptDe(bandeja, 'test')).toContain('pm.variables.get("emailCliente")');
      expect(buscar('como leída siendo administrador').name).toMatch(/→ 403$/);
      expect(token(buscar('como leída siendo administrador'))).toBe('{{tokenAdminPatitas}}');
      expect(buscar('como leída siendo la veterinaria 1').name).toMatch(/→ 403$/);
      expect(buscar('como leída siendo otra clínica').name).toMatch(/→ 404$/);
    });

    test('el paciente se busca por correo exacto y el cliente ve la cita programada (origen CLINICA)', () => {
      const busca = buscar('busca a un paciente por su correo exacto');
      expect(busca.request.url.raw).toBe('{{baseUrl}}/pacientes/buscar?email={{emailCliente}}');
      expect(token(busca)).toBe('{{tokenVet2Patitas}}');
      const programa = buscar('programa una cita para el paciente');
      expect(cuerpo(programa)).toEqual({
        mascotaId: '{{mascotaId}}',
        servicioId: '{{servicioConsultaId}}',
        fechaHora: '{{fechaCitaStaff}}',
        motivo: expect.any(String),
      });
      expect(scriptDe(buscar('ve la cita programada por la clínica'), 'test')).toContain('"CLINICA"');
    });

    test('se limpia sola: el cliente cancela la cita programada y la solicitud A confirmada', () => {
      const limpiezas = items.filter((i) => i.name.includes('(limpieza)'));
      expect(limpiezas).toHaveLength(2);
      for (const i of limpiezas) {
        expect(i.request.method).toBe('PATCH');
        expect(token(i)).toBe('{{tokenCliente}}');
        expect(cuerpo(i).estado).toBe('CANCELADA');
      }
      expect(limpiezas.map((i) => i.request.url.raw)).toEqual([
        '{{baseUrl}}/citas/{{citaStaffId}}/estado',
        '{{baseUrl}}/citas/{{solicitudAId}}/estado',
      ]);
    });

    test('00.1 calcula las fechas de la carpeta 15 (veterinaria 2) dentro de la ventana de reserva', () => {
      const inicial = scriptDe(requests[0].item, 'prerequest');
      for (const variable of ['fechaSolicitudA', 'fechaSolicitudB', 'fechaCitaStaff', 'solicitudAId', 'solicitudBId', 'citaStaffId', 'mascotaSolicitanteId']) {
        expect(inicial).toContain(`"${variable}"`);
      }
      expect(inicial).toContain("pm.collectionVariables.set('fechaSolicitudA', iso(t0))");
      expect(inicial).toContain("pm.collectionVariables.set('fechaSolicitudB', iso(t0 + 15 * MIN))");
      expect(inicial).toContain("pm.collectionVariables.set('fechaCitaStaff', iso(t0 + 60 * MIN))");
    });
  });

  describe('carpeta 14 (Chatbot): cupo de mensajes y casos esperados', () => {
    const items = coleccion.item.find((c) => c.name.startsWith('14 ')).item;
    const cuerpo = (item) => (item.request.body ? JSON.parse(item.request.body.raw) : null);
    const token = (item) => (item.request.auth.bearer ? item.request.auth.bearer[0].value : null);
    const nombre = (item) => item.name;

    test('tiene 6 requests: bienvenida, 3 mensajes con respuesta/404, uno vacío (400) y la bienvenida sin token (401)', () => {
      expect(items).toHaveLength(6);
      expect(items.map((i) => i.name.match(/→ (\d+)$/)[1])).toEqual(['200', '200', '200', '400', '404', '401']);
      expect(items.map((i) => `${i.request.method} ${i.request.url.raw.split('?')[0]}`)).toEqual([
        'GET {{baseUrl}}/chatbot/bienvenida',
        'POST {{baseUrl}}/chatbot/mensajes',
        'POST {{baseUrl}}/chatbot/mensajes',
        'POST {{baseUrl}}/chatbot/mensajes',
        'POST {{baseUrl}}/chatbot/mensajes',
        'GET {{baseUrl}}/chatbot/bienvenida',
      ]);
    });

    test('no consume más de 3 mensajes del cupo por pasada (20 por minuto por usuario); el vacío lo rechaza la validación', () => {
      const mensajes = items.filter((i) => i.request.method === 'POST');
      // Los POST con texto vacío no llegan al servicio (400 de validación): no descuentan cupo.
      const consumen = mensajes.filter((i) => cuerpo(i).texto !== '');
      expect(consumen.length).toBeLessThanOrEqual(3);
      expect(mensajes.length).toBeLessThanOrEqual(4);
      // Con el cliente de la pasada (su propio cupo), repetir la colección nunca lo agota.
      for (const i of mensajes) expect(token(i)).toBe('{{tokenClienteNuevo}}');
    });

    test('cada request declara su auth y los casos clave comprueban intención y código de error', () => {
      const tests = (i) => scriptDe(i, 'test');
      expect(token(items[5])).toBeNull(); // noauth explícito
      expect(items[5].request.auth.type).toBe('noauth');
      expect(tests(items[0])).toContain('"bienvenida"');
      expect(tests(items[1])).toContain('servicios_clinica');
      expect(tests(items[1])).toContain('Consulta general');
      expect(tests(items[2])).toContain('consejo_medico');
      expect(tests(items[2])).toContain('diagn');
      expect(tests(items[3])).toContain('VALIDATION_ERROR');
      expect(tests(items[4])).toContain('CLINICA_NO_ENCONTRADA');
      expect(tests(items[5])).toContain('TOKEN_INVALIDO');
      expect(cuerpo(items[1]).texto).toBe('¿Qué servicios ofrecen?');
      expect(cuerpo(items[3])).toEqual({ texto: '', clinicaSlug: '{{clinicaPatitasSlug}}' });
      expect(nombre(items[4])).toContain('no existe');
    });
  });

  test('los nombres de los requests son únicos y siguen el formato "NN.MM Descripción (rol) → STATUS"', () => {
    const nombres = requests.map((r) => r.item.name);
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const nombre of nombres) {
      expect(nombre).toMatch(/^\d{2}[ab]?\.\d+ .+ \(.+\) → \d{3}$/);
    }
  });

  test('toda URL empieza por {{baseUrl}}', () => {
    for (const { item } of requests) {
      expect(item.request.url.raw.startsWith('{{baseUrl}}')).toBe(true);
      expect(item.request.url.host).toEqual(['{{baseUrl}}']);
    }
  });

  test('todo request declara su autenticación de forma explícita (bearer o noauth)', () => {
    expect(coleccion.auth).toEqual({ type: 'noauth' });
    for (const { item } of requests) {
      const { auth } = item.request;
      expect(auth).toBeDefined();
      expect(['bearer', 'noauth']).toContain(auth.type);
      if (auth.type === 'bearer') {
        expect(auth.bearer[0].key).toBe('token');
        expect(auth.bearer[0].value.length).toBeGreaterThan(0);
      }
    }
  });

  test('todo request tiene al menos un pm.test propio y una guardia en el pre-request', () => {
    for (const { item } of requests) {
      expect(scriptDe(item, 'test')).toContain('pm.test(');
      expect(scriptDe(item, 'prerequest')).toContain('pm.execution.skipRequest()');
    }
  });

  test('el script de la colección valida tiempo, ausencia de 5xx y el envelope', () => {
    const exec = coleccion.event.find((e) => e.listen === 'test').script.exec.join('\n');
    expect(exec).toContain('3000');
    expect(exec).toContain('below(500)');
    expect(exec).toContain('success');
    expect(exec).toContain('error.code');
  });

  test('cada operación documentada en el spec OpenAPI tiene al menos un request', () => {
    const normalizar = (ruta) => ruta.replace(/\{\{[^}]+\}\}/g, '{param}').replace(/\{[^}]+\}/g, '{param}');
    const cubiertas = new Set(
      requests.map(({ item }) => {
        const sinBase = item.request.url.raw.replace('{{baseUrl}}', '').split('?')[0];
        return `${item.request.method} ${normalizar(sinBase)}`;
      })
    );

    const spec = crearEspecificacion();
    const operaciones = [];
    for (const [ruta, metodos] of Object.entries(spec.paths)) {
      for (const metodo of Object.keys(metodos)) operaciones.push(`${metodo.toUpperCase()} ${normalizar(ruta)}`);
    }
    expect(operaciones).toHaveLength(123);
    const sinRequest = operaciones.filter((op) => !cubiertas.has(op));
    // Si falla, el diff muestra las operaciones del spec que ningún request de la colección ejercita.
    expect(sinRequest).toEqual([]);
  });

  test('toda variable {{x}} usada está declarada en la colección o en el entorno', () => {
    const declaradas = new Set([
      ...coleccion.variable.map((v) => v.key),
      ...construirEntorno().values.map((v) => v.key),
    ]);
    const usadas = new Set();
    for (const { item } of requests) {
      const texto = JSON.stringify([item.request.url, item.request.header, item.request.body, item.request.auth]);
      for (const m of texto.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)) usadas.add(m[1]);
    }
    const sinDeclarar = [...usadas].filter((v) => !declaradas.has(v));
    expect(sinDeclarar).toEqual([]);
  });

  describe('carpeta 17 (Logo y plantilla): multipart, fixtures y limpieza', () => {
    const items = () => coleccion.item.find((c) => c.name.startsWith('17 ')).item;
    const cuerpo = (item) => (item.request.body ? item.request.body.raw : '');
    const token = (item) => (item.request.auth.bearer ? item.request.auth.bearer[0].value : null);
    const es = (item, metodo, ruta) => item.request.method === metodo && item.request.url.raw === `{{baseUrl}}${ruta}`;
    const subidas = () => items().filter((i) => i.request.body && i.request.body.mode === 'formdata');

    test('las subidas son formdata con un único archivo de postman/fixtures y SIN Content-Type fijado a mano', () => {
      expect(subidas().length).toBeGreaterThanOrEqual(8);
      for (const item of subidas()) {
        expect(item.request.method).toBe('POST');
        expect(item.request.url.raw).toBe('{{baseUrl}}/clinicas/mia/logo');
        expect(item.request.body.formdata).toHaveLength(1);
        const [parte] = item.request.body.formdata;
        expect(parte.type).toBe('file');
        expect(parte.src.startsWith('postman/fixtures/')).toBe(true);
        expect(Object.keys(FIXTURES)).toContain(parte.src.replace('postman/fixtures/', ''));
        expect(item.request.header.map((h) => h.key.toLowerCase())).not.toContain('content-type'); // lo fija Newman con su boundary
      }
    });

    test('cubre 200 (PNG y JPEG), 413, 415 (SVG y texto renombrado), 400 (sin archivo y otro campo), 403 (vet y cliente) y 401', () => {
      const texto = subidas().map((i) => i.name).join('\n');
      expect(texto).toMatch(/Subir un PNG.*→ 200/);
      expect(texto).toMatch(/JPEG.*→ 200/);
      expect(texto).toMatch(/1 MiB.*→ 413/);
      expect(texto).toMatch(/SVG.*→ 415/);
      expect(texto).toMatch(/texto renombrado.*→ 415/);
      expect(texto).toMatch(/campo distinto.*→ 400/);
      expect(texto).toMatch(/veterinaria.*→ 403/);
      expect(texto).toMatch(/cliente.*→ 403/);
      expect(texto).toMatch(/sin token.*→ 401/);
      // 400 "sin archivo" (cuerpo JSON vacío) y la prueba del archivo grande
      expect(items().some((i) => es(i, 'POST', '/clinicas/mia/logo') && cuerpo(i) === '{}' && i.name.endsWith('→ 400'))).toBe(true);
      expect(subidas().some((i) => i.request.body.formdata[0].src.endsWith('logo-grande.png'))).toBe(true);
    });

    test('las subidas usan al admin de Patitas o de Wasi (aislamiento) y al rol que corresponde en las prohibidas', () => {
      const tokens = new Set(subidas().map(token));
      expect(tokens).toEqual(new Set(['{{tokenAdminPatitas}}', '{{tokenAdminWasi}}', '{{tokenVet1Patitas}}', '{{tokenCliente}}', null]));
    });

    test('la carpeta termina sin logos subidos y con la plantilla original restaurada', () => {
      const lista = items();
      const indices = (predicado) => lista.map((i, n) => [i, n]).filter(([i]) => predicado(i)).map(([, n]) => n);
      const borradosPatitas = indices((i) => es(i, 'DELETE', '/clinicas/mia/logo') && token(i) === '{{tokenAdminPatitas}}');
      const subidasPatitas = indices((i) => subidas().includes(i) && token(i) === '{{tokenAdminPatitas}}');
      expect(borradosPatitas.length).toBeGreaterThanOrEqual(2);
      // el último borrado de Patitas va DESPUÉS de su última subida
      expect(borradosPatitas[borradosPatitas.length - 1]).toBeGreaterThan(subidasPatitas[subidasPatitas.length - 1]);
      // Wasi: la subida está seguida de su borrado
      const subidaWasi = indices((i) => subidas().includes(i) && token(i) === '{{tokenAdminWasi}}')[0];
      const borradoWasi = indices((i) => es(i, 'DELETE', '/clinicas/mia/logo') && token(i) === '{{tokenAdminWasi}}')[0];
      expect(subidaWasi).toBeGreaterThanOrEqual(0);
      expect(borradoWasi).toBeGreaterThan(subidaWasi);
      // plantilla: se guarda al principio y se restaura al final
      expect(scriptDe(lista[0], 'test')).toContain('pm.collectionVariables.set("plantillaOriginalPatitas"');
      const ultimo = lista[lista.length - 1];
      expect(es(ultimo, 'PUT', '/clinicas/mia/marca')).toBe(true);
      expect(cuerpo(ultimo)).toContain('{{plantillaOriginalPatitas}}');
      // y el logoUrl de prueba se quita (restaura el original null)
      expect(lista.some((i) => es(i, 'PUT', '/clinicas/mia/marca') && cuerpo(i).includes('"logoUrl": null'))).toBe(true);
    });

    test('las descargas públicas del logo comprueban las cabeceras de seguridad y no exigen el envelope JSON', () => {
      const descargas = items().filter(
        (i) => i.request.method === 'GET' && /\/logo(\?v=\w+)?$/.test(i.request.url.raw) && i.name.endsWith('→ 200')
      );
      expect(descargas.length).toBeGreaterThanOrEqual(2);
      for (const item of descargas) {
        expect(item.request.auth).toEqual({ type: 'noauth' });
        expect(scriptDe(item, 'test')).toContain('pm.response.stream.length');
      }
      const conCabeceras = descargas.filter((i) => scriptDe(i, 'test').includes('nosniff'));
      expect(conCabeceras.length).toBeGreaterThanOrEqual(2); // PNG y JPEG
      for (const item of conCabeceras) {
        const tests = scriptDe(item, 'test');
        for (const cabecera of ['Content-Security-Policy', 'Cache-Control', 'Cross-Origin-Resource-Policy', 'Content-Disposition']) {
          expect(tests).toContain(cabecera);
        }
      }
      const exec = coleccion.event.find((e) => e.listen === 'test').script.exec.join('\n');
      expect(exec).toContain("indexOf('image/') === 0");
    });

    test('las variables de la carpeta son estado de la colección (00.1 las borra)', () => {
      const estado = coleccion.variable.map((v) => v.key);
      const propias = ['plantillaOriginalPatitas', 'logoArchivoUrlPatitas', 'logoArchivoUrlWasi'];
      expect(estado).toEqual(expect.arrayContaining(propias));
      const inicial = scriptDe(requests[0].item, 'prerequest');
      for (const v of propias) expect(inicial).toContain(`"${v}"`);
    });

    test('la descripción de la colección y de la carpeta explican el working directory del Runner', () => {
      expect(coleccion.info.description).toContain('Working directory');
      expect(coleccion.item.find((c) => c.name.startsWith('17 ')).description).toContain('Working directory');
    });
  });

  describe('fixtures del multipart (postman/lib/fixtures.js)', () => {
    test('cada fixture tiene los bytes que dice su nombre (tipo por magic bytes, como en la API)', () => {
      expect(detectarTipoImagen(FIXTURES['logo.png'])).toEqual({ mime: 'image/png', ext: 'png' });
      expect(detectarTipoImagen(FIXTURES['logo-2.jpg'])).toEqual({ mime: 'image/jpeg', ext: 'jpg' });
      expect(detectarTipoImagen(FIXTURES['logo.svg'])).toBeNull();
      expect(detectarTipoImagen(FIXTURES['no-es-imagen.png'])).toBeNull(); // texto con extensión de imagen
      expect(detectarTipoImagen(FIXTURES['logo-grande.png'])).toEqual({ mime: 'image/png', ext: 'png' });
    });

    test('el archivo grande pesa 1 MiB + 1 byte: justo por encima del límite de la API', () => {
      expect(MAX_BYTES_LOGO).toBe(MAX_BYTES_API);
      expect(FIXTURES['logo-grande.png'].length).toBe(MAX_BYTES_API + 1);
      for (const nombre of ['logo.png', 'logo-2.jpg', 'logo.svg', 'no-es-imagen.png']) {
        expect(FIXTURES[nombre].length).toBeLessThan(MAX_BYTES_API);
      }
    });

    test('rutaFixture es relativa al directorio backend', () => {
      expect(rutaFixture('logo.png')).toBe('postman/fixtures/logo.png');
      expect(path.join(RAIZ, rutaFixture('logo.png'))).toBe(path.join(DIRECTORIO_FIXTURES, 'logo.png'));
    });

    test('asegurarFixtures escribe lo que falta, repara lo desactualizado y no toca lo vigente', () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vetsaas-fixtures-'));
      try {
        expect(asegurarFixtures(tmp).sort()).toEqual(Object.keys(FIXTURES).sort());
        expect(asegurarFixtures(tmp)).toEqual([]); // idempotente
        fs.writeFileSync(path.join(tmp, 'logo.png'), 'corrupto');
        expect(asegurarFixtures(tmp)).toEqual(['logo.png']);
        fs.writeFileSync(path.join(tmp, 'logo-2.jpg'), Buffer.alloc(FIXTURES['logo-2.jpg'].length)); // mismo tamaño, otro contenido
        expect(asegurarFixtures(tmp)).toEqual(['logo-2.jpg']);
        expect(fs.readFileSync(path.join(tmp, 'logo.png')).equals(FIXTURES['logo.png'])).toBe(true);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    });

    test('los fixtures del repositorio (postman/fixtures) están al día', () => {
      asegurarFixtures();
      for (const [nombre, contenido] of Object.entries(FIXTURES)) {
        expect(fs.readFileSync(path.join(DIRECTORIO_FIXTURES, nombre)).equals(contenido)).toBe(true);
      }
    });
  });

  describe('entorno y servidor de prueba frente a prisma/seed.js', () => {
    const seed = leer(RUTA_SEED);
    const servidor = leer(RUTA_SERVIDOR_PRUEBA);
    const correos = (texto) => [...new Set(texto.match(/[\w.]+@vetsaas\.test/g) || [])].sort();

    test('los correos del servidor de prueba son exactamente los del seed', () => {
      const delSeed = correos(seed);
      expect(delSeed.length).toBeGreaterThan(0);
      expect(correos(servidor)).toEqual(delSeed);
    });

    test('los correos del entorno existen en el seed y la contraseña es la del seed', () => {
      const valores = construirEntorno().values;
      for (const v of valores.filter((x) => x.key.startsWith('email'))) {
        expect(seed).toContain(`'${v.value}'`);
      }
      const password = valores.find((v) => v.key === 'passwordSeed');
      expect(password.type).toBe('secret');
      expect(seed).toContain(`PASSWORD_DEV = '${password.value}'`);
    });

    test('los catálogos de servicios del servidor de prueba coinciden con los del seed', () => {
      const servicios = (texto) =>
        [...texto.matchAll(/nombre: '([^']+)', nombreIcono: '([^']+)', etiqueta: '([^']+)', duracionMin: (\d+), precio: (\d+)/g)].map((m) =>
          m.slice(1).join('|')
        );
      const delSeed = servicios(seed);
      expect(delSeed.length).toBeGreaterThan(0);
      expect(servicios(servidor)).toEqual(delSeed);
    });

    test('la plantilla y las especialidades de cada clínica del servidor de prueba coinciden con las del seed', () => {
      const plantillas = (texto) => [...texto.matchAll(/plantilla: '([A-Z]+)'/g)].map((m) => m[1]);
      const especialidades = (texto) =>
        [...texto.matchAll(/especialidades: \[([^\]]*)\]/g)].map((m) => m[1].replace(/\s+/g, ''));
      expect(plantillas(seed)).toEqual(['CLASICA', 'EDITORIAL']);
      expect(plantillas(servidor)).toEqual(plantillas(seed));
      expect(especialidades(seed)).toHaveLength(2);
      expect(especialidades(servidor)).toEqual(especialidades(seed));
    });
  });
  describe('carpeta 18 (Tienda: productos y pedidos): multipart, estados finales y limpieza', () => {
    const items = () => coleccion.item.find((c) => c.name.startsWith('18 ')).item;
    const raw = (item) => (item.request.body ? item.request.body.raw || '' : '');

    test('sube la imagen del producto como multipart en el campo `imagen` y prueba tipo, tamaño y campo equivocado', () => {
      const subidas = items().filter((i) => i.request.body && i.request.body.mode === 'formdata');
      expect(subidas.length).toBeGreaterThanOrEqual(6);
      for (const i of subidas) expect(i.request.url.raw).toMatch(/\/productos\/\{\{productoTiendaId\}\}\/imagen$/);
      const campos = subidas.map((i) => i.request.body.formdata[0].key);
      expect(campos.filter((c) => c === 'imagen').length).toBe(subidas.length - 1);
      expect(campos).toContain('logo'); // el campo equivocado
      const codigos = subidas.map((i) => i.name.split('→ ')[1]);
      expect(codigos).toEqual(expect.arrayContaining(['200', '400', '403', '404', '413', '415']));
    });

    test('todo pedido que crea acaba en un estado final (nunca queda PENDIENTE: el cliente tiene un máximo de 5)', () => {
      const crea = items().filter((i) => i.request.method === 'POST' && i.request.url.raw.endsWith('/pedidos') && i.name.endsWith('→ 201'));
      const guardados = crea.map((i) => (scriptDe(i, 'test').match(/set\("(pedido[A-D]Id)"/) || [])[1]);
      expect(guardados.sort()).toEqual(['pedidoAId', 'pedidoBId', 'pedidoCId', 'pedidoDId']);
      for (const variable of guardados) {
        const cambios = items().filter((i) => i.request.method === 'PATCH' && i.request.url.raw.includes('{{' + variable + '}}/estado') && i.name.endsWith('→ 200'));
        const ultimo = raw(cambios[cambios.length - 1]);
        expect([variable, /ENTREGADO|CANCELADO|RECHAZADO/.test(ultimo)]).toEqual([variable, true]);
      }
    });

    test('al terminar desactiva los productos de Patitas y borra el de Wasi (los pedidos impiden borrar los otros)', () => {
      const lista = items();
      const desactivan = lista.filter((i) => i.request.method === 'PATCH' && raw(i).includes('"activo": false'));
      expect(desactivan.map((i) => i.request.url.raw).sort()).toEqual(['{{baseUrl}}/productos/{{productoTienda2Id}}', '{{baseUrl}}/productos/{{productoTiendaId}}']);
      expect(lista.some((i) => i.request.method === 'DELETE' && i.request.url.raw.endsWith('/productos/{{productoWasiTiendaId}}') && i.name.endsWith('→ 204'))).toBe(true);
      expect(lista.some((i) => i.request.url.raw.endsWith('/productos/{{productoTiendaId}}') && i.request.method === 'DELETE' && i.name.endsWith('→ 409'))).toBe(true);
    });

    test('sus variables de estado se borran al inicio de cada pasada (00.1)', () => {
      const inicial = scriptDe(requests[0].item, 'prerequest');
      for (const v of ['productoTiendaId', 'productoTienda2Id', 'productoWasiTiendaId', 'pedidoAId', 'pedidoBId', 'pedidoCId', 'pedidoDId']) {
        expect(inicial).toContain('"' + v + '"');
      }
    });

    test('los nombres de producto llevan el runId de la pasada (ejecuciones sucesivas no chocan)', () => {
      const crea = items().filter((i) => i.request.method === 'POST' && i.request.url.raw.endsWith('/productos'));
      expect(crea.length).toBeGreaterThanOrEqual(3);
      for (const i of crea) expect(raw(i)).toContain('{{runId}}');
    });
  });
  describe('carpeta 19 (Adopción): fotos multipart, estados finales y limpieza', () => {
    const items = () => coleccion.item.find((c) => c.name.startsWith('19 ')).item;
    const raw = (item) => (item.request.body ? item.request.body.raw || '' : '');

    test('sube las fotos como multipart en el campo `foto` y prueba tipo, tamaño, campo equivocado, tope y roles', () => {
      const subidas = items().filter((i) => i.request.body && i.request.body.mode === 'formdata');
      expect(subidas.length).toBeGreaterThanOrEqual(10);
      for (const i of subidas) expect(i.request.url.raw).toMatch(/\/adopciones\/\{\{mascotaAdopcion[AB]Id\}\}\/fotos$/);
      const campos = subidas.map((i) => i.request.body.formdata[0].key);
      expect(campos).toContain('imagen'); // el campo equivocado
      expect(campos.filter((c) => c === 'foto').length).toBe(subidas.length - 1);
      const codigos = subidas.map((i) => i.name.split('→ ')[1]);
      expect(codigos).toEqual(expect.arrayContaining(['200', '400', '403', '404', '409', '413', '415']));
    });

    test('cada solicitud que crea acaba en un estado final (el cliente tiene un máximo de 5 pendientes)', () => {
      const crea = items().filter((i) => i.request.method === 'POST' && i.request.url.raw.endsWith('/solicitudes') && i.name.endsWith('→ 201'));
      const guardadas = crea.map((i) => (scriptDe(i, 'test').match(/set\("(solicitudAdopcion[A-D]Id)"/) || [])[1]);
      expect(guardadas.sort()).toEqual(['solicitudAdopcionAId', 'solicitudAdopcionBId', 'solicitudAdopcionCId', 'solicitudAdopcionDId']);
      for (const variable of guardadas) {
        const cambios = items().filter((i) => i.request.method === 'PATCH' && i.request.url.raw.includes('{{' + variable + '}}/estado') && i.name.endsWith('→ 200'));
        expect([variable, /APROBADA|RECHAZADA|CANCELADA/.test(raw(cambios[cambios.length - 1]))]).toEqual([variable, true]);
      }
    });

    test('las mascotas acaban ADOPTADAS (A y C, no se listan) o eliminadas (B); A no se puede borrar porque tiene solicitudes', () => {
      const lista = items();
      expect(lista.some((i) => i.request.method === 'DELETE' && i.request.url.raw.endsWith('/adopciones/{{mascotaAdopcionBId}}') && i.name.endsWith('→ 204'))).toBe(true);
      expect(lista.some((i) => i.request.method === 'DELETE' && i.request.url.raw.endsWith('/adopciones/{{mascotaAdopcionAId}}') && i.name.endsWith('→ 409'))).toBe(true);
      const aprobaciones = lista.filter((i) => i.request.method === 'PATCH' && raw(i).includes('APROBADA') && i.name.endsWith('→ 200'));
      expect(aprobaciones.map((i) => i.request.url.raw).sort()).toEqual(['{{baseUrl}}/solicitudes-adopcion/{{solicitudAdopcionAId}}/estado', '{{baseUrl}}/solicitudes-adopcion/{{solicitudAdopcionDId}}/estado']);
    });

    test('prueba que solo una aprobación gana (409 MASCOTA_NO_DISPONIBLE) y que la otra solicitud queda en conflicto sin rechazarse sola', () => {
      expect(items().some((i) => i.name.includes('Aprobar la solicitud B') && i.name.endsWith('→ 409'))).toBe(true);
      const conflicto = items().find((i) => i.name.includes('«en conflicto»') && i.name.endsWith('→ 200'));
      expect(scriptDe(conflicto, 'test')).toContain('enConflicto');
    });

    test('sus variables de estado se borran al inicio de cada pasada (00.1) y los nombres llevan el runId', () => {
      const inicial = scriptDe(requests[0].item, 'prerequest');
      for (const v of ['mascotaAdopcionAId', 'mascotaAdopcionBId', 'mascotaAdopcionCId', 'fotoAdopcion1Id', 'fotoAdopcion2Id', 'solicitudAdopcionAId', 'solicitudAdopcionBId', 'solicitudAdopcionCId', 'solicitudAdopcionDId']) {
        expect(inicial).toContain('"' + v + '"');
      }
      const crea = items().filter((i) => i.request.method === 'POST' && i.request.url.raw.endsWith('/adopciones'));
      expect(crea.length).toBeGreaterThanOrEqual(3);
      for (const i of crea) expect(raw(i)).toContain('{{runId}}');
    });
  });
});
