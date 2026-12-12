import type { ReactElement } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AccesoPage } from '../features/seguridad/AccesoPage';
import { AccesoEquipo } from '../features/seguridad/AccesoEquipo';
import { RutaRol, SoloContrasenaTemporal, SoloInvitado } from './auth/guards';
import { RUTA_INGRESO_EQUIPO } from '../shared/api/sesion';
import { PendientePage } from './PendientePage';
import { ErrorRuta } from './ErrorRuta';

/**
 * Cada pantalla se descarga al abrirla (no todo GARWEB de una vez): el celular del taller o del conductor no baja
 * el administrador, Stripe ni Google Maps si no los usa. El router espera el archivo antes de cambiar de pantalla.
 * Quedan de entrada solo el acceso y los guardias, que los usa todo el mundo.
 */
function pantalla<M>(cargar: () => Promise<M>, dibujar: (m: M) => ReactElement) {
  return { lazy: async () => ({ element: dibujar(await cargar()) }) };
}

// Pantallas A del diseño que aún no se implementan (ruta del menú lateral → pantalla).
const PANTALLAS_ADMIN: [string, string][] = [

  ['reclamos', 'A19 Reclamos e incidencias'],

];

export const router = createBrowserRouter([{
  // Si una pantalla no se pudo abrir (versión nueva publicada o sin conexión), un aviso con «Volver a cargar».
  errorElement: <ErrorRuta />,
  children: [
    // W1 Inicio: página pública, sin guardia (se ve sin sesión; con sesión, sus botones llevan a la zona del rol).
    { path: '/', ...pantalla(() => import('../features/inicio/InicioPage'), (m) => <m.InicioPage />) },
    // Página pública para instalar la app del equipo (se comparte por enlace o QR con el personal).
    { path: '/equipo', ...pantalla(() => import('../features/equipo/EquipoPage'), (m) => <m.EquipoPage />) },

    // G1 Acceso (común a todos los roles)
    {
      element: <SoloInvitado />,
      children: [
        { path: '/acceso', element: <AccesoPage modo="login" /> },
        { path: '/registro', element: <AccesoPage modo="registro" /> },
        // Ingreso único del personal (Producción y Conductor): sin registro ni textos para el cliente.
        { path: RUTA_INGRESO_EQUIPO, element: <AccesoEquipo /> },
        // Direcciones anteriores: llevan al ingreso único (si no, «ingresar» se leería como el código de una orden).
        { path: '/taller/ingresar', element: <Navigate to={RUTA_INGRESO_EQUIPO} replace /> },
        { path: '/conductor/ingresar', element: <Navigate to={RUTA_INGRESO_EQUIPO} replace /> },
      ],
    },
    { path: '/restablecer', element: <AccesoPage modo="restablecer" /> },
    // W10 (E.1.4): enlace del correo nuevo. Sin sesión: puede abrirse en otro equipo.
    { path: '/confirmar-correo', element: <AccesoPage modo="confirmar-correo" /> },
    // W10 › Seguridad (E.4.1): cambiar contraseña en una pantalla aparte con el estilo de G1; solo el cliente con sesión.
    { element: <RutaRol roles={['Cliente']} />, children: [{ path: '/cliente/perfil/contrasena', element: <AccesoPage modo="mi-contrasena" /> }] },
    // D.1.3: primer ingreso con contraseña temporal.
    { element: <SoloContrasenaTemporal />, children: [{ path: '/cambiar-contrasena', element: <AccesoPage modo="cambiar" /> }] },
    { path: '/terminos', element: <PendientePage titulo="Términos y condiciones" /> },
    { path: '/privacidad', element: <PendientePage titulo="Política de privacidad" /> },

    // Una zona por rol (RG-07). Las pantallas W, A, T y D del diseño van como hijas de cada zona.
    {
      path: '/cliente',
      element: <RutaRol roles={['Cliente']} />,
      children: [{
        ...pantalla(() => import('./layout/ClienteLayout'), (m) => <m.ClienteLayout />),
        children: [
          { index: true, element: <Navigate to="pedidos" replace /> },
          {
            path: 'pedidos',
            ...pantalla(() => import('../features/comercial/pedidos/MisPedidosLayout'), (m) => <m.MisPedidosLayout />),
            children: [
              { index: true, ...pantalla(() => import('../features/comercial/pedidos/EnCursoPage'), (m) => <m.EnCursoPage />) },
              { path: 'solicitudes', ...pantalla(() => import('../features/comercial/pedidos/SolicitudesPage'), (m) => <m.SolicitudesPage />) },
              { path: 'anteriores', ...pantalla(() => import('../features/comercial/pedidos/AnterioresPage'), (m) => <m.AnterioresPage />) },
            ],
          },
          { path: 'solicitud', ...pantalla(() => import('../features/comercial/solicitud/SolicitudPage'), (m) => <m.SolicitudPage />) },
          { path: 'cita', ...pantalla(() => import('../features/comercial/cita/CitaPage'), (m) => <m.CitaPage tipo="local" />) },
          { path: 'visita', ...pantalla(() => import('../features/comercial/cita/CitaPage'), (m) => <m.CitaPage tipo="domicilio" />) },
          { path: 'cotizacion', ...pantalla(() => import('../features/comercial/micotizacion/MiCotizacionPage'), (m) => <m.MiCotizacionPage />) },
          { path: 'pagos', ...pantalla(() => import('../features/comercial/pagos/PagosClientePage'), (m) => <m.PagosClientePage />) },
          { path: 'entrega', element: <PendientePage titulo="W7 Aviso de entrega" /> },
          { path: 'reclamos', ...pantalla(() => import('../features/historial/reclamos/ReclamosPage'), (m) => <m.ReclamosPage />) },
          { path: 'notificaciones', ...pantalla(() => import('../features/notificaciones/NotificacionesPage'), (m) => <m.NotificacionesPage />) },
          { path: 'perfil', ...pantalla(() => import('../features/historial/perfil/PerfilPage'), (m) => <m.PerfilPage />) },
        ],
      }],
    },
    {
      path: '/admin',
      element: <RutaRol roles={['Administrador']} />,
      children: [{
        ...pantalla(() => import('./layout/AdminLayout'), (m) => <m.AdminLayout />),
        children: [
          { index: true, ...pantalla(() => import('../features/panel/PanelPage'), (m) => <m.PanelPage />) },
          { path: 'notificaciones', ...pantalla(() => import('../features/notificaciones/NotificacionesPage'), (m) => <m.NotificacionesPage admin />) },
          { path: 'estadisticas', ...pantalla(() => import('../features/panel/EstadisticasPage'), (m) => <m.EstadisticasPage />) },
          { path: 'agenda', ...pantalla(() => import('../features/comercial/agenda/AgendaPage'), (m) => <m.AgendaPage />) },
          { path: 'agenda/atender', ...pantalla(() => import('../features/comercial/atender/AtenderCitaPage'), (m) => <m.AtenderCitaPage />) },
          { path: 'solicitudes', ...pantalla(() => import('../features/comercial/bandeja/SolicitudesAdminPage'), (m) => <m.SolicitudesAdminPage />) },
          { path: 'cotizaciones', element: <Navigate to="/admin/solicitudes?etapa=por-cotizar" replace /> },
          { path: 'cotizaciones/cotizar', ...pantalla(() => import('../features/comercial/cotizaciones/CotizarPage'), (m) => <m.CotizarPage />) },
          { path: 'pagos', ...pantalla(() => import('../features/comercial/pagos/PagosAdminPage'), (m) => <m.PagosAdminPage />) },
          { path: 'pedidos', ...pantalla(() => import('../features/comercial/pedidosAdmin/PedidosPage'), (m) => <m.PedidosPage />) },
          { path: 'pedidos/:codigo', ...pantalla(() => import('../features/comercial/pedidosAdmin/FichaPedidoPage'), (m) => <m.FichaPedidoPage />) },
          { path: 'plantillas', ...pantalla(() => import('../features/comercial/plantillas/PlantillasPage'), (m) => <m.PlantillasPage />) },
          // Almacén e Inventario (diseño del 12/11): cinco pestañas y el conteo.
          { path: 'inventario', ...pantalla(() => import('../features/almacen/inventario/StockPage'), (m) => <m.StockPage />) },
          { path: 'inventario/telas', ...pantalla(() => import('../features/almacen/inventario/TelasPage'), (m) => <m.TelasPage />) },
          { path: 'inventario/reponer', ...pantalla(() => import('../features/almacen/inventario/ReponerPage'), (m) => <m.ReponerPage />) },
          { path: 'inventario/movimientos', ...pantalla(() => import('../features/almacen/inventario/MovimientosPage'), (m) => <m.MovimientosPage />) },
          { path: 'inventario/proveedores', ...pantalla(() => import('../features/almacen/inventario/ProveedoresPage'), (m) => <m.ProveedoresPage />) },
          { path: 'inventario/conteo', ...pantalla(() => import('../features/almacen/inventario/ConteoPage'), (m) => <m.ConteoPage />) },
          // El antiguo «Catálogo de materiales» (A15) ahora es la pestaña Stock / Telas de Inventario.
          { path: 'catalogo', element: <Navigate to="/admin/inventario" replace /> },
          { path: 'parametros', ...pantalla(() => import('../features/seguridad/parametros/ParametrosPage'), (m) => <m.ParametrosPage />) },
          { path: 'usuarios', ...pantalla(() => import('../features/seguridad/usuarios/UsuariosPage'), (m) => <m.UsuariosPage />) },
          // A18 Taller: recepciones (decisiones U). Los retiros en el taller llegan con las entregas.
          { path: 'taller', ...pantalla(() => import('../features/despacho/recepciones/RecepcionesPage'), (m) => <m.RecepcionesPage />) },
          // A13 Salidas: solo diseño con datos de ejemplo (decisiones AC).
          { path: 'salidas', ...pantalla(() => import('../features/despacho/salidas/SalidasPage'), (m) => <m.SalidasPage />) },
          { path: 'historial', ...pantalla(() => import('../features/historial/historialAdmin/HistorialAdminPage'), (m) => <m.HistorialAdminPage />) },
          { path: 'clientes', ...pantalla(() => import('../features/historial/clientes/ClientesPage'), (m) => <m.ClientesPage />) },
          ...PANTALLAS_ADMIN.map(([path, titulo]) => ({ path, element: <PendientePage titulo={titulo} /> })),
        ],
      }],
    },
    {
      path: '/taller',
      element: <RutaRol roles={['Tapicero']} />,
      // App del taller (celular · PWA): T1 Órdenes, T2 Orden y T3 Terminar.
      children: [{
        ...pantalla(() => import('../features/produccion/TallerLayout'), (m) => <m.TallerLayout />), children: [
          { index: true, ...pantalla(() => import('../features/produccion/OrdenesPage'), (m) => <m.OrdenesPage />) },
          { path: ':codigo', ...pantalla(() => import('../features/produccion/OrdenPage'), (m) => <m.OrdenPage />) },
          { path: ':codigo/terminar', ...pantalla(() => import('../features/produccion/TerminarPage'), (m) => <m.TerminarPage />) },
        ]
      }],
    },
    {
      path: '/conductor',
      element: <RutaRol roles={['Conductor']} />,
      // App del conductor (celular · PWA): D1 Hoja de ruta (lista y mapa), D2 Validar carga, D3/D4 Parada, D5 Cierre.
      // Solo frontend por ahora: la salida sale de datos de ejemplo (features/despacho/conductor/datos.ts).
      children: [{
        ...pantalla(() => import('../features/despacho/conductor/ConductorLayout'), (m) => <m.ConductorLayout />), children: [
          { index: true, ...pantalla(() => import('../features/despacho/conductor/RutaPage'), (m) => <m.RutaPage />) },
          { path: 'carga', ...pantalla(() => import('../features/despacho/conductor/CargaPage'), (m) => <m.CargaPage />) },
          { path: 'parada/:n', ...pantalla(() => import('../features/despacho/conductor/ParadaPage'), (m) => <m.ParadaPage />) },
          { path: 'cierre', ...pantalla(() => import('../features/despacho/conductor/CierrePage'), (m) => <m.CierrePage />) },
          { path: 'mapa', ...pantalla(() => import('../features/despacho/conductor/MapaPage'), (m) => <m.MapaPage />) },
          { path: 'avisos', ...pantalla(() => import('../features/despacho/conductor/AvisosPage'), (m) => <m.AvisosPage />) },
        ]
      }],
    },

    { path: '*', element: <Navigate to="/acceso" replace /> },
  ],
}]);
