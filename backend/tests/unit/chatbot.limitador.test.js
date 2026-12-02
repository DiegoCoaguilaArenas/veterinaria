// Limitador de mensajes del chatbot (ventana fija en memoria, reloj inyectable).

const { crearLimitador } = require('../../src/modules/chatbot/limitador');

/** Reloj manual: el test lo mueve con avanzar(). */
function crearReloj(inicio = 1_000_000) {
  let t = inicio;
  const ahora = () => t;
  ahora.avanzar = (ms) => {
    t += ms;
  };
  return ahora;
}

const VENTANA = 60_000;

describe('crearLimitador: cupo', () => {
  it('permite hasta `max` intentos por clave y rechaza el siguiente', () => {
    const limitador = crearLimitador({ max: 3, ventanaMs: VENTANA, ahora: crearReloj() });

    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1').ok).toBe(false);
  });

  it('los intentos con cupo devuelven { ok: true, reintentarEnMs: 0 }', () => {
    const limitador = crearLimitador({ max: 2, ventanaMs: VENTANA, ahora: crearReloj() });

    expect(limitador.consumir('u1')).toEqual({ ok: true, reintentarEnMs: 0 });
    expect(limitador.consumir('u1')).toEqual({ ok: true, reintentarEnMs: 0 });
  });

  it('con max 1 el segundo intento ya se rechaza', () => {
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora: crearReloj() });

    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1').ok).toBe(false);
  });

  it('rechazar no incrementa el contador: tras la ventana vuelve a haber exactamente `max` intentos', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 2, ventanaMs: VENTANA, ahora });
    limitador.consumir('u1');
    limitador.consumir('u1');
    for (let i = 0; i < 50; i += 1) expect(limitador.consumir('u1').ok).toBe(false);

    ahora.avanzar(VENTANA);

    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1').ok).toBe(false);
  });

  it('las claves son independientes', () => {
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora: crearReloj() });

    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1').ok).toBe(false);
    expect(limitador.consumir('u2').ok).toBe(true);
    expect(limitador.consumir('u2').ok).toBe(false);
    expect(limitador.consumir('u3').ok).toBe(true);
  });

  it('dos limitadores no comparten estado', () => {
    const a = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora: crearReloj() });
    const b = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora: crearReloj() });

    a.consumir('u1');

    expect(a.consumir('u1').ok).toBe(false);
    expect(b.consumir('u1').ok).toBe(true);
  });

  it('usa Date.now por defecto cuando no se inyecta `ahora`', () => {
    const espia = jest.spyOn(Date, 'now').mockReturnValue(5_000);
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA });

    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u1')).toEqual({ ok: false, reintentarEnMs: VENTANA });

    espia.mockReturnValue(5_000 + VENTANA);
    expect(limitador.consumir('u1').ok).toBe(true);
  });
});

describe('crearLimitador: ventana fija', () => {
  it('la ventana empieza con el primer intento y NO se desliza con los siguientes', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 2, ventanaMs: VENTANA, ahora });

    limitador.consumir('u1'); // abre la ventana en t0
    ahora.avanzar(VENTANA - 1);
    limitador.consumir('u1'); // 2.º intento al final de la ventana
    expect(limitador.consumir('u1').ok).toBe(false);

    ahora.avanzar(1); // t0 + VENTANA: la ventana venció
    expect(limitador.consumir('u1').ok).toBe(true);
  });

  it('un instante antes de vencer sigue rechazando; justo al vencer se reabre', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    limitador.consumir('u1');

    ahora.avanzar(VENTANA - 1);
    expect(limitador.consumir('u1').ok).toBe(false);

    ahora.avanzar(1);
    expect(limitador.consumir('u1')).toEqual({ ok: true, reintentarEnMs: 0 });
  });

  it('la ventana nueva empieza en el intento que la abre (conteo 1) y vence VENTANA después', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 2, ventanaMs: VENTANA, ahora });
    limitador.consumir('u1');
    ahora.avanzar(VENTANA * 3);

    expect(limitador.consumir('u1').ok).toBe(true); // abre ventana nueva, conteo 1
    expect(limitador.consumir('u1').ok).toBe(true); // conteo 2
    expect(limitador.consumir('u1')).toEqual({ ok: false, reintentarEnMs: VENTANA });
  });

  it('cada clave tiene su propia ventana, abierta en su primer intento', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    limitador.consumir('u1');
    ahora.avanzar(30_000);
    limitador.consumir('u2');

    ahora.avanzar(30_000); // u1 venció; u2 aún no
    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u2').ok).toBe(false);
  });
});

describe('crearLimitador: reintentarEnMs', () => {
  it('al excederse son los ms que faltan hasta que venza la ventana', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    limitador.consumir('u1');

    expect(limitador.consumir('u1')).toEqual({ ok: false, reintentarEnMs: 60_000 });
    ahora.avanzar(45_000);
    expect(limitador.consumir('u1')).toEqual({ ok: false, reintentarEnMs: 15_000 });
    ahora.avanzar(14_999);
    expect(limitador.consumir('u1')).toEqual({ ok: false, reintentarEnMs: 1 });
  });

  it('es siempre >= 0 y no crece mientras dura la ventana', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: 1000, ahora });
    limitador.consumir('u1');

    let anterior = Infinity;
    for (let i = 0; i < 10; i += 1) {
      const { ok, reintentarEnMs } = limitador.consumir('u1');
      expect(ok).toBe(false);
      expect(reintentarEnMs).toBeGreaterThanOrEqual(0);
      expect(reintentarEnMs).toBeLessThanOrEqual(anterior);
      anterior = reintentarEnMs;
      ahora.avanzar(99);
    }
  });

  it('si el reloj retrocede, la espera restante nunca es negativa', () => {
    const ahora = crearReloj(10_000);
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    limitador.consumir('u1');
    ahora.avanzar(-5_000);

    const { ok, reintentarEnMs } = limitador.consumir('u1');

    expect(ok).toBe(false);
    expect(reintentarEnMs).toBeGreaterThanOrEqual(0);
  });
});

