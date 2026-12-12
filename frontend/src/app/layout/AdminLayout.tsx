import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { useAuth } from '../auth/AuthProvider';
import { SelectorTema } from '../../shared/tema/SelectorTema';
import { useSinLeer } from '../../features/notificaciones/notificacionesApi';
import '../../features/notificaciones/notificaciones.css';
import './admin.css';

type Modulo = 'panel' | 'com' | 'alm' | 'his' | 'des' | 'seg';

/** `incluye`: otras rutas que son pantallas del mismo módulo (p. ej. Armar cotización dentro de Solicitudes y cotizaciones). */
interface Opcion { a: string; texto: string; icono: IconName; cnt?: number; incluye?: string[] }
interface Seccion { modulo: Modulo; titulo?: string; opciones: Opcion[] }

/** Nombre del módulo en la etiqueta de cada pantalla (color por módulo del diseño v3). */
const NOMBRE_MODULO: Record<Modulo, string> = {
  panel: 'Panel', com: 'Comercial', alm: 'Almacén e Inventario', his: 'Historial de Clientes', des: 'Despacho', seg: 'Seguridad y Administración',
};

// `cnt` queda para cuando la API dé los pendientes reales (p. ej. solicitudes nuevas sin ver); no se ponen números fijos.
const MENU: Seccion[] = [
  { modulo: 'panel', opciones: [{ a: '/admin', texto: 'Panel principal', icono: 'dashboard' }, { a: '/admin/notificaciones', texto: 'Notificaciones', icono: 'bell' }, { a: '/admin/estadisticas', texto: 'Estadísticas', icono: 'trending-up' }] },
  {
    modulo: 'com', titulo: 'Comercial', opciones: [
      { a: '/admin/agenda', texto: 'Agenda de citas', icono: 'calendar' },
      { a: '/admin/solicitudes', texto: 'Solicitudes y cotizaciones', icono: 'inbox', incluye: ['/admin/cotizaciones'] },
      { a: '/admin/pagos', texto: 'Pagos', icono: 'payment' },
      { a: '/admin/pedidos', texto: 'Pedidos', icono: 'kanban' },
      { a: '/admin/plantillas', texto: 'Plantillas', icono: 'clipboard' },
    ],
  },
  {
    modulo: 'alm', titulo: 'Almacén e Inventario', opciones: [
      { a: '/admin/inventario', texto: 'Inventario', icono: 'package' },
    ],
  },
  {
    modulo: 'his', titulo: 'Historial', opciones: [
      { a: '/admin/historial', texto: 'Historial', icono: 'history' },
      { a: '/admin/clientes', texto: 'Clientes', icono: 'user' },
    ],
  },
  {
    modulo: 'des', titulo: 'Despacho', opciones: [
      { a: '/admin/salidas', texto: 'Salidas', icono: 'truck' },
      { a: '/admin/taller', texto: 'Taller: recepciones', icono: 'sofa' },
      { a: '/admin/reclamos', texto: 'Reclamos', icono: 'alert' },
    ],
  },
  {
    modulo: 'seg', titulo: 'Configuración', opciones: [
      { a: '/admin/parametros', texto: 'Parámetros', icono: 'sliders' },
      { a: '/admin/usuarios', texto: 'Usuarios y seguridad', icono: 'lock' },
    ],
  },
];

/** ¿Esta opción del menú es la pantalla actual (o una de sus pantallas internas)? */
const esActual = (o: Opcion, pathname: string) =>
  o.a === '/admin' ? pathname === '/admin' || pathname === '/admin/' : [o.a, ...(o.incluye ?? [])].some((r) => pathname === r || pathname.startsWith(`${r}/`));

const moduloDe = (pathname: string): Modulo => MENU.find((s) => s.opciones.some((o) => esActual(o, pathname)))?.modulo ?? 'panel';

const ESTRECHO = '(max-width: 900px)';

const iniciales = (nombre: string) =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');

