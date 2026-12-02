import {
  Activity,
  Ambulance,
  Bandage,
  Bath,
  Bird,
  Bone,
  Cat,
  Dog,
  Fish,
  FlaskConical,
  HeartPulse,
  Microscope,
  PawPrint,
  Pill,
  Rabbit,
  Scan,
  Scissors,
  Smile,
  Stethoscope,
  Syringe,
  Thermometer,
  Video,
} from 'lucide-react';

/*
 * Registro de iconos de servicio: nombreIcono (string guardado en BD) -> componente lucide.
 *
 * - Imports explícitos (nada de `import * as`) para que el bundler haga tree-shaking: solo
 *   se empaquetan estos 22 iconos.
 * - Debe coincidir con la lista blanca del backend (backend/src/constants/iconos.js).
 *   Si el backend añade un icono y aquí falta, la UI no se rompe: se muestra PawPrint.
 */
const ICONOS = new Map(
  Object.entries({
    Stethoscope,
    Syringe,
    Scissors,
    Bath,
    Bone,
    Dog,
    Cat,
    Bird,
    Rabbit,
    Fish,
    PawPrint,
    Pill,
    Microscope,
    HeartPulse,
    Video,
    Scan,
    Bandage,
    Thermometer,
    Activity,
    Ambulance,
    FlaskConical,
    Smile,
  }),
);

/** Icono usado cuando el nombre falta, es desconocido o es un valor extraño. */
export const ICONO_POR_DEFECTO = PawPrint;

/** Nombres disponibles (útil para el selector en cuadrícula de ServicioForm, como respaldo del endpoint). */
export const NOMBRES_ICONO = Object.freeze([...ICONOS.keys()]);

const avisados = new Set();

/**
 * Devuelve el componente lucide para `nombre`, o PawPrint si no existe.
 * Se usa un Map (no un objeto plano) para que valores como "constructor" no resuelvan a nada raro.
 */
export function getIcon(nombre) {
  const icono = ICONOS.get(nombre);
  if (icono) return icono;

  if (import.meta.env?.DEV && nombre && !avisados.has(nombre)) {
    avisados.add(nombre);
    console.warn(`[iconRegistry] Icono "${nombre}" no registrado; se usa PawPrint.`);
  }
  return ICONO_POR_DEFECTO;
}
