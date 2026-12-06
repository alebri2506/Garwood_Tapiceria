import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { useAuth } from '../../../app/auth/AuthProvider';
import { ApiError } from '../../../shared/api/http';
import { solicitudApi, type SolicitudCliente } from '../solicitud/solicitudApi';
import type { PedidoAnterior, PedidoEnCurso } from './datos';
import { pedidosApi } from './pedidosApi';
import './pedidos.css';

interface MisPedidosContexto {
  /** Las solicitudes del cliente con sesión (W6c), desde la API. */
  solicitudes: SolicitudCliente[];
  cargando: boolean;
  error: string | null;
  /** Reemplaza una solicitud tras subir las fotos pedidas. */
  actualizar(s: SolicitudCliente): void;
  recargar(): void;
  /** W6a: sus pedidos en curso (desde la API, o los de ejemplo sin API). */
  pedidos: { lista: PedidoEnCurso[]; cargando: boolean; error: string | null };
  /** W6b (decisiones AV): sus pedidos cerrados y cancelados. */
  anteriores: { lista: PedidoAnterior[]; cargando: boolean; error: string | null };
  /** Vuelve a pedir los pedidos en curso (p. ej. después de «No estaré»). */
  recargarPedidos(): Promise<void>;
}

export const useMisPedidos = () => useOutletContext<MisPedidosContexto>();

const pestana = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : undefined);

/** W6 Mis pedidos: encabezado y pestañas comunes a W6c, W6a y W6b. */
export function MisPedidosLayout() {
  const { sesion } = useAuth();
  const nombre = sesion?.usuario.nombre.split(/\s+/)[0] ?? '';
  const [solicitudes, setSolicitudes] = useState<SolicitudCliente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pedidos, setPedidos] = useState<MisPedidosContexto['pedidos']>({ lista: [], cargando: true, error: null });
  const pestanas = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  const recargar = useCallback(() => {
    setCargando(true);
    setError(null);
    solicitudApi.mias()
      .then(setSolicitudes)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Intente de nuevo en unos minutos.'))
      .finally(() => setCargando(false));
  }, []);
  useEffect(recargar, [recargar]);
  const recargarPedidos = useCallback(() => pedidosApi.enCurso()
    .then((lista) => setPedidos({ lista, cargando: false, error: null }))
    .catch((e) => setPedidos({ lista: [], cargando: false, error: e instanceof ApiError ? e.message : 'Intente de nuevo en unos minutos.' })), []);
  useEffect(() => { void recargarPedidos(); }, [recargarPedidos]);
  const [anteriores, setAnteriores] = useState<MisPedidosContexto['anteriores']>({ lista: [], cargando: true, error: null });
  useEffect(() => {
    pedidosApi.anteriores()
      .then((lista) => setAnteriores({ lista, cargando: false, error: null }))
      .catch((e) => setAnteriores({ lista: [], cargando: false, error: e instanceof ApiError ? e.message : 'Intente de nuevo en unos minutos.' }));
  }, []);

  // En el celular las pestañas se desplazan: la activa siempre queda a la vista.
  useEffect(() => {
    const nav = pestanas.current;
    const activa = nav?.querySelector<HTMLElement>('a.on');
    if (nav && activa) nav.scrollLeft = activa.offsetLeft - nav.offsetLeft - (nav.clientWidth - activa.offsetWidth) / 2;
  }, [pathname]);
  // Si hay pestañas fuera de la vista, ese borde se desvanece (data-mas="izq", "der" o ambos): se nota que hay más.
  useEffect(() => {
    const nav = pestanas.current;
    if (!nav) return;
    const marcar = () => {
      const fin = nav.scrollWidth - nav.clientWidth;
      nav.dataset.mas = [nav.scrollLeft > 4 ? 'izq' : '', nav.scrollLeft < fin - 4 ? 'der' : ''].filter(Boolean).join(' ');
    };
    marcar();
    nav.addEventListener('scroll', marcar, { passive: true });
    const tam = new ResizeObserver(marcar);
    tam.observe(nav);
    nav.querySelectorAll('a').forEach((a) => tam.observe(a));
    return () => { nav.removeEventListener('scroll', marcar); tam.disconnect(); };
  }, []);

  const abiertas = solicitudes.filter((s) => s.estado !== 'Descartada' && s.estado !== 'Vencida').length;

  return (
    <>
      <div className="mp-head"><div><div className="crumb">Hola, {nombre}</div><h1>Mis pedidos</h1></div></div>
      <nav ref={pestanas} className="tabsx" aria-label="Mis pedidos">
        <NavLink to="/cliente/pedidos/solicitudes" className={pestana}>Solicitudes y cotizaciones <span>{cargando ? '…' : abiertas}</span></NavLink>
        <NavLink to="/cliente/pedidos" end className={pestana}>En curso <span>{pedidos.cargando ? '…' : pedidos.lista.length}</span></NavLink>
        <NavLink to="/cliente/pedidos/anteriores" className={pestana}>Anteriores <span>{anteriores.cargando ? '…' : anteriores.lista.length}</span></NavLink>
      </nav>
      <Outlet
        context={{
          solicitudes, cargando, error, recargar, pedidos, recargarPedidos, anteriores,
          actualizar: (s: SolicitudCliente) => setSolicitudes((x) => x.map((y) => (y.codigo === s.codigo ? s : y))),
        } satisfies MisPedidosContexto}
      />
    </>
  );
}
