'use strict';

/**
 * Recomendaciones de ejemplo por clínica y especie (seed de DESARROLLO). Son consejos generales de cuidado, no
 * indicaciones médicas. `autor` es el índice del veterinario de la clínica (0 o 1) que la «escribió»; una por clínica
 * queda inactiva para probar el panel. El seed es idempotente por (clínica, especie, categoría, título).
 */

const RECOMENDACIONES_POR_CLINICA = {
  'patitas-felices': [
    { autor: 0, especie: 'PERRO', categoria: 'CUIDADO', titulo: 'Paseos diarios', contenido: 'Un perro adulto necesita al menos dos paseos al día para gastar energía y mantener un peso saludable. Los cachorros prefieren paseos más cortos y frecuentes.' },
    { autor: 0, especie: 'PERRO', categoria: 'ALIMENTACION', titulo: 'Horarios de comida', contenido: 'Reparte la ración diaria en dos tomas a la misma hora y deja agua fresca siempre disponible. Evita darle sobras de la mesa.' },
    { autor: 1, especie: 'PERRO', categoria: 'LIMPIEZA', titulo: 'Baño y cepillado', contenido: 'Báñalo cada 3 a 6 semanas con champú para perros y cepíllalo con regularidad para evitar nudos. Seca bien las orejas después del baño.' },
    { autor: 1, especie: 'PERRO', categoria: 'COMPORTAMIENTO', titulo: 'Ansiedad por separación', contenido: 'Deja juguetes de masticación y sal sin despedidas largas. Acostúmbralo poco a poco a quedarse solo por periodos cortos.' },
    { autor: 0, especie: 'GATO', categoria: 'LIMPIEZA', titulo: 'Limpieza del arenero', contenido: 'Retira los residuos del arenero a diario y cámbialo por completo una vez por semana. Un arenero sucio es una causa común de que el gato haga sus necesidades fuera.' },
    { autor: 1, especie: 'GATO', categoria: 'COMPORTAMIENTO', titulo: 'Rascadores en casa', contenido: 'Ofrece un rascador alto y estable cerca de donde duerme. Arañar es una conducta natural: es mejor darle un lugar que prohibírselo.' },
    { autor: 0, especie: 'CONEJO', categoria: 'ALIMENTACION', titulo: 'Heno todos los días', contenido: 'El heno debe ser la base de su dieta y estar siempre disponible. Las verduras de hoja verde se ofrecen a diario y la fruta, solo como premio ocasional.' },
    { autor: 1, especie: 'AVE', categoria: 'CUIDADO', titulo: 'Jaula amplia y sin corrientes', contenido: 'Coloca la jaula lejos de corrientes de aire y de la cocina. Debe ser lo bastante grande para que abra las alas sin tocar los barrotes.', activa: false },
  ],
  'wasi-mascotas': [
    { autor: 0, especie: 'PERRO', categoria: 'CUIDADO', titulo: 'Protección en altura', contenido: 'En zonas altas y frías como Cusco, abriga a los perros de pelo corto y evita ejercicio intenso los primeros días si llegan de la costa.' },
    { autor: 1, especie: 'PERRO', categoria: 'ALIMENTACION', titulo: 'Cambio gradual de alimento', contenido: 'Si cambias la marca de alimento, mezcla el nuevo con el anterior durante 7 días, aumentando poco a poco la proporción para evitar molestias digestivas.' },
    { autor: 0, especie: 'GATO', categoria: 'ALIMENTACION', titulo: 'Agua y comida húmeda', contenido: 'Muchos gatos beben poco. Ofrece agua fresca en varios puntos de la casa y combina el alimento seco con comida húmeda.' },
    { autor: 1, especie: 'GATO', categoria: 'CUIDADO', titulo: 'Entorno seguro en ventanas', contenido: 'Coloca mallas de protección en ventanas y balcones. Los gatos caen con más frecuencia de lo que se cree al intentar atrapar insectos.' },
    { autor: 0, especie: 'CONEJO', categoria: 'LIMPIEZA', titulo: 'Higiene de la conejera', contenido: 'Limpia la zona de descanso y el rincón donde hace sus necesidades a diario, y cambia la cama completa una vez por semana.' },
    { autor: 1, especie: 'AVE', categoria: 'COMPORTAMIENTO', titulo: 'Tiempo fuera de la jaula', contenido: 'Las aves son sociables: dedícale un rato diario a interactuar con ellas, bajo supervisión y con las ventanas cerradas.', activa: false },
  ],
};

module.exports = { RECOMENDACIONES_POR_CLINICA };
