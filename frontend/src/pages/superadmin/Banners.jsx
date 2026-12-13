import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import BannerForm from '../../components/superadmin/BannerForm';
import BannerInicio from '../../components/inicio/BannerInicio';
import PaginaAdministracion from '../../components/superadmin/PaginaAdministracion';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import Skeleton from '../../components/ui/Skeleton';
import { useConfirmacion } from '../../hooks/useConfirmacion';
import { useFetch } from '../../hooks/useFetch';
import { useMutation } from '../../hooks/useMutation';
import { actualizarBanner, eliminarBanner, listarBanners } from '../../services/bannerService';

/**
 * Banners del inicio (SUPER_ADMIN y EDITOR_CONTENIDO): crear, editar, mostrar u ocultar y eliminar. Cada fila trae su vista
 * previa; en el inicio se ven los activos, en orden.
 */
export default function Banners() {
  const { data, error, refetch } = useFetch((signal) => listarBanners({ signal }), []);
  const { confirmar, dialogo } = useConfirmacion();
  const [formulario, setFormulario] = useState({ abierto: false, banner: null });
  const cambio = useMutation((id, datos) => actualizarBanner(id, datos));
  const eliminacion = useMutation(eliminarBanner, { mensajeExito: 'Banner eliminado' });
  const fallo = cambio.error || eliminacion.error;

  const nuevo = () => setFormulario({ abierto: true, banner: null });
  const cerrar = () => setFormulario((f) => ({ ...f, abierto: false }));

  async function alternar(banner) {
    eliminacion.limpiar();
    const { ok } = await cambio.ejecutar(banner.id, { activo: !banner.activo });
    if (ok) refetch();
  }

  async function borrar(banner) {
    cambio.limpiar();
    const seguro = await confirmar({
      titulo: 'Eliminar el banner',
      descripcion: 'Se quitará del inicio y no se puede recuperar. Si solo quieres esconderlo, desactívalo.',
      resumen: [{ etiqueta: 'Banner', valor: banner.titulo }],
      textoConfirmar: 'Eliminar banner',
      variante: 'peligro',
    });
    if (!seguro) return;
    const { ok } = await eliminacion.ejecutar(banner.id);
    if (ok) refetch();
  }

  let contenido;
  if (error) {
    contenido = <ErrorState titulo="No pudimos cargar los banners" error={error} onRetry={refetch} />;
  } else if (!data) {
    contenido = <Skeleton className="h-40 w-full" />;
  } else if (data.length === 0) {
    contenido = (
      <EmptyState
        titulo="Todavía no hay banners"
        descripcion="Crea uno para anunciar algo en la portada de la plataforma."
        accion={
          <Button icono={Plus} onClick={nuevo}>
            Crear el primero
          </Button>
        }
      />
    );
  } else {
    contenido = (
      <ul aria-label="Banners del inicio" className="flex flex-col gap-4">
        {data.map((b) => (
          <li key={b.id} className="rounded-2xl border border-gray-200 bg-white p-3">
            <BannerInicio banner={b} vistaPrevia />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tono={b.activo ? 'exito' : 'neutro'}>{b.activo ? 'Visible' : 'Oculto'}</Badge>
              <span className="text-xs text-gray-600">Orden {b.orden}</span>
              <span className="flex-1" />
              <Button variante="secundario" tamano="sm" disabled={cambio.enviando} aria-label={`${b.activo ? 'Ocultar' : 'Mostrar'} ${b.titulo}`} onClick={() => alternar(b)}>
                {b.activo ? 'Ocultar' : 'Mostrar'}
              </Button>
              <Button variante="secundario" tamano="sm" icono={Pencil} aria-label={`Editar ${b.titulo}`} onClick={() => setFormulario({ abierto: true, banner: b })}>
                Editar
              </Button>
              <Button variante="fantasma" tamano="sm" icono={Trash2} className="text-red-700 hover:bg-red-50" aria-label={`Eliminar ${b.titulo}`} onClick={() => borrar(b)}>
                Eliminar
              </Button>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <PaginaAdministracion
      titulo="Banners"
      descripcion="Anuncios de la portada de inicio de la plataforma."
      acciones={
        <Button icono={Plus} onClick={nuevo}>
          Nuevo banner
        </Button>
      }
    >
      {fallo && (
        <Alert tipo="error" className="mb-4">
          {fallo.mensaje}
        </Alert>
      )}
      {contenido}
      <BannerForm
        abierto={formulario.abierto}
        banner={formulario.banner}
        onCerrar={cerrar}
        onGuardado={() => {
          cerrar();
          refetch();
        }}
      />
      {dialogo}
    </PaginaAdministracion>
  );
}