interface AdminContexto { modulo: string }

/** Cabecera de una pantalla A: etiqueta del módulo, migas y título. */
export function TopAdmin({ crumb, titulo, children, debajo }: { crumb: ReactNode; titulo: ReactNode; children?: ReactNode; debajo?: ReactNode }) {
  const { modulo } = useOutletContext<AdminContexto>();
  return (
    <div className="top">
      <div>
        <div className="crumb"><span className="modtag">{modulo}</span>{crumb}</div>
        <h1>{titulo}</h1>
        {debajo}
      </div>
      {children}
    </div>
  );
}

/** Escritorio del administrador: barra lateral por módulos (contraíble; en tablet y celular se abre encima). */
export function AdminLayout() {
  const { sesion, salir } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [menuT, setMenuT] = useState(false);
  const modulo = moduloDe(pathname);
  const sinLeer = useSinLeer();
  const pendientes = (o: Opcion) => (o.a === '/admin/notificaciones' ? sinLeer : o.cnt ?? 0);

  // En tablet y celular el menú se cierra al elegir una pantalla.
  useEffect(() => { if (window.matchMedia(ESTRECHO).matches) setMenuT(false); }, [pathname]);

  useEffect(() => {
    if (!menuT) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && window.matchMedia(ESTRECHO).matches) setMenuT(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [menuT]);

  if (!sesion) return null;

  const cerrar = async () => {
    await salir();
    navigate('/acceso', { replace: true });
  };

  return (
    <div className={menuT ? 'app menu-t' : 'app'} style={{ '--mod': `var(--m-${modulo})` } as CSSProperties}>
      <button type="button" className="hbg-m" aria-label={sinLeer ? `Abrir el menú, ${sinLeer} avisos sin leer` : 'Abrir el menú'} aria-expanded={menuT} aria-controls="gw-side" onClick={() => setMenuT(true)}>
        <Icon name="menu" size={22} strokeWidth={2} />{sinLeer > 0 && <span className="wbell-n" aria-hidden="true">{sinLeer > 9 ? '9+' : sinLeer}</span>}
      </button>
      <div className="nav-dim" aria-hidden="true" onClick={() => setMenuT(false)} />
      <nav id="gw-side" className="side" aria-label="Navegación principal">
        <div className="brand">
          <button type="button" className="hbg" aria-label="Contraer o expandir el menú" onClick={() => setMenuT((v) => !v)}>
            <Icon name="menu" size={22} strokeWidth={2} />
          </button>
          <span className="bt"><b>GARWEB</b><span>Garwood · Tapicería de Interiores</span></span>
        </div>
        {MENU.map((s) => (
          <Fragment key={s.modulo}>
            {s.titulo && <span className={`nav-h nh-${s.modulo}`}><span>{s.titulo}</span></span>}
            {s.opciones.map((o) => (
              <NavLink key={o.a} to={o.a} title={o.texto} aria-current={esActual(o, pathname) ? 'page' : undefined} className={esActual(o, pathname) ? 'nav on' : 'nav'}>
                <Icon name={o.icono} /><span>{o.texto}</span>
                {pendientes(o) > 0 && <span className="cnt" aria-label={`${pendientes(o)} sin leer`}>{pendientes(o) > 99 ? '99+' : pendientes(o)}</span>}
              </NavLink>
            ))}
          </Fragment>
        ))}
        <div className="me">
          <i aria-hidden="true">{iniciales(sesion.usuario.nombre)}</i>
          <div>
            <b>{sesion.usuario.nombre}</b>
            <small>Gerencia</small>
            <button type="button" className="me-out" onClick={cerrar}>Cerrar sesión</button>
            <SelectorTema enOscuro />
          </div>
        </div>
      </nav>
      <main className="main">
        <Outlet context={{ modulo: NOMBRE_MODULO[modulo] } satisfies AdminContexto} />
      </main>
    </div>
  );
}
