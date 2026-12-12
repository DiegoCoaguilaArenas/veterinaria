import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import EstadoCitaBadge from '../../components/ui/EstadoCitaBadge';
import { useAuth } from '../../context/AuthContext';
import { useFetch } from '../../hooks/useFetch';
import { useTituloDocumento } from '../../hooks/useTituloDocumento';
import { listarCitas } from '../../services/citaService';
import { listarFavoritos } from '../../services/favoritoService';
import { listarMascotas } from '../../services/mascotaService';
import { listarPedidos } from '../../services/pedidoService';
import { rangoProximo } from '../../utils/fecha';
import { fechaHora, precio } from '../../utils/formato';
import { infoEstado } from '../../utils/pedidos';

const lista = (datos) => (Array.isArray(datos) ? datos : []);

/** Tarjeta del resumen: título, enlace «ver todo» y contenido. */
function Panel({ id, titulo, descripcion, enlace, children }) {
  return (
    <section aria-labelledby={id} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id={id} className="font-marca text-xl font-semibold text-primary">
            {titulo}
          </h2>
          <p className="text-sm text-gray-600">{descripcion}</p>
        </div>
        {enlace && (
          <Link to={enlace.to} className="inline-flex min-h-[44px] shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline">
            {enlace.texto}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const Vacio = ({ children }) => <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">{children}</p>;

/**
 * Resumen de la cuenta del cliente (`/cuenta`, diseño «Mi cuenta»): saludo, datos de la cuenta, próximas citas,
 * últimos pedidos y veterinarias favoritas, con enlaces a cada sección. Si una consulta falla, su panel muestra el vacío.
 */
export default function ResumenCuenta() {
  const { usuario } = useAuth();
  useTituloDocumento('Mi cuenta');
  const rango = useMemo(() => rangoProximo(90), []);

  const citas = useFetch((signal) => listarCitas(rango, { signal }), [rango]);
  const pedidos = useFetch((signal) => listarPedidos({ limite: 3 }, { signal }), []);
  const favoritas = lista(useFetch((signal) => listarFavoritos({ signal }), []).data);
  const mascotas = lista(useFetch((signal) => listarMascotas({ signal }), []).data);

  const ahora = Date.now();
  const proximas = lista(citas.data)
    .filter((c) => ['PENDIENTE', 'CONFIRMADA'].includes(c.estado) && new Date(c.fechaHora).getTime() >= ahora)
    .sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora));
  const ultimosPedidos = lista(pedidos.data?.data);
  const totalPedidos = pedidos.data?.meta?.total ?? ultimosPedidos.length;
  const primerNombre = (usuario?.nombre ?? '').split(/\s+/)[0] || 'tu cuenta';

  const resumen = [
    { to: '/cuenta/citas', etiqueta: 'Citas pendientes', valor: proximas.length },
    { to: '/cuenta/mascotas', etiqueta: 'Mis mascotas', valor: mascotas.length },
    { to: '/cuenta/pedidos', etiqueta: 'Pedidos', valor: totalPedidos },
    { to: '/cuenta/favoritos', etiqueta: 'Favoritas', valor: favoritas.length },
  ];

  return (
    <>
      <section className="mb-4 rounded-3xl bg-gray-100 px-6 py-10 sm:px-10">
        <p className="text-[11px] font-bold uppercase tracking-wide text-primary/80">Tu espacio en Clinipet</p>
        <h1 className="mt-1 font-marca text-3xl font-semibold text-primary sm:text-4xl">Hola, {primerNombre}</h1>
        <p className="mt-2 text-gray-600">Un solo lugar para cuidar de quienes más quieres.</p>
      </section>

      <ul className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {resumen.map(({ to, etiqueta, valor }, i) => (
          <li key={to}>
            <Link to={to} className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4 hover:bg-gray-50">
              <span className="flex items-center gap-3 text-sm font-semibold text-primary">
                <span aria-hidden="true" className="text-xs font-normal text-gray-500">{String(i + 1).padStart(2, '0')}</span>
                {etiqueta}
              </span>
              <span className="text-sm font-bold text-primary">{valor}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel id="info-titulo" titulo="Información de la cuenta" descripcion="Tus datos personales y de contacto.">
          <dl className="grid gap-3 sm:grid-cols-2">
            {[
              ['Nombre completo', usuario?.nombre],
              ['Correo electrónico', usuario?.email],
              ['Teléfono', usuario?.telefono || 'Sin registrar'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-gray-50 px-4 py-3">
                <dt className="text-xs text-gray-600">{k}</dt>
                <dd className="break-words text-sm font-medium text-gray-900">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-gray-100 pt-3 text-sm">
            <span className="text-gray-600">Contraseña</span>
            <Link to="/cuenta/password" className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-primary hover:underline">
              Cambiar contraseña
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </Panel>

        <Panel id="citas-titulo" titulo="Citas pendientes" descripcion="Tus próximas visitas, sin perderlas de vista." enlace={{ to: '/cuenta/citas', texto: 'Ver todas' }}>
          {proximas.length === 0 ? (
            <Vacio>No tienes citas pendientes. <Link to="/clinicas" className="font-semibold text-primary hover:underline">Busca una veterinaria</Link>.</Vacio>
          ) : (
            <ul className="flex flex-col gap-3">
              {proximas.slice(0, 3).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900">{c.servicio?.nombre ?? 'Cita'}</p>
                    <p className="truncate text-xs text-gray-600">
                      {c.mascota?.nombre} · {c.clinica?.nombre}
                    </p>
                    <p className="text-xs text-gray-600">{fechaHora(c.fechaHora)}</p>
                  </div>
                  <EstadoCitaBadge estado={c.estado} />
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel id="pedidos-titulo" titulo="Productos comprados" descripcion="Vuelve a encontrar lo que les hace bien." enlace={{ to: '/cuenta/pedidos', texto: 'Ver mis pedidos' }}>
          {ultimosPedidos.length === 0 ? (
            <Vacio>Aún no hiciste pedidos. <Link to="/tienda" className="font-semibold text-primary hover:underline">Visita la tienda</Link>.</Vacio>
          ) : (
            <ul className="flex flex-col gap-3">
              {ultimosPedidos.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-900">{p.items?.[0]?.nombre ?? 'Pedido'}{p.items?.length > 1 ? ` y ${p.items.length - 1} más` : ''}</p>
                    <p className="text-xs text-gray-600">
                      Pedido {p.codigo} · {precio(p.total)} · {fechaHora(p.createdAt)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-primary">{infoEstado(p.estado).etiqueta}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel id="favoritas-titulo" titulo="Veterinarias favoritas" descripcion="Ese equipo en el que siempre confías." enlace={{ to: '/cuenta/favoritos', texto: 'Ver favoritas' }}>
          {favoritas.length === 0 ? (
            <Vacio>Aún no guardaste veterinarias. <Link to="/clinicas" className="font-semibold text-primary hover:underline">Encuentra una nueva veterinaria</Link>.</Vacio>
          ) : (
            <ul className="flex flex-col gap-3">
              {favoritas.slice(0, 3).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900">{c.nombre}</p>
                    <p className="truncate text-xs text-gray-600">{c.direccion}</p>
                  </div>
                  <Link to={`/c/${c.slug}`} aria-label={`Visitar ${c.nombre}`} className="inline-flex min-h-[44px] shrink-0 items-center text-sm font-semibold text-primary hover:underline">
                    Visitar
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
