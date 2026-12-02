# Propuesta de frontend React: marca blanca e iconos dinámicos de servicio

Stack: React 18 (JavaScript) + Vite, Tailwind 3.4, axios, react-router-dom 6, lucide-react y FullCalendar 6. Sigue las secciones 6-8 de `PLAN_DISENO.md`. El código real de las piezas clave está en `frontend/`.

## 1. Estructura

```
frontend/src
├── services/    api.js (axios + JWT + errores) · servicioService · citaService · clinicaService
├── context/     TenantProvider.jsx  (clínica activa + inyección de marca) · useTenant()
├── utils/       tema.js (hex→"r g b", contraste, aplicarTema) · citaEvento.js (cita→evento, color por estado)
├── icons/       iconRegistry.js     (nombreIcono → componente lucide, con fallback)
├── hooks/       useFetch · useCitas · useMediaQuery
├── components/  ServicioIcon · ServicioList · CitaCalendar · CitaEvent · BrandHeader · TenantGate
│   └── ui/      Spinner · EmptyState · ErrorState
├── pages/       vet/Agenda.jsx (ejemplo de cableado; el resto de páginas del plan queda pendiente)
└── App.jsx      rutas: dónde se monta cada modo del TenantProvider
```

## 2. Flujo de datos

```
Login ─► AuthContext: token (localStorage) + GET /auth/me → { rol, clinicaId }      [pendiente]
              │  el router elige el modo del TenantProvider según el rol
              ▼
TenantProvider ─ slug ──► GET /public/clinicas/:slug   (visitante / cliente)
               ─ staff ─► GET /clinicas/mia            (ADMIN_CLINICA / VETERINARIO)
               ─ nada ──► tema neutro                  (SUPER_ADMIN, buscador, login)
              │  aplicarTema(): --color-primary / --color-secondary / --color-on-primary en <html>, título, favicon
              ▼
TenantGate (loading / error) ─► BrandHeader + páginas
              │
useFetch ─► servicioService.listarServicios() ─► ServicioList ─► <ServicioIcon nombre={nombreIcono}/>
useCitas ─► citaService.listarCitas({desde,hasta}) ─► CitaCalendar ─ eventContent ─► CitaEvent ─► ServicioIcon
                    ▲───────── datesSet → { desde, hasta } (ISO) ─────────┘
```

## 3. Cómo se resuelve el tenant

| Quién | Fuente | Uso |
|---|---|---|
| Visitante / CLIENTE | slug en la ruta `/c/:slug/*` → `GET /public/clinicas/:slug` | `<TenantProvider slug={slug}>` |
| ADMIN_CLINICA / VETERINARIO | el JWT (`/auth/me` da rol y `clinicaId`) → `GET /clinicas/mia` | `<TenantProvider staff>` (nunca se envía un `clinicaId`) |
| SUPER_ADMIN, buscador, login | ninguna | `<TenantProvider>` sin props: tema neutro |

Si cambia el slug o se desmonta, la petición se cancela (`AbortController`) y se restaura el tema anterior. Si falla, se mantiene el tema por defecto y `TenantGate` muestra el error (404 «Clínica no encontrada» sin reintento; el resto con «Reintentar»).

## 4. Marca blanca: variables CSS + Tailwind

Los colores viven en variables CSS con **canales RGB** (`15 118 110`), no en hex, para que Tailwind pueda aplicar opacidad (`bg-primary/10`). `index.css` define los valores por defecto en `:root`; `TenantProvider` los sobrescribe en `<html>` con los colores de la clínica. También calcula `--color-on-primary` (blanco u oscuro según luminancia) para que el texto sobre el primario sea legible con cualquier color de clínica, y las variables `--fc-*` de FullCalendar apuntan a la marca.

```js
// tailwind.config.js
colors: {
  primary: { DEFAULT: 'rgb(var(--color-primary) / <alpha-value>)',
             foreground: 'rgb(var(--color-on-primary) / <alpha-value>)' },
  secondary: { DEFAULT: 'rgb(var(--color-secondary) / <alpha-value>)' },
}

// utils/tema.js  (aplicarTema se ejecuta en un useEffect y devuelve la función que lo deshace)
const primario = hexToRgbChannels(clinica?.colorPrimario);       // '#0f766e' → '15 118 110'
fijarVariable(raiz, '--color-primary', primario);                // sin valor: removeProperty → vuelve el :root
fijarVariable(raiz, '--color-on-primary', primario && colorContraste(primario));
```

Uso en componentes: `bg-primary text-primary-foreground hover:bg-primary/90`. Un hex inválido se ignora (fallback) y `logoUrl` solo se acepta si es http(s).

## 5. Registro de iconos: `nombreIcono` → componente

