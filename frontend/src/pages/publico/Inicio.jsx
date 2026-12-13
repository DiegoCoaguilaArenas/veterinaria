import { useEffect } from 'react';
import {
  AdopcionDestacada,
  Atajos,
  BannersInicio,
  ClinicasDestacadas,
  ClinicasPopulares,
  ConsejosDestacados,
  ProductosDestacados,
} from '../../components/inicio/SeccionesInicio';
import { InvitacionCuenta, PasosConfianza, Portada } from '../../components/inicio/PortadaInicio';
import { useAuth } from '../../context/AuthContext';

/**
 * Inicio de la plataforma (`/`, diseño «index principal»): presentación con buscador, atajos a las secciones generales y
 * las veterinarias destacadas y las mejor valoradas, y lo último de todas las clínicas (consejos, productos y adopción). Arriba, los banners de la administración. Cada sección con datos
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
      <BannersInicio />
      <Portada />
      <Atajos />
      <PasosConfianza />
      <ClinicasDestacadas />
      <ClinicasPopulares />
      <ConsejosDestacados />
      <ProductosDestacados />
      <AdopcionDestacada />
      {!usuario && <InvitacionCuenta />}
    </>
  );
}
