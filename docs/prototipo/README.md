# Prototipo de GARWEB (referencia)

Estas son las pantallas **aprobadas** del prototipo. Son la referencia de diseño, textos y comportamiento para programar el frontend.
Prototipo navegable: https://garweb-garwood.netlify.app/

> **Cambios al programar (actualizado el 15/11 · detalle en `docs/contexto/decisiones-recientes.md`):**
> - **A3 + A4:** el menú tiene una sola opción, «Solicitudes y cotizaciones», con 4 etapas. La lista `A4-Cotizaciones` ya no existe; `A4-Cotizar` queda como la pantalla de una cotización (C.8).
> - **A8 / A9 / A15:** el Inventario tiene 6 pestañas: Stock, Telas, Reponer, Movimientos, Proveedores y Conteo. Ya no hay A10 Compras ni un catálogo aparte (H.2).
> - **A2 / A2b:** recojos y estado «En atención» en la agenda; la atención termina con la respuesta del cliente y, si nace el pedido, el recojo. Ya no existe «Guardar y terminar en el taller» (L).
> - **W2:** sin fecha de recojo (A.7). **W3b:** visita con día y hora (B.2, L.2.9).
> - **A14:** grupos nuevos (Seguridad, Unidades, Máquinas y Tamaño de carga), sin «Unidades de medida», «Métodos de pago» ni «Respaldo» como en el prototipo (D.3, H.3, I.5, K.7).
> - **A20:** sin pestaña «Roles y permisos» ni campo «Usuario»; el personal entra con su correo (D.1).
> - **W10:** nombres y apellidos en dos campos y cambio de correo con confirmación (E). *01/12:* ya no tiene «Avisos por correo» ni selector Persona / Empresa (AA, Y.1).
>
> **Actualizado el 01/12 (rama `feature-pedidos`, decisiones P a AJ):**
> - **A6 / A6b:** pedidos por fases con datos reales. La ficha tiene Materiales, Trabajo, Producción e Historial plegado. Ya no hay fecha para terminar (P, Q, S).
> - **A7 Planificar:** **ya no existe**. Lo útil pasó a la ficha › Materiales (Q.6).
> - **T1–T3:** forman la PWA «Garwood Equipo», sin «Orden actual» ni barra inferior.
>   - Cada actividad abre sus materiales y sus horas.
>   - T2 tiene solo dos pestañas: Actividades y Datos.
>   - T3 pide, por cada material, Se usó todo, Sobró o Merma, y al menos 1 foto (R, S.8).
> - **D1–D5:**
>   - un solo ingreso, `/equipo/ingresar`;
>   - piezas por tipo de mueble (V);
>   - mapa propio a pantalla completa, sin «Cómo llegar» a Google Maps (AF);
>   - **D4 sin firma** (AD.2);
>   - el cierre D5 existe solo en días de reparto (AI);
>   - filtro Hoy, Mañana, Semana y Fecha (X).
> - **A13:** una sola vista: por entregar, programar con día, horario y conductor, y las programadas en una línea. Sin franja por pedido ni domingos (AC).
> - **A18:** por ahora solo recepciones, en el menú Despacho › Taller: recepciones. «Entregar en el taller» está pendiente (U, AB).
> - **A16:** nueva pestaña «Piezas por tipo de mueble» (V).
> - **A4:** solo «Armar cotización», sin las pestañas de escenarios (Y.2).
> - **W2:** sin el paso «Tela» si ningún mueble lleva tela (Z).

## Cómo leer un archivo `.dc.html`
- **Arriba:** el HTML de la pantalla (los textos y la estructura).
- **Variables:** `{{nombre}}` es un valor que calcula la lógica.
- **Bloques:** `<sc-if>` se muestra solo si se cumple una condición; `<sc-for>` repite un bloque por cada elemento de una lista.
- **Abajo:** un `<script>` con `class Component` que contiene los datos de ejemplo, los estados y las reglas de la pantalla. Úsalo para entender el **comportamiento**, no para copiarlo tal cual.
- **Estilos:** `screens.css` tiene los estilos comunes. Los componentes `Garweb.*` (Alert, StatusChip, TextField…) son del sistema de diseño: azul primario #2563EB, navy #0A1630, fuentes Plus Jakarta Sans e Inter, iconos Lucide.

## Pantallas

