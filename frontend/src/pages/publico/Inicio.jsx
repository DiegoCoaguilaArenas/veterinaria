import { useEffect } from 'react';
import {
  AdopcionDestacada,
  Atajos,
  ClinicasDestacadas,
  ConsejosDestacados,
  ProductosDestacados,
} from '../../components/inicio/SeccionesInicio';
import { InvitacionCuenta, PasosConfianza, Portada } from '../../components/inicio/PortadaInicio';
import { useAuth } from '../../context/AuthContext';

/**
 * Inicio de la plataforma (`/`, diseño «index principal»): presentación con buscador, atajos a las secciones generales y
 * lo último de todas las clínicas (veterinarias, consejos, productos y mascotas en adopción). Cada sección con datos
 * se oculta sola si no hay nada que mostrar. La invitación a crear cuenta solo aparece sin sesión.
 */
export default function Inicio() {
  const { usuario } = useAuth();

  useEffect(() => {
    const anterior = document.title;
    document.title = 'Clinipet · Cuidado cercano para tu mascota';
    return () => {
      document.title = anterior;
    };
  }, []);

  return (
    <>
      <Portada />
      <Atajos />
      <PasosConfianza />
      <ClinicasDestacadas />
      <ConsejosDestacados />
      <ProductosDestacados />
      <AdopcionDestacada />
      {!usuario && <InvitacionCuenta />}
    </>
  );
}
