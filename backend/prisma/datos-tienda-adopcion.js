'use strict';

/**
 * Datos de DEMOSTRACIÓN de la tienda y de la adopción (solo desarrollo). Los comparten el seed (prisma/seed.js) y el
 * servidor de prueba sin base de datos (postman/servidor-prueba.js), para que no se desincronicen.
 *
 * Datos puros: sin acceso a la base de datos ni al almacenamiento. Las imágenes las genera prisma/imagenes-demo.js.
 * Cada clínica (por slug) tiene un catálogo distinto, con un producto agotado y uno inactivo, y mascotas en los tres
 * estados de adopción (DISPONIBLE, EN_PROCESO y ADOPTADA; esta última no aparece en el listado público).
 */

// Productos: { nombre, descripcion, precio (S/), stock, categoria, activo }
const PRODUCTOS_POR_CLINICA = {
  'patitas-felices': [
    {
      nombre: 'Alimento Premium Perro Adulto 15 kg',
      descripcion: 'Croquetas con pollo y arroz para perros adultos de razas medianas y grandes.',
      precio: 189.9,
      stock: 12,
      categoria: 'ALIMENTO',
      activo: true,
    },
    {
      nombre: 'Alimento Gato Esterilizado 3 kg',
      descripcion: 'Bajo en grasa, con control de peso y cuidado urinario.',
      precio: 74.5,
      stock: 20,
      categoria: 'ALIMENTO',
      activo: true,
    },
    {
      nombre: 'Collar antipulgas',
      descripcion: 'Protección contra pulgas y garrapatas hasta por 6 meses. Consulta la dosis con el veterinario.',
      precio: 38,
      stock: 15,
      categoria: 'MEDICAMENTO_VENTA_LIBRE',
      activo: true,
    },
    {
      nombre: 'Shampoo hipoalergénico 250 ml',
      descripcion: 'Para pieles sensibles; sin parabenos ni fragancias fuertes.',
      precio: 29.9,
      stock: 25,
      categoria: 'HIGIENE',
      activo: true,
    },
    {
      nombre: 'Correa retráctil 5 m',
      descripcion: 'Correa con freno y mango ergonómico para perros de hasta 25 kg.',
      precio: 45,
      stock: 0, // agotado
      categoria: 'ACCESORIO',
      activo: true,
    },
    {
      nombre: 'Juguete mordedor de goma',
      descripcion: 'Goma resistente y segura. (Producto desactivado: no aparece en la tienda pública.)',
      precio: 15,
      stock: 40,
      categoria: 'ACCESORIO',
      activo: false, // inactivo
    },
  ],
  'wasi-mascotas': [
    {
      nombre: 'Alimento Perro Cachorro 8 kg',
      descripcion: 'Fórmula con DHA para el crecimiento sano de cachorros de todas las razas.',
      precio: 129,
      stock: 10,
      categoria: 'ALIMENTO',
      activo: true,
    },
    {
      nombre: 'Snack dental para perros',
      descripcion: 'Premios que ayudan a reducir el sarro. Bolsa de 12 unidades.',
      precio: 18.5,
      stock: 50,
      categoria: 'ALIMENTO',
      activo: true,
    },
    {
      nombre: 'Arenero para gatos con tapa',
      descripcion: 'Arenero cerrado con filtro de carbón y puerta batiente.',
      precio: 55,
      stock: 8,
      categoria: 'ACCESORIO',
      activo: true,
    },
    {
      nombre: 'Cepillo dental canino',
      descripcion: 'Cepillo de doble cabezal de cerdas suaves; ideal con la pasta enzimática.',
      precio: 12,
      stock: 30,
      categoria: 'HIGIENE',
      activo: true,
    },
    {
      nombre: 'Antipulgas en pipeta',
      descripcion: 'Aplicación mensual sobre la piel. Consulta el peso de tu mascota antes de comprar.',
      precio: 42,
      stock: 3, // quedan pocas unidades
      categoria: 'MEDICAMENTO_VENTA_LIBRE',
      activo: true,
    },
    {
      nombre: 'Cama ortopédica mediana',
      descripcion: 'Espuma viscoelástica para perros mayores o con problemas articulares.',
      precio: 160,
      stock: 0, // agotado
      categoria: 'ACCESORIO',
      activo: true,
    },
    {
      nombre: 'Transportadora rígida',
      descripcion: 'Con puerta metálica y ventilación lateral. (Producto desactivado.)',
      precio: 98,
      stock: 5,
      categoria: 'ACCESORIO',
      activo: false, // inactivo
    },
  ],
};