| Rol | Archivo | Qué es |
|---|---|---|
| Mapa de flujos | `Main.dc.html` | Mapa de flujos — PED-0076 |
| Común (acceso) | `G1-Acceso.dc.html` | G1 Acceso — todos los roles (Seguridad) |
| Cliente (web adaptable) | `W1-Inicio.dc.html` | W1 Inicio (web) |
| Cliente (web adaptable) | `W2-Solicitud.dc.html` | W2 Solicitar cotización · Comercial |
| Cliente (web adaptable) | `W3-Cita.dc.html` | W3 Agendar cita · Comercial |
| Cliente (web adaptable) | `W3b-Visita.dc.html` | W3b Agendar visita a domicilio · Comercial |
| Cliente (web adaptable) | `W4-Cotizacion.dc.html` | W4 Mi cotización · Comercial |
| Cliente (web adaptable) | `W5-Pagos.dc.html` | W5 Mis pagos · Comercial |
| Cliente (web adaptable) | `W6c-Solicitudes.dc.html` | W6c Mis pedidos: solicitudes y cotizaciones · Comercial |
| Cliente (web adaptable) | `W6a-EnCurso.dc.html` | W6a Mis pedidos: en curso · Comercial |
| Cliente (web adaptable) | `W6b-Anteriores.dc.html` | W6b Mis pedidos: anteriores · Historial |
| Cliente (web adaptable) | `W7-Entrega.dc.html` | W7 Aviso de entrega / Agendar retiro · Despacho |
| Cliente (web adaptable) | `W8-DanoOculto.dc.html` | W8 Daño oculto (V2) · Comercial |
| Cliente (web adaptable) | `W9-Reclamos.dc.html` | W9 Reclamos y su estado · Despacho |
| Cliente (web adaptable) | `W10-Perfil.dc.html` | W10 Mi perfil · Historial |
| Cliente (web adaptable) | `W11-Notificaciones.dc.html` | W11 Notificaciones (transversal) |
| Producción (celular) | `T1-Ordenes.dc.html` | T1 Órdenes del taller · Inventario |
| Producción (celular) | `T2-Orden.dc.html` | T2 Orden de trabajo · Inventario |
| Producción (celular) | `T3-Terminar.dc.html` | T3 Terminar y devolver sobrante · Inventario |
| Conductor (celular · PWA) | `D1-Ruta.dc.html` | D1 Hoja de ruta |
| Conductor (celular · PWA) | `D1b-Mapa.dc.html` | D1b Mapa de la ruta |
| Conductor (celular · PWA) | `D2-Carga.dc.html` | D2 Validar carga |
| Conductor (celular · PWA) | `D2b-Bloqueo.dc.html` | D2b Pedido bloqueado |
| Conductor (celular · PWA) | `D3-Recojo.dc.html` | D3 Recojo / recojo por reclamo |
| Conductor (celular · PWA) | `D4-Entrega.dc.html` | D4 Entrega / entrega por reclamo |
| Conductor (celular · PWA) | `D5-Cierre.dc.html` | D5 Cierre de salida |
| Administrador (escritorio) | `A1-Panel.dc.html` | A1 Panel principal |
| Administrador (escritorio) | `A21-Estadisticas.dc.html` | A21 Estadísticas del mes |
| Administrador (escritorio) | `A2-Agenda.dc.html` | A2 Agenda de citas · semana y día |
| Administrador (escritorio) | `A2b-AtenderCita.dc.html` | A2b Atender cita en el local · telas, medidas, cotización y respuesta |
| Administrador (escritorio) | `A2c-AgendarCita.dc.html` | A2c Agendar cita (solicitud en espera) · desde Solicitudes |
| Administrador (escritorio) | `A2d-AgendarNueva.dc.html` | A2d Agendar cita (solicitud nueva) · desde Solicitudes |
| Administrador (escritorio) | `A2e-AgendarVisita.dc.html` | A2e Agendar visita a domicilio · desde Solicitudes |
| Administrador (escritorio) | `A2f-NoAsistio.dc.html` | A2f Cliente no asistió · desde la Agenda |
| Administrador (escritorio) | `A2g-Reprogramar.dc.html` | A2g Reprogramar cita (administrador) · desde la Agenda |
| Administrador (escritorio) | `A3-Solicitudes.dc.html` | A3 Solicitudes + nueva solicitud |
| Administrador (escritorio) | `A4-Cotizaciones.dc.html` | A4 Cotizaciones · bandeja y por armar |
| Administrador (escritorio) | `A4-Cotizar.dc.html` | A4 Cotización (cambia según su estado) |
| Administrador (escritorio) | `A5-Pagos.dc.html` | A5 Pagos + registrar pago en el local |
| Administrador (escritorio) | `A6-Pedidos.dc.html` | A6 Pedidos · tarjetas con barra de 6 etapas (en el sistema, con datos reales desde `feature-pedidos`: 4 fases, decisiones P.7) |
| Administrador (escritorio) | `A6b-FichaPedido.dc.html` | A6b Ficha del pedido |
| Administrador (escritorio) | `A16-Plantillas.dc.html` | A16 Plantillas · lista, detalle y borrador |
| Administrador (escritorio) | `A16b-NuevaPlantilla.dc.html` | A16b Nueva plantilla · definir, ajustar, activar |
| Administrador (escritorio) | `A7-Planificar.dc.html` | A7 Planificar pedido |
| Administrador (escritorio) | `A8-Inventario.dc.html` | A8 Inventario + qué pedir |
| Administrador (escritorio) | `A9-Conteo.dc.html` | A9 Conteo del martes |
| Administrador (escritorio) | `A11-Evaluar.dc.html` | A11 Cerrar y evaluar orden |
| Administrador (escritorio) | `A15-Catalogo.dc.html` | A15 Catálogo de materiales y telas |
| Administrador (escritorio) | `A12-Historial.dc.html` | A12 Historial · búsqueda con filtros + digitalizar folders |
| Administrador (escritorio) | `A17-Clientes.dc.html` | A17 Clientes y expediente |
| Administrador (escritorio) | `A13-Salida.dc.html` | A13 Planificar salidas grupales |
| Administrador (escritorio) | `A18-Taller.dc.html` | A18 Taller: recepciones y retiros |
| Administrador (escritorio) | `A19-Reclamos.dc.html` | A19 Reclamos e incidencias |
| Administrador (escritorio) | `A14-Parametros.dc.html` | A14 Parámetros + respaldo |
| Administrador (escritorio) | `A20-Usuarios.dc.html` | A20 Usuarios, roles y auditoría |
