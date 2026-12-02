'use strict';

// Sección 3 — Modelo de datos (existente y propuesto).

const { h1, h2, parrafo, lista, tabla, nota, figura2, refFig, refTabla } = require('../util2');
const { rutaPng } = require('../figuras2');
const d = require('../datos-hito1');

module.exports = [
  h1('Modelo de datos'),

  h2('Modelo existente'),
  parrafo(
    `El modelo actual (\`backend/prisma/schema.prisma\`) tiene **${d.bd.modelos} entidades** —Clinica, Servicio, Usuario, Mascota, Cita e HistoriaClinica— y **${d.bd.enums} enumeraciones** ` +
      '(`Rol`, `EstadoClinica`, `Modalidad` y `EstadoCita`), con una migración (`' + d.bd.nombreMigracion + '`). ' +
      `Las claves son UUID, las fechas \`Timestamptz(3)\` en UTC y todas las claves foráneas usan \`Restrict\`. La ${refFig('er-antes')} muestra el estado actual.`,
    { keepNext: true }
  ),
  ...figura2({
    clave: 'er-antes',
    archivo: rutaPng('er-antes'),
    titulo: 'Modelo entidad-relación existente (6 entidades, 4 enumeraciones). Estado: Existente.',
    alt: 'Diagrama entidad-relación actual con Clinica, Servicio, Usuario, Mascota, Cita e HistoriaClinica',
    origen: 'backend/prisma/schema.prisma.',
  }),

  h2('Modelo propuesto'),
  parrafo(
    `La propuesta añade **2 entidades** —\`ClinicaEspecialidad\` y \`Archivo\`—, de modo que el modelo pasa a **8 entidades**; añade **2 enumeraciones** (\`OrigenCita\` y \`PlantillaFicha\`), hasta **6**, ` +
      'y el valor `RECHAZADA` en `EstadoCita`. Todo se aplica con **una sola migración** (`solicitudes_busqueda_logo`), la segunda del proyecto. ' +
      `La ${refTabla('cambios')} detalla los cambios y la ${refFig('er-despues')} los resalta en verde.`,
    { keepNext: true }
  ),
  ...tabla({
    clave: 'cambios',
    titulo: 'Cambios al modelo de datos (todos en estado Propuesto).',
    fuente: 8,
    columnas: [
      { t: 'Entidad', w: 16 },
      { t: 'Atributo o relación', w: 28 },
      { t: 'Tipo', w: 22 },
      { t: 'Motivo', w: 34 },
    ],
    negritaPrimera: true,
    filas: [
      ['Clinica', '`logoClave?`, `plantilla`, relación `especialidades`', 'VarChar(120); `PlantillaFicha` (por defecto CLASICA); 1:N', 'Clave del logotipo (prioridad sobre `logoUrl`), plantilla de la ficha y especialidades declaradas.'],
      ['ClinicaEspecialidad (nueva)', '`id`, `clinicaId` (FK Restrict), `etiqueta`, `createdAt`', 'VarChar(40); único `(clinicaId, etiqueta)`; índice `(etiqueta)`', 'Tabla puente clínica–etiqueta para la búsqueda por necesidad (`clinica_especialidades`).'],
      ['Servicio', '`etiqueta?`', 'VarChar(40), lista blanca', 'Especialidad del servicio, para las coincidencias del buscador.'],
      ['Cita', '`origen`', '`OrigenCita` (CLIENTE o CLINICA), por defecto CLIENTE', 'Distinguir solicitudes del cliente de citas programadas por la clínica.'],
      ['Cita', '`leidaEn?`, `respondidaEn?`, `motivoRechazo?`', 'Timestamptz(3); VarChar(500)', 'Saber si el veterinario abrió y respondió la solicitud, y por qué la rechazó.'],
      ['Cita', 'índice `(veterinarioId, estado)`', 'Índice', 'Consultas de la bandeja y revalidación al aceptar.'],
      ['EstadoCita', 'valor `RECHAZADA`', 'Valor de enumeración nuevo', 'Estado final de una solicitud rechazada.'],
      ['OrigenCita y PlantillaFicha', '`CLIENTE`, `CLINICA`; `CLASICA`, `EDITORIAL`, `MOSAICO`', 'Dos enumeraciones nuevas', 'Tipifican `origen` y `plantilla`.'],
      ['Archivo (nueva)', '`id`, `clave` (única), `mime`, `tamano`, `contenido`, `createdAt`', '`contenido` Bytes (`bytea`); tabla `archivos`', 'Almacén de logotipos del driver `bd` (sobrevive a reinicios y despliegues).'],
    ],
    origen: 'docs/PLAN_MEJORAS.md, §A y decisiones finales.',
  }),

  ...figura2({
    clave: 'er-despues',
    archivo: rutaPng('er-despues'),
    titulo: 'Modelo entidad-relación propuesto (8 entidades, 6 enumeraciones); en verde, lo nuevo. Estado: Propuesto.',
    alt: 'Diagrama entidad-relación propuesto con las entidades nuevas Archivo y ClinicaEspecialidad y los atributos nuevos resaltados',
    origen: 'docs/PLAN_MEJORAS.md, §A y decisiones finales.',
  }),
  nota(
    'El plan de mejoras (§H) contaba 7 entidades; la decisión final de guardar también los logos en la base de datos añade `Archivo` y las deja en 8. ' +
      '`Archivo` no tiene clave foránea: `Clinica.logoClave` lo referencia por su `clave` única.'
  ),

  h2('Decisiones de diseño'),
  ...lista([
    '**Etiqueta como `VarChar` con lista blanca, no como enumeración:** vive en `constants/etiquetas.js` (como `nombreIcono`); añadir una etiqueta no exige migración.',
    '**Tabla puente en lugar de una lista en `Clinica`:** el simulador de Prisma de las pruebas (`fakePrisma`) no soporta listas escalares, relaciones a-muchos ni `contains` o `some`; con la tabla puente bastan `in`, `equals`, `findMany` y `count`, y el texto se compara en JavaScript.',
    '**Almacenamiento intercambiable:** el servicio solo guarda la clave; `local` escribe en disco, `bd` usa `Archivo` y `memoria` sirve a las pruebas. Docker y Render usarán `bd` (el disco de Render es efímero).',
    '**Una sola migración**, sin migrar datos: las citas PENDIENTE existentes pasan a ser solicitudes no leídas y los valores por defecto (`origen`, `plantilla`) no alteran lo actual. Se conserva lo ya decidido (UUID, `Timestamptz(3)`, `Restrict`, `clinicaId` del token).',
  ]),
];