// Mascotas en adopción: edadMeses 0-360; `fotos` = cuántas imágenes generar (la primera es la portada).
const MASCOTAS_ADOPCION_POR_CLINICA = {
  'patitas-felices': [
    {
      nombre: 'Luna',
      especie: 'PERRO',
      raza: 'Mestiza',
      sexo: 'HEMBRA',
      edadMeses: 18,
      tamano: 'MEDIANO',
      descripcion:
        'Luna fue rescatada de la calle y hoy es una perra cariñosa y atenta. Se lleva bien con otros perros y con niños; busca una familia con patio o paseos diarios.',
      estadoSalud: 'Sana, con vacunas al día y desparasitada.',
      vacunado: true,
      esterilizado: true,
      caracter: 'Cariñosa, juguetona y tranquila en casa.',
      estado: 'DISPONIBLE',
      fotos: 3,
    },
    {
      nombre: 'Michi',
      especie: 'GATO',
      raza: 'Doméstico de pelo corto',
      sexo: 'MACHO',
      edadMeses: 4,
      tamano: 'PEQUENO',
      descripcion: 'Gatito curioso encontrado en un jardín. Come solo, usa el arenero y ya está acostumbrado a las personas.',
      estadoSalud: 'Sano; primera vacuna aplicada, falta el refuerzo.',
      vacunado: false,
      esterilizado: false,
      caracter: 'Curioso, muy activo y sociable.',
      estado: 'DISPONIBLE',
      fotos: 2,
    },
    {
      nombre: 'Rocky',
      especie: 'PERRO',
      raza: 'Labrador mestizo',
      sexo: 'MACHO',
      edadMeses: 36,
      tamano: 'GRANDE',
      descripcion: 'Rocky es un perro fuerte y obediente que necesita espacio y ejercicio. Hay una visita de adopción en curso.',
      estadoSalud: 'Sano; con control de peso.',
      vacunado: true,
      esterilizado: true,
      caracter: 'Leal, enérgico y obediente.',
      estado: 'EN_PROCESO',
      fotos: 1,
    },
    {
      nombre: 'Copito',
      especie: 'CONEJO',
      raza: 'Cabeza de león',
      sexo: 'HEMBRA',
      edadMeses: 10,
      tamano: 'PEQUENO',
      descripcion: 'Coneja tranquila que ya encontró hogar. Se conserva en el panel como historial.',
      estadoSalud: 'Sana.',
      vacunado: true,
      esterilizado: false,
      caracter: 'Tímida y dulce.',
      estado: 'ADOPTADA',
      fotos: 1,
    },
  ],
  'wasi-mascotas': [
    {
      nombre: 'Canela',
      especie: 'PERRO',
      raza: 'Mestiza',
      sexo: 'HEMBRA',
      edadMeses: 24,
      tamano: 'MEDIANO',
      descripcion:
        'Canela llegó a la clínica tras un accidente leve y ya se recuperó por completo. Es sociable y aprende rápido; ideal para familias activas del Cusco.',
      estadoSalud: 'Recuperada de una fractura leve; sin secuelas.',
      vacunado: true,
      esterilizado: true,
      caracter: 'Sociable, inteligente y paciente con los niños.',
      estado: 'DISPONIBLE',
      fotos: 4,
    },
    {
      nombre: 'Simba',
      especie: 'GATO',
      raza: 'Doméstico de pelo largo',
      sexo: 'MACHO',
      edadMeses: 8,
      tamano: 'PEQUENO',
      descripcion: 'Gato de pelaje anaranjado, tranquilo y muy mimoso. Se adapta bien a departamentos.',
      estadoSalud: 'Sano, con desparasitación reciente.',
      vacunado: true,
      esterilizado: false,
      caracter: 'Mimoso, tranquilo y dormilón.',
      estado: 'DISPONIBLE',
      fotos: 2,
    },
    {
      nombre: 'Tambo',
      especie: 'PERRO',
      raza: 'Pastor mestizo',
      sexo: 'MACHO',
      edadMeses: 60,
      tamano: 'GRANDE',
      descripcion: 'Perro adulto, protector y tranquilo, acostumbrado a vivir en patio. Una familia ya está en proceso de adopción.',
      estadoSalud: 'Sano; revisión dental pendiente.',
      vacunado: true,
      esterilizado: true,
      caracter: 'Protector, calmado y leal.',
      estado: 'EN_PROCESO',
      fotos: 1,
    },
    {
      nombre: 'Pluma',
      especie: 'AVE',
      raza: 'Periquito australiano',
      sexo: 'MACHO',
      edadMeses: 12,
      tamano: 'PEQUENO',
      descripcion: 'Periquito ya adoptado; se conserva en el panel como historial.',
      estadoSalud: 'Sano.',
      vacunado: false,
      esterilizado: false,
      caracter: 'Cantarín.',
      estado: 'ADOPTADA',
      fotos: 1,
    },
  ],
};

// Pedido demo (PENDIENTE, no descuenta stock) del cliente demo en la primera clínica, y solicitud de adopción demo
// (PENDIENTE) de ese cliente sobre una mascota DISPONIBLE de la segunda.
const PEDIDO_DEMO = {
  clinicaSlug: 'patitas-felices',
  metodoPago: 'YAPE_PLIN',
  notaCliente: 'Paso a recogerlo el sábado por la mañana.',
  items: [
    { producto: 'Alimento Gato Esterilizado 3 kg', cantidad: 2 },
    { producto: 'Shampoo hipoalergénico 250 ml', cantidad: 1 },
  ],
};

const SOLICITUD_ADOPCION_DEMO = {
  clinicaSlug: 'wasi-mascotas',
  mascota: 'Canela',
  mensaje: 'Vivo en una casa con patio, tengo tiempo para sacarla a pasear y ya tuve perros antes. Me encantaría conocerla.',
  telefonoContacto: '+51 999 111 222',
};

// Clínica favorita demo del cliente demo.
const FAVORITO_DEMO = { clinicaSlug: 'patitas-felices' };

module.exports = {
  PRODUCTOS_POR_CLINICA,
  MASCOTAS_ADOPCION_POR_CLINICA,
  PEDIDO_DEMO,
  SOLICITUD_ADOPCION_DEMO,
  FAVORITO_DEMO,
};