`nombreIcono` es un string de la lista blanca del backend. El registro lo traduce a un componente de lucide con imports explícitos (tree-shaking: solo se empaquetan los 22 iconos). `ServicioIcon` es el único punto de uso; un icono desconocido, vacío o nulo muestra `PawPrint` y no rompe la UI (en desarrollo avisa por consola).

```js
// icons/iconRegistry.js
import { Stethoscope, Syringe, /* ...22 iconos... */ PawPrint } from 'lucide-react';
const ICONOS = new Map(Object.entries({ Stethoscope, Syringe, /* ... */ PawPrint }));
export const getIcon = (nombre) => ICONOS.get(nombre) ?? PawPrint;   // Map: 'constructor' no resuelve a nada raro

// components/ServicioIcon.jsx
const Icono = getIcon(nombre);
return <Icono size={size} className={className} aria-hidden={titulo ? undefined : true} aria-label={titulo} {...resto} />;
```

Para añadir un icono: agregarlo a `backend/src/constants/iconos.js` y al registro (si se olvida el segundo paso, solo se ve el fallback).

## 6. Calendario

`CitaCalendar` convierte cada cita en un evento y deja que FullCalendar pinte el contenido con un componente React. Es mobile-first: `timeGridDay` por debajo de 768 px y `timeGridWeek` desde `md` (`useMediaQuery` + `changeView`). `datesSet` informa el rango visible (deduplicado) y `useCitas` lo usa para pedir `GET /citas?desde&hasta`.

```jsx
// utils/citaEvento.js (simplificado)
export const citaAEvento = (cita) => ({
  id: cita.id, start: cita.fechaHora, end: cita.fechaFin,
  backgroundColor: e.fondo, borderColor: e.borde, textColor: e.texto,   // e = estiloDeEstado(cita.estado)
  classNames: e.clases ?? [],                                           // CANCELADA: opacity-60
  extendedProps: { nombreIcono: cita.servicio?.nombreIcono, servicio, mascota, modalidad, estado, cita },
});

// components/CitaCalendar.jsx
<FullCalendar plugins={PLUGINS} initialView={esEscritorio ? 'timeGridWeek' : 'timeGridDay'}
  events={eventos} eventContent={renderEvento}      // → <CitaEvent nombreIcono mascota modalidad estado onIniciar/>
  datesSet={({ start, end }) => onRangoCambiado({ desde: start.toISOString(), hasta: end.toISOString() })} />
```

`CitaEvent` muestra el icono del servicio, la mascota, un icono `Video` fijo si la cita es VIRTUAL, color por estado (CONFIRMADA usa el color de la clínica; CANCELADA va tachada y opaca) y, solo para el veterinario en VIRTUAL + CONFIRMADA, un botón «Iniciar» (`aria-label` con el nombre de la mascota) que llama a `onIniciarVirtual(cita)`. La página llama a `POST /citas/:id/iniciar-virtual`, abre `linkReunion` y recarga; los 403/422 (p. ej. `FUERA_DE_VENTANA`) se muestran con el mensaje del backend.

## 7. Estados loading / success / error / empty

`useFetch(fetcher, deps)` devuelve `{ data, loading, error, refetch, setData }`: cancela con `AbortController` al desmontar o cambiar `deps`, descarta datos de otra consulta pero los conserva durante un `refetch`, y normaliza el error del envelope (`{ mensaje, codigo, detalles, status }`).

```jsx
const { data, loading, error, refetch } = useFetch((signal) => listarServicios({ activo }, { signal }), [activo]);
if (error)             return <ErrorState error={error} onRetry={refetch} />;  // mensaje del backend + Reintentar
if (loading && !data)  return <Spinner />;                                     // carga inicial o cambio de filtro
if (!data?.length)     return <EmptyState titulo="Sin servicios" />;           // 200 con lista vacía
return <ul>…</ul>;                                                             // success
```

| Estado | Lista de servicios | Calendario | Tenant |
|---|---|---|---|
| loading | `Spinner` | velo con `Spinner` (`aria-busy`) | `TenantGate`: `Spinner` |
| error | `ErrorState` + Reintentar | banner `ErrorState` compacto | `ErrorState` (404 sin reintento) |
| empty | `EmptyState` según filtro | «No hay citas en este rango» | n/a |
| success | lista con iconos y switch | eventos | tema aplicado |

Las mutaciones (activar/desactivar servicio) deshabilitan su control mientras están en curso, actualizan la lista con `setData` y anuncian el resultado en una región `role="status"` / `role="alert"`.

## 8. Alcance y pendientes

Entregado: servicios HTTP, `TenantProvider`, registro de iconos, calendario y estados. Pendiente: `AuthContext` y `ProtectedRoute`, `ServicioForm` con selector de iconos (usará `GET /servicios/iconos`), `ReservaForm` y el resto de páginas. `App.jsx` y `pages/vet/Agenda.jsx` son solo esqueleto de cableado.
