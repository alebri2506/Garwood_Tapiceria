import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AccesoPage } from '../features/seguridad/AccesoPage';
import { RutaRol, SoloContrasenaTemporal, SoloInvitado } from './auth/guards';
import { RUTA_INGRESO_EQUIPO } from '../shared/api/sesion';
import { ClienteLayout } from './layout/ClienteLayout';
import { AdminLayout } from './layout/AdminLayout';
import { PanelPage } from '../features/panel/PanelPage';
import { EstadisticasPage } from '../features/panel/EstadisticasPage';
import { AgendaPage } from '../features/comercial/agenda/AgendaPage';
import { AtenderCitaPage } from '../features/comercial/atender/AtenderCitaPage';
import { SolicitudesAdminPage } from '../features/comercial/bandeja/SolicitudesAdminPage';
import { CotizarPage } from '../features/comercial/cotizaciones/CotizarPage';
import { SolicitudPage } from '../features/comercial/solicitud/SolicitudPage';
import { CitaPage } from '../features/comercial/cita/CitaPage';
import { MisPedidosLayout } from '../features/comercial/pedidos/MisPedidosLayout';
import { EnCursoPage } from '../features/comercial/pedidos/EnCursoPage';
import { SolicitudesPage } from '../features/comercial/pedidos/SolicitudesPage';
import { AnterioresPage } from '../features/comercial/pedidos/AnterioresPage';
import { PendientePage } from './PendientePage';
import { ClientesPage } from '../features/historial/clientes/ClientesPage';
import { HistorialAdminPage } from '../features/historial/historialAdmin/HistorialAdminPage';
import { ReclamosPage } from '../features/historial/reclamos/ReclamosPage';
import { ConductorLayout } from '../features/despacho/conductor/ConductorLayout';
import { RecepcionesPage } from '../features/despacho/recepciones/RecepcionesPage';
import { RutaPage } from '../features/despacho/conductor/RutaPage';
import { CargaPage } from '../features/despacho/conductor/CargaPage';
import { ParadaPage } from '../features/despacho/conductor/ParadaPage';
import { SalidasPage } from '../features/despacho/salidas/SalidasPage';
import { CierrePage } from '../features/despacho/conductor/CierrePage';
import { MapaPage } from '../features/despacho/conductor/MapaPage';
import { AvisosPage } from '../features/despacho/conductor/AvisosPage';
import { PedidosPage } from '../features/comercial/pedidosAdmin/PedidosPage';
import { FichaPedidoPage } from '../features/comercial/pedidosAdmin/FichaPedidoPage';
import { PlantillasPage } from '../features/comercial/plantillas/PlantillasPage';
import { StockPage } from '../features/almacen/inventario/StockPage';
import { TelasPage } from '../features/almacen/inventario/TelasPage';
import { ReponerPage } from '../features/almacen/inventario/ReponerPage';
import { MovimientosPage } from '../features/almacen/inventario/MovimientosPage';
import { ProveedoresPage } from '../features/almacen/inventario/ProveedoresPage';
import { ConteoPage } from '../features/almacen/inventario/ConteoPage';
import { NotificacionesPage } from '../features/notificaciones/NotificacionesPage';
import { ParametrosPage } from '../features/seguridad/parametros/ParametrosPage';
import { UsuariosPage } from '../features/seguridad/usuarios/UsuariosPage';
import { PerfilPage } from '../features/historial/perfil/PerfilPage';
import { PagosAdminPage } from '../features/comercial/pagos/PagosAdminPage';
import { MiCotizacionPage } from '../features/comercial/micotizacion/MiCotizacionPage';
import { PagosClientePage } from '../features/comercial/pagos/PagosClientePage';
import { TallerLayout } from '../features/produccion/TallerLayout';
import { AccesoEquipo } from '../features/seguridad/AccesoEquipo';
import { EquipoPage } from '../features/equipo/EquipoPage';
import { OrdenesPage } from '../features/produccion/OrdenesPage';
import { OrdenPage } from '../features/produccion/OrdenPage';
import { TerminarPage } from '../features/produccion/TerminarPage';