describe('crearLimitador: reiniciar', () => {
  it('borra los contadores de todas las claves', () => {
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora: crearReloj() });
    limitador.consumir('u1');
    limitador.consumir('u2');
    expect(limitador.consumir('u1').ok).toBe(false);
    expect(limitador.consumir('u2').ok).toBe(false);

    limitador.reiniciar();

    expect(limitador.consumir('u1').ok).toBe(true);
    expect(limitador.consumir('u2').ok).toBe(true);
  });

  it('reiniciar un limitador vacío no falla, se puede repetir y devuelve undefined', () => {
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora: crearReloj() });

    expect(limitador.reiniciar()).toBeUndefined();
    expect(() => limitador.reiniciar()).not.toThrow();
    expect(limitador.consumir('u1').ok).toBe(true);
  });
});

describe('crearLimitador: purga perezosa de entradas vencidas', () => {
  const UMBRAL = 1000;
  const claves = (n, prefijo = 'k') => Array.from({ length: n }, (_, i) => `${prefijo}-${i}`);

  it('con más de 1000 claves, la siguiente llamada borra las vencidas y conserva las vigentes', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    claves(UMBRAL).forEach((c) => limitador.consumir(c)); // 1000 entradas, vencen en t0 + VENTANA
    ahora.avanzar(VENTANA / 2);
    limitador.consumir('vigente'); // 1001 entradas; esta vence más tarde
    ahora.avanzar(VENTANA / 2); // las 1000 anteriores vencieron

    const borrar = jest.spyOn(Map.prototype, 'delete');
    limitador.consumir('nueva'); // size 1001 > 1000 -> purga

    expect(borrar).toHaveBeenCalledTimes(UMBRAL);
    expect(limitador.consumir('vigente').ok).toBe(false); // se conservó (sigue sin cupo)
    expect(limitador.consumir('nueva').ok).toBe(false);
  });

  it('con exactamente 1000 claves NO se purga (el umbral es size > 1000)', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    claves(UMBRAL).forEach((c) => limitador.consumir(c));
    ahora.avanzar(VENTANA);

    const borrar = jest.spyOn(Map.prototype, 'delete');
    limitador.consumir('k-0');

    expect(borrar).not.toHaveBeenCalled();
  });

  it('la purga no toca entradas aún vigentes aunque se dispare', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    claves(UMBRAL + 1).forEach((c) => limitador.consumir(c));
    ahora.avanzar(VENTANA - 1); // todas vigentes

    const borrar = jest.spyOn(Map.prototype, 'delete');
    limitador.consumir('otra');

    expect(borrar).not.toHaveBeenCalled();
    expect(limitador.consumir('k-0').ok).toBe(false); // sigue vigente y sin cupo
  });

  it('una entrada vencida que no se purgó se reabre al consumirla (la purga es solo memoria)', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    limitador.consumir('solitaria');
    ahora.avanzar(VENTANA + 1);

    expect(limitador.consumir('solitaria').ok).toBe(true);
    expect(limitador.consumir('solitaria').ok).toBe(false);
  });
});

describe('crearLimitador: devolver (deshace un intento contado)', () => {
  it('devuelve el cupo de un intento: tras consumir y devolver, la clave vuelve a tener todo el cupo', () => {
    const limitador = crearLimitador({ max: 2, ventanaMs: VENTANA, ahora: crearReloj() });
    limitador.consumir('k');
    limitador.consumir('k');
    expect(limitador.consumir('k').ok).toBe(false);

    limitador.devolver('k');
    expect(limitador.consumir('k').ok).toBe(true);
    expect(limitador.consumir('k').ok).toBe(false);
  });

  it('al llegar a cero elimina la clave (una ventana nueva empieza con el siguiente intento)', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora });
    limitador.consumir('k');
    ahora.avanzar(10_000);
    limitador.devolver('k');

    // Sin ventana previa: este intento abre una ventana nueva que vence VENTANA después de AHORA (no del primer intento).
    expect(limitador.consumir('k').ok).toBe(true);
    ahora.avanzar(VENTANA - 1);
    expect(limitador.consumir('k')).toEqual({ ok: false, reintentarEnMs: 1 });
  });

  it('devolver una clave desconocida no hace nada ni rompe', () => {
    const limitador = crearLimitador({ max: 1, ventanaMs: VENTANA, ahora: crearReloj() });
    expect(() => limitador.devolver('nadie')).not.toThrow();
    expect(limitador.consumir('nadie').ok).toBe(true);
  });

  it('un intento de una ventana ya vencida NO descuenta el de la ventana actual', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 2, ventanaMs: VENTANA, ahora });

    const instanteViejo = ahora();
    limitador.consumir('k'); // ventana 1
    ahora.avanzar(VENTANA + 1);
    limitador.consumir('k'); // ventana 2 (conteo 1)

    limitador.devolver('k', instanteViejo); // pertenecía a la ventana 1: se ignora
    expect(limitador.consumir('k').ok).toBe(true); // conteo 2
    expect(limitador.consumir('k').ok).toBe(false);
  });

  it('un intento de la ventana vigente (instante >= inicio de la ventana) sí se descuenta', () => {
    const ahora = crearReloj();
    const limitador = crearLimitador({ max: 2, ventanaMs: VENTANA, ahora });
    const instante = ahora();
    limitador.consumir('k');
    limitador.consumir('k');
    limitador.devolver('k', instante);
    expect(limitador.consumir('k').ok).toBe(true);
  });
});