// Pantallas A del diseño que aún no se implementan (ruta del menú lateral → pantalla).
const PANTALLAS_ADMIN: [string, string][] = [

  ['reclamos', 'A19 Reclamos e incidencias'],

];

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/acceso" replace /> },
  // Página pública para instalar la app del equipo (se comparte por enlace o QR con el personal).
  { path: '/equipo', element: <EquipoPage /> },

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
      element: <ClienteLayout />,
      children: [
        { index: true, element: <Navigate to="pedidos" replace /> },
        {
          path: 'pedidos',
          element: <MisPedidosLayout />,
          children: [
            { index: true, element: <EnCursoPage /> },
            { path: 'solicitudes', element: <SolicitudesPage /> },
            { path: 'anteriores', element: <AnterioresPage /> },
          ],
        },
        { path: 'solicitud', element: <SolicitudPage /> },
        { path: 'cita', element: <CitaPage tipo="local" /> },
        { path: 'visita', element: <CitaPage tipo="domicilio" /> },
        { path: 'cotizacion', element: <MiCotizacionPage /> },
        { path: 'pagos', element: <PagosClientePage /> },
        { path: 'entrega', element: <PendientePage titulo="W7 Aviso de entrega" /> },
        { path: 'reclamos', element: <ReclamosPage /> },
        { path: 'notificaciones', element: <NotificacionesPage /> },
        { path: 'perfil', element: <PerfilPage /> },
      ],
    }],
  },
  {
    path: '/admin',
    element: <RutaRol roles={['Administrador']} />,
    children: [{
      element: <AdminLayout />,
      children: [
        { index: true, element: <PanelPage /> },
        { path: 'notificaciones', element: <NotificacionesPage admin /> },
        { path: 'estadisticas', element: <EstadisticasPage /> },
        { path: 'agenda', element: <AgendaPage /> },
        { path: 'agenda/atender', element: <AtenderCitaPage /> },
        { path: 'solicitudes', element: <SolicitudesAdminPage /> },
        { path: 'cotizaciones', element: <Navigate to="/admin/solicitudes?etapa=por-cotizar" replace /> },
        { path: 'cotizaciones/cotizar', element: <CotizarPage /> },
        { path: 'pagos', element: <PagosAdminPage /> },
        { path: 'pedidos', element: <PedidosPage /> },
        { path: 'pedidos/:codigo', element: <FichaPedidoPage /> },
        { path: 'plantillas', element: <PlantillasPage /> },
        // Almacén e Inventario (diseño del 12/11): cinco pestañas y el conteo.
        { path: 'inventario', element: <StockPage /> },
        { path: 'inventario/telas', element: <TelasPage /> },
        { path: 'inventario/reponer', element: <ReponerPage /> },
        { path: 'inventario/movimientos', element: <MovimientosPage /> },
        { path: 'inventario/proveedores', element: <ProveedoresPage /> },
        { path: 'inventario/conteo', element: <ConteoPage /> },
        // El antiguo «Catálogo de materiales» (A15) ahora es la pestaña Stock / Telas de Inventario.
        { path: 'catalogo', element: <Navigate to="/admin/inventario" replace /> },
        { path: 'parametros', element: <ParametrosPage /> },
        { path: 'usuarios', element: <UsuariosPage /> },
        // A18 Taller: recepciones (decisiones U). Los retiros en el taller llegan con las entregas.
        { path: 'taller', element: <RecepcionesPage /> },
        // A13 Salidas: solo diseño con datos de ejemplo (decisiones AC).
        { path: 'salidas', element: <SalidasPage /> },
        { path: 'historial', element: <HistorialAdminPage /> },
        { path: 'clientes', element: <ClientesPage /> },
        ...PANTALLAS_ADMIN.map(([path, titulo]) => ({ path, element: <PendientePage titulo={titulo} /> })),
      ],
    }],
  },
  {
    path: '/taller',
    element: <RutaRol roles={['Tapicero']} />,
    // App del taller (celular · PWA): T1 Órdenes, T2 Orden y T3 Terminar.
    children: [{ element: <TallerLayout />, children: [
      { index: true, element: <OrdenesPage /> },
      { path: ':codigo', element: <OrdenPage /> },
      { path: ':codigo/terminar', element: <TerminarPage /> },
    ] }],
  },
  {
    path: '/conductor',
    element: <RutaRol roles={['Conductor']} />,
    // App del conductor (celular · PWA): D1 Hoja de ruta (lista y mapa), D2 Validar carga, D3/D4 Parada, D5 Cierre.
    // Solo frontend por ahora: la salida sale de datos de ejemplo (features/despacho/conductor/datos.ts).
    children: [{ element: <ConductorLayout />, children: [
      { index: true, element: <RutaPage /> },
      { path: 'carga', element: <CargaPage /> },
      { path: 'parada/:n', element: <ParadaPage /> },
      { path: 'cierre', element: <CierrePage /> },
      { path: 'mapa', element: <MapaPage /> },
      { path: 'avisos', element: <AvisosPage /> },
    ] }],
  },

  { path: '*', element: <Navigate to="/acceso" replace /> },
]);
