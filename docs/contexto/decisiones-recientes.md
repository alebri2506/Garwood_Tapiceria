# Decisiones recientes (oct–dic 2026)

Estas decisiones salieron de la revisión del prototipo con el asesor y el administrador del negocio. **Prevalecen** sobre `.claude/skills/garweb-contexto/SKILL.md` cuando hay diferencias.

**Orden de las secciones:** A–E y H–AJ son decisiones por tema, en orden de fecha (las de Alejandro, H en adelante, se agregaron después de E). F y G son pendientes y van al final. Cuando una sección posterior cambia una regla anterior, la anterior lo indica («reemplazado por …», «ver …»).

**Guía rápida por módulo:**

| Módulo | Secciones |
|---|---|
| Solicitud, agenda, atención y cotización | A, B, C, I, K, L, M, Y, Z |
| Seguridad, parámetros y Mi perfil | D, E (avisos: ver AA) |
| Inventario | H, Q.2–Q.8 |
| Pagos (pasarela Stripe) | J, O |
| Pedidos (máquina de estados, OT, materiales) | N, P, Q, S |
| Taller · app de Producción T1–T3 | R, S.8 |
| Despacho · recepciones A18 | U, V, AB |
| Despacho · salidas A13 y «No estaré» W7 | AC, AD |
| Despacho · app del repartidor D1–D5 | T, W, X, AD.2, AE, AF, AG, AH, AI, AJ |

## Estado del desarrollo (al 01/12)
- **Ramas:**
  - `master` llega hasta la **pasarela de pago** (commit `6a98a97`, 21/11).
  - **`feature-pedidos`** (commit `41dd42c`, 30/11, de Alejandro) agrega **Pedidos, Taller y Despacho**. Todavía **no está unido a `master`**.
  - Desde esa rama sale `feature-diseno-sanchez` (Jesús: interfaz y diseño).
- **Base de datos:** 40 migraciones y 50 tablas (`backend/prisma/schema.prisma`).
- **Pruebas:** 23 archivos de prueba (unos 248 casos). Al 15/11 eran 208 y todas pasaban. Después de `feature-pedidos` todavía no se vuelven a correr en el equipo de Jesús.
- Las 14 migraciones de `feature-pedidos` van del `20261122100000_pedido_estados` al `20261129120000_entrega`. Son estas:

  | Fecha | Migraciones |
  |---|---|
  | 22/11 | `pedido_estados`, `orden_trabajo` |
  | 23/11 | `taller`, `actividad_materiales` |
  | 25/11 | `pedido_sin_fecha`, `perdida_actividad` |
  | 26/11 | `merma_otra_razon` |
  | 27/11 | `recojo_resultado`, `recojo_fallido`, `foto_recojo`, `recepcion` |
  | 28/11 | `piezas` |
  | 29/11 | `salidas`, `entrega` |
- **Dependencia nueva:** `vite-plugin-pwa` en el frontend, para la app instalable del equipo. No hay variables de entorno nuevas.
- **Parámetros** (tabla `parametro`, visibles en A14):
  - **Nuevos:**
    - `recepcion.fotos_minimas` (1, AB.3);
    - `recojo.dias_anticipacion_min` (1, W.1);
    - `conductor.dias_historial` (7, X.3).
  - **Ya existían y ahora se usan:**
    - `pedido.plazo_dias` (14): solo como señal de demora, S.3;
    - `despacho.dias_aviso_terminado` (7, AC.1);
    - `entrega.horas_confirmar` (24, AD.1);
    - `taller.direccion` (T.8);
    - `taller.franja_manana` y `taller.franja_tarde` (AC.3).

1. **Programado de punta a punta (pantalla + servidor + base de datos):**
   - **Solicitudes:** W2 (cliente), registro por el Administrador y bandeja por etapas A3, descartar y vencer (CU-C01, C02).
   - **Agenda:** W3 cita y W3b visita con día y hora, A2 en modos ver, agendar, reprogramar y bloquear (con quitar
     bloqueo), inasistencias y recojos en la misma agenda (CU-C03, C04).
   - **Atención de la cita o visita:** A2b con telas, traslado, cotización y respuesta del cliente, generación del pedido
     y del recojo (CU-C05, C14 parcial).
   - **Cotización:** A4 armar con uno o varios muebles, transporte automático por calle y publicar (CU-C07, C08, C11);
     W6c y W4 el cliente revisa, rechaza o acepta con adelanto 0 % (CU-C09 parcial).
   - **Plantillas** A16 y **Máquinas** en A14 (CU-C06).
   - **Inventario:** stock, telas, reponer, movimientos, proveedores y conteo (A8, A9, A15 · CU-A01 catálogo, A03 compras
     sugeridas, A04 recepción con «Llegó», A06 retiros registrados por el Administrador, A09 stock y movimientos, A10 conteo).
   - **Seguridad y parámetros:** A14 parámetros con historial, A20 usuarios y registro de actividad, inicio de sesión con
     contraseña temporal, recuperación por correo (CU-S01, S02, S03, S04, S05, S06).
   - **Cliente:** W10 Mi perfil (CU-H02, lado del cliente) y W11 Notificaciones.
   - **Pagos (en `master`, 21/11):**
     - A5 del Administrador y W5 del cliente, con pago en línea por **Stripe Checkout** y pago manual por confirmar;
     - recibos (CU-C12 y C13 en parte);
     - ver N y O.
   - **Pedidos (`feature-pedidos`):**
     - el pedido nace en un solo lugar y tiene su **máquina de estados** (`domain/pedido.ts`) con historial;
     - A6 Pedidos por fases y A6b ficha (Materiales, Trabajo, Producción, Historial);
     - W6a «En curso» con el avance real;
     - la **orden de trabajo se emite sola**, se reserva el stock y se encarga la tela;
     - «Listo para producir» es automático;
     - no hay fecha para terminar, solo un contador de días;
     - CU-C14, C16, A02 y A05; ver P, Q y S.
   - **Taller · app de Producción T1–T3 (`feature-pedidos`):**
     - es una PWA «Garwood Equipo» con un solo ingreso, `/equipo/ingresar`;
     - iniciar, pausar con motivo y reanudar;
     - las actividades se marcan con horas reales y sus materiales;
     - al terminar se registra el sobrante o la merma de cada material y se exige al menos 1 foto final;
     - el Administrador lo ve todo en Notificaciones y en la ficha › Producción;
     - CU-A06, A07 y A08 en parte; ver R y S.8.
   - **Despacho (`feature-pedidos`):**
     - **A18 Recepciones** (`/admin/taller`): recibir el mueble con sus piezas y revisar si está «como se cotizó»; si no, queda detenido con fotos del daño (U, V y AB).
     - **A13 Salidas** (`/admin/salidas`): por entregar, programar la salida con día, conductor y horario, orden por cercanía, quitar o cancelar, y la marca de **prioridad** (AC).
     - **W7 «No estaré»**, en la ficha de Mis pedidos (AD.1).
     - **App del repartidor D1–D5** (`/conductor`): hoja de ruta, recojos con piezas y fotos, validar la carga, sacar un pedido de la ruta, **entrega sin firma** con foto y cobro «Por confirmar», cierre del día, mapa propio con OSRM y consulta de otros días (T, W, X y AD a AJ).
     - CU-D02 a D08 en parte.
   - **Plantillas › Piezas por tipo de mueble** (V).
2. **Solo pantalla, con datos de ejemplo (falta el servidor):** A1 Panel, A21 Estadísticas y W6b Mis pedidos anteriores.
   *Nota:* casi todas las APIs del frontend usan datos de ejemplo cuando no hay `VITE_API_URL`. Eso no significa que les
   falte el servidor.
3. **Todavía sin pantalla:** ~~W1 Inicio~~ (hecha el 06/12, ver BE), A12 Historial, A17 Clientes, A19 y W9 Reclamos, Términos y Privacidad.
   - En el router son `PendientePage`.
   - La ruta `/cliente/entrega` (W7) sigue pendiente; el «No estaré» vive en la ficha del pedido.
4. **Lo que falta:**
   - **Comercial:**
     - V2 por daño oculto, tanto en la recepción (AB.4) como en producción (A07);
     - renovar una cotización vencida (CU-C10);
     - comprobante final, PDF y «Cerrado» con saldo 0 (CU-C13);
     - cancelar un pedido (CU-C15).
   - **Producción:**
     - evaluación cotizado vs ejecutado (A8 y A11 · CU-A08);
     - «Pedir más tela» para un pedido (F).
   - **Despacho:**
     - reprogramar un recojo fallido;
     - «Entregar en el taller» (retiro con cobro del saldo);
     - recordatorio de la entrega el día anterior (tarea programada);
     - funcionamiento **sin señal** con cola de sincronización (CU-D03 a D07);
     - paradas por reclamo;
     - feriados.
   - **Historial y Reclamos:** todo el módulo.
5. **Cambios frente a la tesis y el prototipo que hay que confirmar con el asesor:**
   - sin «fecha objetivo» del pedido (S.6);
   - sin pantalla A7 Planificar (Q.6);
   - merma simplificada y la tela no se registra en el taller (S.8);
   - piezas por tipo de mueble en vez de pieza por pieza (T.3 y V);
   - **entrega sin firma** (AD.2, que cambia el CU-D06);
   - sin navegación de Google Maps en la app del repartidor (AF);
   - el cliente ya no puede apagar avisos (AA).

## A. Solicitud de cotización del cliente (W2)

1. **Tipo de mueble:**
   - **12 tipos** de interiores (sofá de 2 y 3 cuerpos, seccional, loveseat, sillón, silla de comedor, cabecera, puff, banca, etc.); eran 13, pero el 13/11 se dejó de ofrecer «Otro mueble de interior» (no se borró: las solicitudes antiguas lo conservan);
   - "Sillón reclinable" **se eliminó** porque es lo mismo que "Sillón";
   - el dibujo del mueble cambia según el tipo elegido.
2. **Servicios:** retapizado completo · retapizado + espuma · solo espuma · reparación de estructura · fabricación a medida.
   - **Acabado** (liso, capitoneado, con canales) **solo** aparece en fabricación a medida.
   - **Medidas:** opcionales, salvo en fabricación a medida, donde son obligatorias.
3. **Fotos/videos:** mínimo 1 foto; videos de hasta 1 minuto.
4. **Yardas:** el cliente **no** indica cuántas yardas necesita; las calcula el taller.
5. **Varios muebles en una sola solicitud/cotización:** botón «+ Agregar otro mueble» y "¿Cuántos iguales?". Si son varios, se pregunta "¿La misma tela para todos?".
6. **Cómo elige la tela (paso 2)**, 5 opciones:

   | Opción | Qué pasa |
   |---|---|
   | **La traigo yo** | El taller mide la tela y avisa si no alcanza. |
   | **Ver telas en línea** | Elige del catálogo, con foto y código Pattern/color. |
   | **Ver en el local** | Pide **cita** en el local (W3). |
   | **Visita a domicilio** | Pide **visita** (W3b). Es una **cortesía, sin costo**. |
   | **No lleva tela** | Solo aparece con "solo espuma" o "reparación de estructura", y se marca sola. |

   - La **muestra de tela enviada a domicilio se eliminó** (antes: "Quiero tocar la tela"). Quien quiere tocar la tela usa *Ver en el local* o *Visita a domicilio*.
   - **"Una tela para todo"** permite elegir **solo una** tela.
   - **"Distintas telas por partes"** permite una tela por cada parte del mueble (asiento, respaldo, brazos…).
   - **"¿Qué tela busca?"** es un campo de texto libre (en local y visita). Ya no hay chips de idea de tela. *Por confirmar si es obligatorio u opcional: la última versión del prototipo lo dejó obligatorio.*
7. **Traslado (paso 3, solo si no hay cita ni visita):**
   - **Delivery** (recojo y entrega, un solo costo según distancia y tamaño) o **Lo llevo y lo recojo yo**.
   - En fabricación a medida: "¿Cómo recibe su mueble nuevo?", con entrega a domicilio o retiro en el taller, sin fecha de recojo.
   - **Recojo con Delivery · cambiado el 13/11 (reemplaza el recojo por hora del 11/11):**
     - **Al pedir la cotización (W2)** el cliente **no elige** día ni hora: solo deja la **dirección de recojo y entrega**.
     - **Lo elige el propio cliente cuando se confirma su pago** (cotización aceptada y adelanto confirmado, o adelanto 0 %:
       nace el pedido, CU-C14). Le llega el aviso y elige el día y la hora con la **misma grilla de antes, ligada a la agenda**
       (horas de 1 hora en las franjas del taller, «Ocup.» si chocan con algo o están bloqueadas). Recién ahí **ocupa la agenda**.
     - **Por qué:** el recojo solo puede hacerse cuando hay compromiso. Elegirlo al pedir la cotización permitía pedir imposibles
       (p. ej. a las 8 p. m. para mañana temprano, sin que el taller haya revisado nada) y **bloqueaba la agenda** por semanas
       aunque la cotización nunca se aceptara.
     - En W2 se quitaron la reserva, el índice único y la cuadrícula de horas; la grilla vuelve en el paso posterior al pago, que
       se construye con los backends de Cotizaciones y Pagos. Las solicitudes anteriores conservan su fecha preferida solo para mostrarla.
     - *Actualizado el 15/11:* la grilla del recojo ya volvió. Se usa al generarse el pedido en la atención (A2b, ver L.2.6)
       y cuando el cliente acepta desde su cuenta con adelanto 0 % (W4, ver M.5). El recojo **sí ocupa la agenda** del
       Administrador: es una sola agenda sin cruces (ver L.2.9), con `recojo.duracion_min` (1 h) y hasta
       `recojo.dias_anticipacion_max` días.
   - Con **«Lo llevo y lo recojo yo»** no se pide día ni franja.
8. **Con "Ver en el local" o "Visita a domicilio" la solicitud tiene 3 pasos** (Mueble y fotos → Tela → Cita/Visita). No hay paso de traslado: se define en la cita.
9. **Navegación del asistente:**
   - los pasos ya hechos (✓) se pueden tocar para volver; no se puede saltar hacia adelante;
   - el botón **Atrás** está en todos los pasos (en el paso 1 vuelve a Mis pedidos);
   - desde W3/W3b, «← Atrás: volver a Tela».

## B. Cita en el local (W3) y visita a domicilio (W3b) del cliente

1. **Cita:** turnos de 30 min.
2. **Visita · cambiado el 13/11 con el diseño W3b:** el cliente elige el **día y la hora** (ya no solo la franja).
   - Dura **1 hora** (`visita.duracion_min` = 60); de lunes a sábado, sin domingos ni feriados, desde mañana.
     *Actualizado el 15/11 (ver L.2.9):* la visita **empieza cada 30 min**, en las mismas horas de la Agenda (9:30, 10:00,
     10:30, 11:00 · 15:00, 15:30, 16:00), y solo se ofrece si la hora entera cabe antes del almuerzo o del cierre. Antes
     empezaba solo a las 9:00, 10:00, 11:00, 15:00 y 16:00.
   - **Ligada a la agenda del administrador (A2):** la hora sale **«Ocup.»** si choca con una cita en el local, otra visita o un
     bloqueo; al confirmar, **ocupa esa hora** en la agenda. Ya no rige «una visita por franja»: puede haber varias en la mañana si
     no se cruzan.
   - En la misma pantalla, arriba de la grilla: **la dirección de la visita** (guardada u otra nueva, con mapa).
   - El administrador llega **a la hora elegida** (± 15 min por el tráfico). La visita dura aprox. 1 hora y no tiene costo.
   - Las visitas anteriores que solo guardaron la franja se siguen mostrando así y ocupan toda su franja.
3. **Pantalla de confirmación:** fecha, hora o franja, dirección, etiquetas ("Sin costo", duración) y "Cómo será su visita/cita". Son 3 pasos **informativos, sin estados**.
   - Lista "Tenga listo".
   - Reprogramar / Cancelar en un bloque aparte.
   - **No** hay "añadir al calendario" ni aviso de "salimos del taller".
4. **Estados de la visita/cita y quién los cambia:**
   - **Programada:** la pone el cliente al confirmar.
   - **En atención** *(nuevo, 15/11 · ver L.2.10)*: el administrador, al tocar «Empezar» en A2b. La solicitud también queda «En atención».
   - **Atendida:** cuando se registra la respuesta del cliente (se publica la cotización); la solicitud pasa a «Cotizada».
   - **No lo encontramos / No asistió:** el administrador, desde la Agenda.
   - **Cancelada:** el cliente.
5. **Inasistencia:** el cliente puede reprogramar **una sola vez**; si falta otra vez, la solicitud **vence**.

## C. Administrador

1. **Nueva solicitud registrada por el administrador (A3)** (cliente que llamó, escribió o vino):
   - Tela = *Ver en el local* o *Visita* → **no** hay pantalla "Revisar y registrar"; el botón es **«Registrar y elegir turno»** y abre la Agenda en modo agendar.
   - Medio **En persona** + "La elige ahora": botones «Atenderlo ahora» (A2b) o «Guardarle un turno para otro día» (Agenda). En persona se ocultan "Telas en línea" y "¿Qué tela busca?".
   - Con cita o visita se salta el paso Traslado.
2. **Agenda de citas:** ver `agenda.md`.
3. **Atender cita (A2b):**
   - la misma guía sirve para el local y para la **visita a domicilio** (en la tablet);
   - *Actualizado el 15/11 (ver L.2.7 y L.2.10):* ya no existe «Guardar y terminar en el taller». Si se sale antes de
     publicar, la atención queda **«En atención»** y se retoma con **«Continuar la atención»** desde la Agenda o desde A3,
     en el primer paso que falta (telas → traslado → cotización).
4. **Cotización (A4):**
   - **sin pestañas**: la pantalla cambia según el estado (borrador / publicada / vencida / V2);
   - una cotización puede tener **varios muebles**, con un total por mueble y un total general;
   - **transporte = distancia + tamaño de carga**; tarifas provisionales: chica $15, mediana $30, grande $45 (en Parámetros);
   - "¿Qué le envía al cliente?": Cotización final o Presupuesto estimado.
5. **Cliente W4:** se **eliminó** «Quiero cambiar de tela». Si quiere otra tela, la rechaza con motivo o el administrador usa «Cambiar tela», que genera V2.
6. **Compras:** **A10 Compras se eliminó**. Su función pasó a **Inventario (A8) → pestaña "Qué pedir"** (Para pedir con «Lo pedí» · Por llegar con «Llegó», que suma al stock).
7. **Panel (A1):** panel **operacional**, solo "lo que pasa hoy" para decidir ahora: atención ahora (p. ej. recojos de hoy que siguen sin hacerse, pedidos atrasados), contadores, agenda del día, salidas, taller, material que se acaba con los pedidos que lo esperan, pagos por confirmar.
   - **No** muestra parámetros ni valores fijos (p. ej. "tiempo para cotizar un pedido grande") ni resultados del mes; solo un enlace «¿Cómo va el mes?» a Estadísticas.
   - **Estadísticas (A21)** van aparte y son mensuales: ventas, cobros y margen **comparados con el mes anterior y con el mismo mes del año anterior** (si aún no hay datos de ese año, se indica), formas de pago en porcentaje y lo que más se vende.
   - Los indicadores de la tesis (valor inicial y meta) **no** se muestran en las pantallas.
   - *Decidido con el asesor (clase del 04/11): "el dashboard operacional es para que el paciente no se muera; lo mensual es estadística".*
8. **Solicitudes y cotizaciones (A3 · diseño del 11/11):** el menú tiene **una sola opción**, «Solicitudes y cotizaciones»; la lista de A4 Cotizaciones se eliminó (A4 queda solo como la pantalla de una cotización).
   - Cada solicitud avanza por **4 etapas**, una por pestaña: **Cita / visita** (En espera de cita / de visita) → **Por cotizar** (Nueva, Atendida) → **Esperando al cliente** (Esperando respuesta, Aceptada · falta adelanto) → **Cerradas** (Aceptada → pedido, Rechazada, Vencida, Descartada).
   - Arriba: indicadores Por cotizar, Esperando al cliente y Aceptadas; filtro por **fecha de solicitud** (Todas, Hoy, Últimos 7 días, Este mes, Rango).
   - La ficha tiene **un solo botón** con lo que toca hacer (Ver cita, Ir a la cita, Ver visita, Armar cotización, Ver cotización…).
   - La etapa no se guarda: se calcula del estado. *Actualizado el 15/11:* con el backend de A4, W4 y la atención (K, L, M), las cotizaciones ya pasan por «Esperando al cliente» y por «Cerradas» (Rechazada, Aceptada → pedido). Una solicitud **En atención** se ve en la etapa «Cita / visita».
9. **Agenda · quitar un bloqueo (11/11):** al tocar un horario bloqueado se ve en «Configurar agenda» con el botón «Quitar». El bloqueo **no se borra**: queda anulado con quién y cuándo, y el turno vuelve a estar libre.
10. **Mis pedidos del cliente (W6c):** cada tarjeta muestra su estado y "qué le toca" al cliente. La visita a domicilio tiene sus estados (Visita programada / No lo encontramos / Preparando cotización).

## D. Seguridad y parámetros (A20, A14 · decidido el 10/11)

### D.1 Usuarios y roles (CU-S03, S04)
1. **Rol "Producción":** en pantalla se muestra **"Producción"** (incluye tapiceros y costureras, como en A20). En la base el rol sigue llamándose `Tapicero`; solo cambia la etiqueta visible.
2. **Correo y nombre** (cambiado por el equipo el 10/11):
   - el personal se registra con **nombres y apellidos** y **correo**, ambos obligatorios para todos los roles;
   - **no hay un nombre de usuario aparte** (como "pedro.taller"), porque se podía confundir: la persona **entra con su correo**, igual que los clientes; por dentro, el nombre de usuario de la cuenta es el mismo correo;
   - con correo, todo el personal puede usar "¿Olvidó su contraseña?"; el Administrador igual puede generarle una contraseña temporal nueva;
   - las cuentas de prueba del seed (`admin`, `tapicero`, `conductor`) siguen entrando con ese usuario o con su correo.
3. **Contraseña temporal:**
   - el sistema la genera y se le **muestra una sola vez al Administrador**, que la entrega en persona (no se envía por correo);
   - no vence;
   - el usuario **debe cambiarla en su primer ingreso**, en una pantalla nueva con el estilo de G1.
4. **Editar un usuario:**
   - se puede cambiar **nombres y apellidos, rol, dispositivo y correo**; el correo no se puede dejar vacío;
   - si se cambia el correo, la persona entra con el nuevo y el anterior deja de servir; el historial se conserva (la bitácora guarda a la persona, no su correo);
   - el Administrador puede generarle una contraseña temporal nueva.
5. **Protecciones:** nadie puede desactivarse a sí mismo, y siempre debe quedar **al menos un Administrador activo**.
6. **Desactivar o cambiar de rol:** el acceso se corta cuando vence el token de acceso (`JWT_ACCESS_MINUTOS` = 15 min). Al renovar la sesión se compara `version_sesion`, que sube al desactivar, cambiar el rol o cambiar la contraseña.
7. **Dispositivo:** lista fija **Computadora · Celular · Tablet**, solo informativa.
8. **Último acceso:** se calcula desde la bitácora (último inicio de sesión); no se guarda aparte.
9. **Roles fijos, sin pestaña "Roles y permisos"** (equipo, 10/11): los roles (Administrador, Producción, Conductor, Cliente) y lo que puede hacer cada uno son fijos según la tesis y se validan en el backend (RG-07). No se configuran ni se muestran en una pestaña aparte: A20 queda con **Usuarios** y **Registro de actividad**, y el Administrador solo elige el rol de cada persona.

### D.2 Auditoría (CU-S06)
1. **Exportar:** en **CSV**. Período por defecto: **últimos 30 días**.
2. **Qué se registra:** cerrar sesión también va a la bitácora.
3. **Protección:** la bitácora **no se puede editar ni borrar**; la base de datos lo impide.
4. **Filtros del registro de actividad** (equipo, 10/11): en lugar de una lista con cada usuario (no sirve con decenas de clientes):
   - **Quién:** todos · Personal del taller · Clientes · Sistema;
   - **Módulo** y **Período** (últimos 30 días, 7 días, hoy o fechas elegidas);
   - **buscador** por nombre, correo, solicitud o acción, para encontrar a una persona concreta;
   - la columna Usuario muestra el **nombre** y, debajo, el correo.

### D.3 Parámetros (CU-S05, A14)
1. **Qué se muestra en A14:**
   - **todos** los parámetros de negocio que el Administrador puede cambiar, agrupados;
   - además de los grupos del prototipo, se agregan **"Seguridad"** (intentos fallidos, minutos de bloqueo, duración del enlace de recuperación) y los de agenda (horario, duración del turno, franjas);
   - los valores técnicos (JWT, claves, URLs) siguen en `.env` y no aparecen en pantalla.
2. **Parámetros de módulos aún no construidos** (vigencia, adelanto, margen, tarifas, transporte…): se cargan con los valores del prototipo, marcados en su ayuda como **"Provisional: por confirmar con el dueño"**.
3. **No entran en este desarrollo:**
   - unidades de medida → con **Almacén**;
   - métodos de pago → con **Pagos**;
   - respaldo → solo informativo por ahora (Supabase ya hace copias).
4. **Rangos:**
   - adelanto **0–50 %**;
   - margen **0–200 %**;
   - vigencia de la cotización **1–90 días**;
   - plazos y tarifas **no negativos**;
   - porcentajes **≤ 100**.

   Los límites se guardan en las columnas `minimo` y `maximo` de `parametro`, para poder ajustarlos sin tocar el código.
5. **Cambiar el horario o las franjas con citas ya agendadas fuera del nuevo horario:** **no se bloquea**. Se guarda y se muestra un aviso con la lista de citas afectadas para que el Administrador las reprograme; las citas existentes se mantienen.
6. **Solo hacia adelante:** lo existente (citas, solicitudes y, luego, cotizaciones) conserva los valores con que se creó; el cambio aplica solo a lo nuevo. Cada cambio queda en `parametro_historial` y en la bitácora.

## E. Mi perfil del cliente (W10 · decidido el 10/11)
Solo el lado del cliente; la ficha que ve el Administrador (A17) se hace más adelante.

### E.1 Datos
1. **Persona o empresa:** se muestra, pero **no se cambia** desde el perfil; si el cliente lo necesita, lo pide al taller.
2. **Empresa:**
   - el **EIN** se muestra sin poder cambiarlo;
   - se pueden editar el nombre de la empresa, la persona de contacto, el cargo y el teléfono.
3. **Nombre:** dos campos, **Nombres** y **Apellidos**, igual que en el registro (G1).
4. **Correo** (con él entra a GARWEB). El cliente puede cambiarlo:
   - se le pide su **contraseña actual**;
   - se envía un **enlace de confirmación al correo nuevo**, y el cambio **solo se aplica cuando lo confirma** (un error de tipeo no lo deja sin acceso);
   - se avisa al **correo anterior** que se pidió el cambio;
   - mientras no confirme, sigue entrando con el correo de siempre.

### E.2 Direcciones de entrega
1. **Agregar:** con etiqueta (Casa, Oficina…) y Google Maps. La primera dirección guardada queda como **principal**.
2. **Quitar:** sí, pero **se oculta, no se borra**; las solicitudes que la usaron la conservan.
3. **Editar:** no. Si la dirección cambió, se agrega otra.
4. **Principal:**
   - se propone al pedir delivery en W2 y en el despacho;
   - si se quita la principal, la siguiente pasa a ser principal;
   - mientras tenga direcciones, siempre hay **una sola** principal.

### E.3 Avisos
> **Reemplazado por AA (28/11):** ya no existe «Avisos por correo» en Mi perfil ni la casilla al registrarse. El cliente
> recibe **todos** los avisos por correo y en la campana. Lo de abajo queda como historial de la decisión.

1. **Obligatorios** (siempre llegan por correo y a la campana; no se pueden apagar):
   - **citas y visitas**: programada, reprogramada, inasistencia y sus recordatorios;
   - solicitud **vencida** y **descartada**;
   - cuando existan: recojo, entrega, retiro en el taller y daño oculto (V2).
2. **Informativos por correo** (el cliente puede apagarlos):
   - "Recibimos su solicitud" y "Recibimos sus fotos";
   - luego, el avance del pedido, la cotización y los pagos;
   - es la preferencia que ya se elige al registrarse ("Quiero recibir avisos de mis pedidos por correo").
3. **Bloque en W10, simplificado por el equipo el 10/11.** El bloque del prototipo se veía recargado; queda solo:
   - el título **"Avisos por correo"**;
   - un interruptor: **"Avance de mis pedidos, cotizaciones y pagos"** (los informativos);
   - la línea *"Los avisos de citas, recojos y entregas siempre le llegan."*;
   - el enlace **"Ver mis notificaciones"**.

   Ya **no se muestran** la lista de obligatorios con candado, el texto sobre el conductor ni el interruptor "Recordatorios y novedades del taller". Como hoy no se envían promociones, ese interruptor no hacía nada. La columna `acepta_novedades` queda en la base, apagada y sin uso, por si más adelante hay promociones (entonces se vuelve a mostrar).
4. **Campana:** dentro de GARWEB (W11) el cliente **siempre ve todos** sus avisos; el interruptor solo afecta al correo.

### E.4 Seguridad
1. **Cambiar contraseña:** en una **pantalla aparte con el estilo de G1**:
   - pide la contraseña actual;
   - cierra las sesiones en otros equipos (`version_sesion`);
   - avisa por correo y en la campana: "Su contraseña cambió".
2. **Último ingreso:** solo fecha y hora ("Último ingreso: hoy 09:12"), sacado de la bitácora. Es el ingreso anterior al actual.
3. **Desactivar la cuenta:** no está en W10; lo hará el Administrador en A17 (H02).

## H. Almacén e Inventario y Parámetros (diseño del 12/11)

### H.1 Solicitud y pedido son entidades distintas (CU-C14)
1. **Solicitud** (`SOL-0000`): lo que pide el cliente; puede terminar sin pedido (descartada, vencida, rechazada).
2. **Pedido** (`PED-0000`, código propio): nace cuando se acepta la cotización y se paga el adelanto (o el adelanto es 0 %).
   Tabla `pedido` enlazada a su solicitud de origen; la cotización congelada se enlaza cuando exista su backend.
3. Inventario, taller, pagos y despacho trabajan sobre el **pedido** (`pedido_id`), no sobre la solicitud.
4. En A3, una solicitud que ya tiene pedido queda en **Cerradas · «Aceptada → pedido PED-…»** (se calcula, no se guarda).
5. Por ahora los pedidos son **datos de prueba** (seed `seed-inventario.ts`); A6 Pedidos sigue con datos de ejemplo.

### H.2 Inventario: cinco pestañas y el conteo
1. **Stock (A15):** en el estante, reservado, **disponible = en el estante − reservado**, mínimo, «alcanza para» y estado
   (OK · Bajo el mínimo · Falta para un pedido · Pedido). Nada de esto se guarda: se calcula de reservas, compras y movimientos.
2. **Telas (A15b):** muestrario digital **sin cantidades**. Descontinuar = `activo` en falso (no se borra). «Mostrar al cliente en
   Telas en línea» (`en_web`): el cliente en W2 solo ve las telas activas y en la web; el Administrador ve todas.
3. **Reponer (A8):** telas para encargar (tras el adelanto) · materiales por proveedor con **cantidad sugerida =
   consumo × `inventario.semanas_compra` − disponible − lo que ya viene, nunca menos de lo que falta para el mínimo** · por llegar.
   GARWEB no le escribe al proveedor: «Marcar como pedido» y «Llegó» solo lo anotan. «Llegó» suma todo lo pedido; si llegó
   menos, se corrige en Movimientos («Llegó menos de lo pedido»). La tela llega asignada a su pedido y **no entra al stock**.
4. **Movimientos (A8c):** kardex con saldo. «Corregir stock» exige motivo; «Retiro para un pedido» y «Sobró de un pedido»
   exigen un pedido en proceso. Nunca sale más de lo que hay en el estante.
5. **Proveedores (A8p):** nombre, teléfono o WhatsApp, días que tarda (desde–hasta) y si vende materiales de stock o telas.
6. **Conteo (A9):** a ciegas (la lista no muestra lo que dice el sistema); cada diferencia se ajusta con motivo y lo que
   coincide queda como constancia «Conteo de inventario · coincide».
7. **Consumo promedio:** retiros − devoluciones de pedidos de las últimas `inventario.semanas_promedio` semanas (parámetro
   interno, 4) ÷ semanas.
8. **Unidad de cada material:** se elige al registrarlo y no se cambia una vez que tiene movimientos.
9. **En esta entrega solo el Administrador** registra movimientos; los retiros y devoluciones del taller (T2/T3) se agregan con
   la app del taller (la API ya descuenta la reserva al retirar para un pedido).

### H.3 Parámetros (A14)
1. **Unidades de la solicitud y la cotización:** telas (yarda/metro) y medidas del mueble (pulgada/centímetro). **Solo cambia
   cómo se muestra**: lo guardado sigue en yardas y pulgadas (1 yd = 0.914 m · 1 in = 2.54 cm). Tipo de parámetro nuevo «opción».
2. Se agregan «Compra sugerida · semanas de consumo» (2) y «Plazo estándar para terminar un pedido» (14 días).
3. Salen de la pantalla (no se borran, quedan sin grupo): «Aviso de precio por revisar» y «Horas extra por tela difícil».

## I. Plantillas de cotización (A16 · CU-C06 · 14/11)
1. **Una plantilla por tipo de mueble + servicio** (matriz de 12 × 5). Cada una tiene **actividades** (horas persona, máquina
   opcional y horas de máquina) y cada actividad sus **materiales** con cantidad.
2. **Versionadas:** «Guardar cambios» crea una **versión nueva** y la anterior queda inactiva (no se borra). Las cotizaciones
   nuevas usan la vigente; las ya armadas conservan la suya. Si no cambió nada, no se crea versión. Solo puede haber una versión
   activa por combinación; si otra persona guardó antes, se avisa y se recarga.
3. **Precio sugerido = (materiales + mano de obra + maquinaria + costos fijos) × (1 + margen)**, redondeado al dólar, sin transporte:
   - mano de obra = horas persona × `tarifa.hora_persona`;
   - maquinaria = horas de máquina × la **tarifa por hora de cada máquina** (tabla `maquina`, RG-04);
   - materiales = cantidad × **precio de hoy** del material en el Inventario;
   - la **tela no va en la plantilla** (decisión del 14/11): los materiales son solo los de stock del Inventario. La tela la
     elige el cliente y se agrega en la cotización con su precio real (o 0 si la trae). Por eso el precio sugerido de la
     plantilla es **sin tela**. El parámetro `tarifa.tela_referencia` dejó de usarse y quedó oculto en Parámetros;
   - costos fijos = `tarifa.costos_fijos_pedido` (una vez, si tiene actividades); margen = `cotizacion.margen_pct`.
4. **Validaciones:** al menos una actividad con horas; sin máquina no lleva horas de máquina; las máquinas y los materiales deben
   estar activos (los materiales son los de stock del Inventario; las telas del muestrario no van en plantillas); sin materiales
   repetidos en una actividad.
5. **Máquinas:** se cargan con el seed (Mesa de corte $4/h, Máquina de coser industrial $6/h, Cortadora de espuma $8/h,
   Engrapadora neumática $5/h · provisionales, por confirmar con el dueño). **Se administran en Parámetros › Máquinas**
   (agregado propio del 14/11, el diseño no lo traía; por revisar con Jesús): agregar, cambiar nombre o tarifa, desactivar y
   reactivar. No se borran (RG-03). Cada cambio va a la bitácora y aparece en el «Historial de cambios» de A14 (RG-02). Se guardan
   fila por fila, no con «Guardar cambios». Cambiar una tarifa actualiza al instante el precio sugerido de las plantillas que la
   usan. Una máquina desactivada ya no se ofrece al armar plantillas; las que ya la tienen la muestran «(desactivada)» con su
   tarifa, y al guardarlas otra vez hay que elegir otra máquina.
6. **«Usada en N cotizaciones»** muestra 0 hasta que exista el backend de Cotizaciones (A4).

## J. Pagos (A5 y W5 · diseño del 14/11 · solo frontend por ahora)
1. **Pago en línea con pasarela** (cambia CU-C12, que decía «sin pasarela en línea»): el cliente puede pagar con **tarjeta**
   (se confirma al instante) o **cuenta bancaria ACH** (queda «En proceso» 2 a 3 días hábiles y se confirma sola). GARWEB nunca
   ve ni guarda datos de tarjetas ni cuentas: los maneja la pasarela. Pasarela: **Stripe** (21/11, ver J.5).
2. **Otras formas:** Zelle (sube la captura; obligatoria), cheque (foto opcional) y efectivo (solo en persona). Zelle y cheque
   quedan «Por confirmar» hasta que el taller los revise.
3. **A5 Pagos** tiene 3 pestañas: **Por confirmar** (cobros que el conductor registró en la entrega; el Administrador confirma
   cuando recibe el dinero, o rechaza con motivo), **Confirmados** (pasarela y manuales, con filtro; los manuales se anulan con
   motivo, los de pasarela no) y **Saldos pendientes** (saldo = total − pagos confirmados; un pedido con un cobro por confirmar no
   se repite aquí).
4. **Registrar pago manual** (efectivo, cheque, Zelle, transferencia, tarjeta con el terminal): queda confirmado al guardar y
   emite el recibo. El monto no puede pasar de lo que debe el pedido.
5. ~~Por aclarar: los pagos por Zelle o cheque que el cliente informa en W5 no aparecen en A5.~~ Resuelto el 21/11 (O.2):
   van a **A5 · Por confirmar**, junto con los cobros del conductor.

5. **Pago del adelanto en línea con Stripe (21/11 · implementado en W4, modo de prueba):** «Aceptar y pagar el adelanto»
   abre **Stripe Checkout** (página segura de Stripe; GARWEB no ve ni guarda datos de tarjeta) por el adelanto de la
   cotización. Al aprobarse el cobro (al volver el cliente, que consulta la sesión, o por el aviso firmado de Stripe en
   `/api/pagos/stripe/aviso`, lo que llegue primero) la cotización queda **Aceptada**, se registra el pago **Confirmado**
   (`origen = pasarela`, `metodo = tarjeta`, `referencia` = id del cobro, única: nunca se registra dos veces) y se genera
   el pedido; luego el cliente elige el recojo. Solo tarjeta por ahora (ACH y el saldo en W5, después). Claves solo en
   `backend/.env` (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`); las pruebas usan una pasarela falsa.

## K. Armar cotización con uno o varios muebles (A4 · diseño del 14/11 · backend del 14/11)
1. Una cotización reúne **todos los muebles de la solicitud**. Cada mueble tiene su plantilla, su tela y yardas, sus fotos,
   sus actividades y su **precio propuesto**; el total se suma solo.
2. El **transporte se cobra una sola vez**: distancia + tamaño de la carga de todos los muebles juntos (se recogen y
   entregan en el mismo viaje).
3. Las telas a comprar se juntan por tela (p. ej. sofá y otomán con la misma tela suman sus yardas).
4. Para publicar, el Administrador tiene que **revisar el precio de cada mueble** («Revisado» / «Por revisar»).
5. El adelanto sugerido (40 %) se calcula sobre el total con transporte y se puede cambiar solo para ese pedido.
6. **Transporte automático, como una app de taxi** (confirmado con Alejandro): millas **por calle** desde el taller
   (parámetro `taller.direccion`: 469 South Avenue E B, Westfield, NJ 07090) hasta la dirección del cliente × 2 viajes ×
   `transporte.por_milla` + la carga. Las direcciones se ubican con OpenStreetMap (Nominatim) y la ruta con OSRM; para
   ubicarlas se quita el local, la suite o el departamento («E B», «Apt 4B»). Si no se puede calcular, se ingresa a mano
   con motivo (queda registrado). Sin delivery, el transporte es $0.
7. **Carga:** cada tipo de mueble tiene su tamaño (chica, mediana o grande) en **Parámetros › Tamaño de carga por tipo de
   mueble**; la tarifa de cada tamaño está en «Tarifas». Con varios muebles **se suman** (cada uno ocupa su lugar en el
   camión). La cantidad de un mueble («2 × sofá») no multiplica la carga (por confirmar con el dueño).
8. **Tela de cada mueble** (confirmado con Alejandro): la trae el cliente → «Lo brinda el cliente» ($0); la eligió en línea →
   esa tela (con «misma tela para todos», la del primer mueble); el taller **solo escribe las yardas**, porque mide. Si es de
   cita o visita, la tela todavía no existe y no se puede publicar (hasta que la atención de la cita tenga backend).
   Servicios sin tela (espuma, estructura) no llevan tela. Una tela sin precio en Inventario no deja publicar.
9. **Adelanto** (CU-C11): una sola línea «Adelanto: $X · N % del total» con «Cambiar»; al cambiarlo se ve el porcentaje que
   resulta, el máximo (`pago.adelanto_sin_historial_pct` → máximo 50 %) y «Volver al sugerido». Sugerido: 40 % sin pedidos
   cerrados, 0 % con al menos uno. Se quitó «Tela bajo pedido» de Condiciones (repetía la revisión).
10. **Observaciones para el cliente:** opcionales y vacías por defecto, solo para lo particular del trabajo. Las reglas
    generales («la tela se pide al pagar el adelanto…», «si encontramos algo distinto, recotización…») las ve siempre el
    cliente como texto fijo de la cotización.
11. **Costos fijos por pedido:** se cargan una sola vez, al precio sugerido del primer mueble.
11b. **Cantidad del mueble (15/11):** las actividades de la plantilla son **por unidad**; con «2 × sofá» las horas, la
    maquinaria y los materiales se multiplican por 2. Las yardas de tela las escribe el taller para toda la línea (no se
    multiplican) y los costos fijos siguen una sola vez. El **precio propuesto empieza igual al sugerido** (RG-01) y lo
    sigue mientras el Administrador no escriba otro; «Volver al sugerido» lo devuelve. Con varios muebles el panel
    muestra «Precio de este mueble» y el total de la cotización con el transporte (una sola vez).
12. **Guardar y publicar:** «Guardar borrador» guarda lo armado (COT-0000) sin crear filas que luego haya que borrar
    (RG-03). «Publicar y avisar al cliente» revisa todo, congela los precios de ese momento, fija la vigencia
    (`cotizacion.vigencia_dias`), pasa la solicitud a «Cotizada» y avisa al cliente por notificación y correo. Ya
    publicada no se edita. Falta: la vista del cliente (W4), registrar su respuesta, la V2 y renovar (siguen de ejemplo).

## L. Atender la visita a domicilio: el recojo al final (A2b · diseño del 14/11, ajustado el 14/11 · con backend desde el 15/11)
1. En «Traslado» ya no se pide fecha de recojo (como A.7): solo delivery o lo lleva el cliente, y la dirección.
2. Si el cliente acepta y el **pedido se genera en la visita** (pagó el adelanto, o su adelanto es 0 % porque tiene pedidos
   cerrados) y eligió delivery, el último paso es **«¿Cuándo recogemos el sofá?»**
   (antes repetía «¿Cómo llega el sofá al taller?», la pregunta del paso Traslado):
   - **Agendar el recojo:** eligen juntos día y hora en la grilla de la agenda del camión (lun–sáb, franjas del taller).
     El recojo ocupa `recojo.duracion_min` (1 h), no «20 minutos» como decía el diseño.
   - **Me lo llevo ahora** (solo en la visita a domicilio; en una cita en el local el mueble no está): un solo botón,
     «Registrar recojo y llevármelo». **Sin piezas, fotos ni firma** (decisión de Alejandro, 14/11: agiliza la visita y no
     agrega funciones): las fotos ya se tomaron en el paso 1 y las piezas y fotos de llegada las registra la recepción del
     taller (A18). Es la opción que prefiere el dueño cuando todo sale bien: cerrar todo en la visita.
   - No hay opción «Que lo elija ella» (decisión de Alejandro, 14/11): con el cliente presente, el recojo se agenda ahí o se
     lleva en la visita. En una cita en el local solo queda «Agendar el recojo» (sin selector de opciones).
3. Llevárselo en la visita **no crea un estado nuevo**: el pedido sigue «Esperando mueble» hasta que el taller lo recibe
   (A18 · RG-09). El diseño decía «Recogido · en camino al taller», que no existe en el ciclo del pedido.
4. Si el cliente lleva el mueble él mismo, el mensaje final ya no habla de recojo.
5. **Transporte cuando se lo lleva en la visita** (decisión de Alejandro, 14/11): se cobra igual el transporte ida y vuelta
   cotizado. El viaje de la visita hace de recojo y la entrega se hace igual; el total que aceptó el cliente no cambia.
   Cuidado: si algún día la visita a domicilio se cobra aparte (pendiente F), no cobrar dos veces el mismo viaje.
6. Sin pedido no hay recojo: si el cliente acepta pero paga el adelanto después, no se lleva el mueble (el pedido nace con
   el adelanto); elige el día del recojo desde su cuenta cuando pague.

### L.2 Backend de la atención (15/11 · decisiones de Alejandro)
1. **Empezar** registra la visita como atendida (endpoint de resultado que ya existía); **«No lo encontramos»** registra la
   inasistencia con su regla de reprogramaciones y aviso al cliente, y vuelve a la Agenda.
2. **Tela en la cita o la visita:** se elige del muestrario (A15b) y viaja en el borrador de la cotización de A4, con las
   yardas que mide el taller. Sin tela no se puede cerrar la respuesta.
   **Igual que W2 (15/11):** «Una tela para todo» o «Distintas telas por partes», con el mismo dibujo del mueble y la
   lista de partes; con partes, **cada parte necesita su tela**. Las yardas van **por tela** (las mide el taller). Mientras
   se arma viaja en el borrador; **al publicar** queda en la solicitud como la del catálogo en línea (`modo_tela` y
   `solicitud_tela` con su parte), y la cotización guarda una fila por tela con sus yardas.
   El paso Traslado usa el mismo campo de dirección y **mapa** de W2 (autocompletado de Google si hay clave).
3. **Traslado:** se guarda en la solicitud (delivery con dirección guardada o nueva, o lo lleva el cliente); el transporte
   lo calcula A4 automáticamente.
4. **La cotización se arma con A4** (mismas reglas). La respuesta la publica y, según lo que decide el cliente:
   «Lo pensará» → Pendiente de respuesta · «No acepta» → Rechazada con motivo y la **solicitud queda Rechazada** ·
   «Acepta, paga después» → **Aceptada: pendiente de adelanto** (A3 la muestra «Aceptada · falta adelanto») ·
   «Acepta, paga ahora» o adelanto 0 % → **Aceptada**, se genera el **pedido PED-0000** en «Esperando mueble» y, si hay
   adelanto, un **pago mínimo** (tabla `pago`: monto, medio, origen visita/local, Confirmado). Medio de respuesta: «En persona».
5. **Constancia sin firma:** al aceptar, el cliente recibe por correo y en su cuenta lo que aceptó (avisos obligatorios
   `cotizacion_aceptada` / `pedido_generado`).
6. **Recojo** (tabla `recojo`): agendado en la agenda del camión (lunes a sábado, franjas del taller, `recojo.duracion_min`,
   hasta `recojo.dias_anticipacion_max` días, sin domingos, feriados ni bloqueos de la agenda; **un recojo por hora**,
   un camión) con aviso obligatorio `recojo_programado`; o «en la visita» (solo a domicilio, queda Realizado). El pedido
   sigue «Esperando mueble» hasta la recepción en el taller (A18).
7. **Atención a medias (15/11):** si se sale antes de publicar, la cita queda «Atendida» y la solicitud «Atendida». En la
   Agenda y en A3 el botón es **«Continuar la atención»** (no «Armar cotización», porque la tela y el traslado se definen
   en la atención) y se retoma en el primer paso que falta: telas → traslado → cotización. La pantalla sigue el diseño
   A2b: pasos a la izquierda y el resumen «Se guarda mientras avanza / Lo que se lleva el cliente» a la derecha; fotos
   en un visor compacto (la foto entera, sin recortar).
8. **La agenda del cliente (W3/W3b) es la misma del Administrador (A2):** ocupan turno las citas Programadas **y las
   Atendidas** (una empezada antes de su hora sigue en A2), las visitas con hora (su duración) y las visitas antiguas
   solo con franja (toda la franja). Un bloqueo por horas tapa el turno si toca **cualquier parte** de él.
9. **Una sola agenda sin cruces (15/11 · decisión de Alejandro):** a veces el Administrador va con el chico del delivery a
   recoger, así que **recojos, citas en el local, visitas y bloqueos comparten una sola agenda** y nunca se cruzan. Esto
   reemplaza «el recojo no ocupa la agenda del Administrador» (A.7 y L.6). Un recojo agendado ocupa su bloque de
   `recojo.duracion_min` (1 h: tapa dos turnos de cita de 30 min); una cita o visita tapa las horas de recojo que toca.
   Sigue **un recojo a la vez** (un camión). **Las horas de inicio del recojo van cada 30 min, las mismas de la Agenda**
   (`agenda.turnos_*`, 9:30, 10:00, 10:30, 11:00 · 15:00, 15:30, 16:00): así se aprovecha un hueco como 9:30–10:30. El
   recojo sigue durando `recojo.duracion_min` (1 h) y solo se ofrece si la hora entera cabe antes del almuerzo o del cierre. **Lo mismo
   para la visita a domicilio (W3b):** empieza cada 30 min en las horas de la Agenda y dura `visita.duracion_min` (1 h). Los recojos se ven en la Agenda de citas como bloques naranjas («Recojo ·
   cliente», con el pedido y la dirección) y no se pueden elegir ni bloquear. Costo aceptado: las horas de recojo se
   restan de las de citas aunque el chico vaya solo; si más adelante molesta, se agrega «Va el Administrador» por recojo.
10. **Estado «En atención» (15/11 · decisión de Alejandro):** «Empezar» deja la cita o la visita **y su solicitud** «En
    atención» (no «Atendida»). Así una atención a medias no se ve terminada. Se puede cotizar, cambiar el traslado y
    descartar (la cita en curso se cancela); sigue ocupando la agenda y no admite «No asistió». **Al registrar la
    respuesta del cliente** (se publica la cotización) la cita pasa a «Atendida» y la solicitud a «Cotizada». En la
    Agenda se ve en otro color con «Continuar la atención»; en A3 está en la etapa «Cita / visita»; el cliente (W6c) ve
    «Cita en curso». Migración `en_atencion` (CHECK de cita y solicitud). Las atenciones a medias de antes de este
    cambio quedaron «Atendida» y se siguen retomando igual.
11. **Solo se atiende el día de la cita (21/11 · decisión de Alejandro):** una cita o visita «Programada» se empieza (o se
    marca «Atendida») únicamente el día que le corresponde, a cualquier hora de ese día (hora de New York). Si el cliente
    vino otro día, primero se **reprograma la cita para hoy** desde la Agenda y luego se atiende; si el día ya pasó, se
    marca la inasistencia o se reprograma. Una cita ya «En atención» se retoma cualquier día. Lo valida el backend
    (`exigirDiaDeCita`); en la Agenda y en la atención el botón queda deshabilitado con la explicación.
12. Pendiente para Pagos y Despacho: reservar materiales al nacer el pedido; salidas que usen la tabla `recojo`.
    (Las pantallas A5/W5 ya están: ver O.)

## M. El cliente revisa y responde su cotización (W4 · 15/11 · decisiones de Alejandro)
1. **W6c** muestra en la tarjeta de cada solicitud su última cotización publicada: total («incluye traslado ida y vuelta»
   si hay transporte), días para responder, adelanto y el botón **«Ver y responder»** (lleva a W4). Aceptada sin
   adelanto, con pedido, rechazada o vencida cambian la tarjeta (las tres últimas pasan a Cerradas).
2. **W4** muestra lo que hará el taller con cada mueble (los nombres de las actividades, sin horas, máquinas ni costos:
   RG-08), la tela, el traslado, las observaciones del taller (una por línea), el total con el transporte, el adelanto y el
   saldo. El precio por mueble solo se lista con varios muebles.
3. **Rechazar** funciona: motivo obligatorio (Precio · Plazo de entrega · Elegí otro taller · Otro motivo) y comentario
   opcional (`cotizacion.comentario_respuesta`). Medio de respuesta «Plataforma». La solicitud queda **Rechazada**.
4. **«Aceptar y pagar el adelanto» todavía no hace nada:** no hay pasarela de pago. El botón se ve deshabilitado con la
   nota «El pago en línea estará disponible pronto…» y el backend responde 409 si se intenta por la API.
5. **Adelanto 0 %** (cliente con pedidos cerrados): «Aceptar y generar el pedido» sí funciona (no pasa por la pasarela):
   pedido en «Esperando mueble» con su constancia, y si es con delivery el cliente **elige el día del recojo** en la misma
   agenda del camión que usa A2b (mismas reglas: una hora libre, un recojo por hora).
6. **Vencida:** se trata como vencida si pasó su vigencia aunque el estado diga «Pendiente de respuesta» (no hay todavía
   tarea que la venza sola). Como la renovación (C10) no existe, en vez de «Pedir que la renueven» se indica llamar.
7. No se muestran todavía: la tarjeta de muestra de tela (ese flujo no existe), «Tiempo estimado» (no hay parámetro) y
   la orden de servicio en PDF.

## N. Mis pedidos · En curso con datos reales (W6a · CU-C16 · 21/11)
1. **En curso** = pedidos del cliente que no están Entregado, Cerrado ni Cancelado (`GET /api/solicitudes/pedidos/en-curso`,
   solo rol Cliente y solo los suyos: RG-07). Primero los que necesitan algo de él.
2. Etapas: Pedido confirmado → Recojo (con delivery) o «Lo trae al taller» → En el taller → Listo → Entrega (o Retiro).
   Generado / Esperando mueble = Recojo (o «En el taller» si el mueble se llevó en la visita o el recojo figura Realizado);
   Esperando material, Listo para producir, En producción y En pausa = En el taller; Terminado = Listo; En reparto /
   Listo para retiro = Entrega.
3. **Le toca al cliente:** elegir el día del recojo (botón a W4, la misma agenda del camión), traer el mueble al taller
   si no tiene delivery, o retirarlo cuando esté listo. Si el recojo ya pasó y el taller no registró que recibió el
   mueble, se le dice que lo verá en cuanto se registre o que llame si no pasamos.
4. **Su cuenta:** total de la cotización aceptada, pagos **Confirmados** (método y fecha) y saldo = total − confirmados,
   calculado al vuelo (CU-C12). Sin costos internos (RG-08).
5. «Qué estamos haciendo» lista lo que se hará con cada mueble (nombres de las actividades); el avance real llegará con
   las órdenes de trabajo (A05–A07). Las fotos son las de la solicitud hasta que existan las del recojo.
6. Mientras no exista la solicitud de cancelación en línea (CU-C15), «Solicitar cancelación» explica la regla del cargo
   y lleva a **llamar al taller**. La fecha de entrega se muestra «Aún no disponible» hasta que exista Despacho.

## O. Backend del módulo de Pagos (A5 · W5 · CU-C12, C13 · 21/11 · decisiones de Alejandro)
1. **Saldo** = total de la cotización aceptada − pagos **Confirmados** (se calcula, no se guarda). Un pago nuevo no puede
   pasar de lo que se debe **menos lo que ya espera confirmación**. Mientras no se complete el adelanto, el pago es
   «adelanto»; después, «saldo».
2. **Zelle o cheque informados por el cliente (W5):** Zelle exige la captura; el cheque, foto opcional (JPG, PNG o PDF de
   hasta 5 MB). Quedan «Por confirmar» (`origen = cliente`) y aparecen en **A5 · Por confirmar** con un aviso al taller. El
   Administrador confirma (recibo y aviso al cliente) o rechaza con motivo (aviso obligatorio); el cliente sube otro que
   **reemplaza** al rechazado (`reemplaza_id`; el rechazado se conserva).
3. **Pago manual (A5):** confirmado al guardar, con recibo. Si la cotización está «Aceptada: pendiente de adelanto», el
   pago debe **cubrir el adelanto completo** y con él nace el pedido (CU-C14).
4. **Anular:** solo pagos manuales confirmados, con motivo (p. ej. cheque devuelto); el saldo vuelve a subir y se avisa
   al cliente. Los de la pasarela no se anulan en GARWEB (la devolución se hace en Stripe).
5. **En línea (W5):** solo **tarjeta** con Stripe Checkout, por lo que debe; misma idempotencia que el adelanto (J.5).
   La cuenta bancaria (ACH) queda para después.
6. **Recibos (C13):** cada pago confirmado lleva su código **REC-0000** (los ya confirmados se numeraron en la migración).
   El **PDF** del recibo y el comprobante final quedan para después.
7. Pedidos «Cancelado» o «Cerrado» no reciben pagos. Los cobros del conductor (`origen = conductor`) esperan Despacho.

## P. Pedidos · máquina de estados, A6 y A6b con datos reales (22/11 · decisiones de Alejandro)
1. **Nace** cuando el cliente acepta y paga el adelanto (o el adelanto es 0 %), por cualquiera de los 4 caminos (atención,
   W4, pasarela, pago manual en A5), y aparece en **A6 Pedidos**. Se crea en un solo lugar (`nacimientoPedido.ts`).
2. **Tipo de pedido** (sale de la solicitud): **con mueble del cliente** (retapizado, espuma, estructura) o **fabricación a
   medida** (todos sus muebles son fabricación: no hay mueble que traer), y **delivery** (recojo y entrega) o **retiro** (lo
   trae y lo retira el cliente).
3. **Máquina de estados** (`domain/pedido.ts`, la usa todo el sistema): con mueble nace «Esperando mueble»; fabricación nace
   «Esperando material». Sin mueble no existe «Esperando mueble» ni recojo (W4, la atención y W6a no lo piden). Terminado →
   «En reparto» solo con delivery, «Listo para retiro» solo sin delivery. En ruta ya no se cancela. Cerrado y Cancelado son
   finales. Cada cambio deja **historial** (`historial_estado_pedido`) y bitácora.
4. ~~**Fecha para terminar:** al nacer = hoy + `pedido.plazo_dias` (14); se cambia desde la ficha con motivo.~~ Se quitó: ver S.
5. **Sin responsable:** varios en el taller se especializan en un mismo pedido.
6. **Avance por actividades** de la cotización («N de M actividades» y el nombre de la actual), **sin etapas fijas**: el
   Administrador puede agregar actividades al cotizar. Lo marcará el taller con la orden de trabajo.
7. **A6:** pedidos activos en 4 fases (Por empezar · En el taller · Para despacho · Entregados con saldo), avisos (atrasado,
   falta agendar el recojo, recojo vencido, falta material, terminado sin salida, saldo), indicadores y filtros
   (incluye «Fabricación»). Cerrados y cancelados van al Historial.
8. **A6b:** cliente y su saldo total, línea de tiempo **según el tipo**, cotización aceptada (sugerido · propuesto), pagos,
   trabajo (telas y actividades por mueble), traslado y actividad. Acciones del Administrador por ahora: **«Llegó el mueble»**
   (con todo el material → «Listo para producir»; si falta → «Esperando material»; el recojo agendado queda «Realizado») y
   **«Materiales completos»**. Avisa al cliente (aviso informativo `pedido_avance`).
   **«Llegó el mueble» es PROVISIONAL:** el lugar definitivo es **A18 Taller: recepciones** (con fotos, piezas contadas y
   quién lo recibió). Cuando exista, A18 usará la misma función del backend (`recibirMueble`) y el botón sale de la ficha.
9. **Sin botón V2** (daño oculto) ni cancelación desde la ficha: esos flujos todavía no existen.
10. Siguiente: reservas y encargo de tela al nacer (A02) y Planificar (A7); después taller y despacho, que moverán los
    estados siguientes con la misma máquina.

## Q. Pedidos · etapa 2: orden de trabajo, materiales y «Listo para producir» (22/11 · decisiones de Alejandro)
1. **La orden de trabajo (OT) se emite sola al nacer el pedido** (`OT-0003` para `PED-0003`) con las actividades de la
   cotización congelada (horas × cantidad del mueble). Sin responsable: la ve todo el taller. Tablas `orden_trabajo` y
   `ot_actividad` (el taller marcará cada actividad «hecha»; de ahí sale el avance de A6).
2. **Al nacer también se reserva el stock** (CU-A02: baja el disponible, no el estante) de todo lo que no es tela,
   **incluidos hilo, grapas y pegamento**. No existe la categoría «insumo de proceso» (22/11): el inventario tiene solo
   dos tipos, **telas** (bajo pedido) y **materiales de stock**. En el taller todo material de stock se **retira y se
   devuelve** igual; al terminar, el sobrante vuelve al almacén y lo reservado que no se retiró se libera.
3. **La tela que pone el taller se encarga «lo antes posible»** (fecha necesaria = hoy): aparece en Inventario › Reponer ›
   Telas para encargar. La tela que trae el cliente no se encarga.
4. **Materiales completos** = cada reserva tiene en el estante lo que le toca, **por orden de llegada de las reservas** (si
   no alcanza para dos pedidos, el primero la tiene y el segundo queda «Faltante»), y toda la tela encargada **llegó**.
5. **«Listo para producir» es automático:** mueble en el taller (si lo hay) + materiales completos. Se revisa al registrar
   que llegó el mueble y cada vez que entra material (compra «Llegó», corrección de stock, conteo). Queda en el historial
   como «Sistema» y se avisa al cliente. Ya no existe el botón manual «Materiales completos».
6. **Sin pantalla A7 aparte (22/11):** sin responsable, con la fecha automática y la OT emitida sola, A7 ya no decidía nada
   y repetía la ficha. Lo útil pasó a la **ficha del pedido (A6b) › Materiales**: «Para entrar a producción» (materiales
   completos · mueble en el taller, «no aplica» en fabricación) y la tabla de materiales (stock reservado o tela bajo
   pedido, con su estado y lo que falta), con enlace a Reponer. La fecha se cambia desde la ficha; la OT se ve en «Trabajo».
7. Los pedidos que ya existían recibieron en la migración su OT, sus reservas y su tela por encargar.
8. **Sin fecha estimada de llegada (22/11):** lo que tarda un proveedor es un **rango de referencia**, no una fecha. En
   Reponer, Stock y Proveedores ya no se muestran «Se necesita hoy», «Llega el…» ni «A tiempo / Llega tarde». Solo se
   sigue **Por encargar → Pedido (hace N días · suele tardar X–Y días) → Llegó**; si pasó el máximo que suele tardar, se
   avisa «llame al proveedor». Las fechas siguen guardadas en la base (no se borran), solo no se muestran.

## R. Taller · app de Producción T1–T3 (23/11 · decisiones de Alejandro)
1. **Es una PWA, no una app de tienda.** El personal la instala desde la página pública **/equipo** (se comparte por
   enlace o QR) con «Instalar app» (Android/Chrome) o los pasos de Safari › Compartir › Agregar a inicio (iPhone). **Una
   sola app para todo el personal, «Garwood Equipo»** (`manifest-equipo`, abre en `/equipo/ingresar`): el rol de la cuenta
   decide qué se ve, así que quien cambia de rol no instala otra. El cliente y el Administrador siguen en la web normal.
2. **Qué ve el taller:** solo los pedidos **Listo para producir, En producción y En pausa** (los que esperan mueble o
   material todavía no se trabajan). Todo el taller ve todas las órdenes (sin responsable). Nunca ve precios ni costos.
3. **Iniciar / Pausar / Reanudar:** «Iniciar trabajo» pasa el pedido a En producción y guarda la hora (OT «En proceso»).
   Pausar exige motivo (Falta material · Espera de tela · Otro pedido urgente · Otro, que exige escribirlo), avisa al
   Administrador y queda en `pausa_ot` (quién, desde, hasta). El mismo taller la reanuda.
4. **Horas reales obligatorias por actividad** (y sus materiales: R.13) al marcarla ✓ (− / + de a 0.5 h, empieza en lo planificado). Se puede
   desmarcar para corregir. Sirven para el cotizado vs ejecutado (A11).
5. **Materiales de stock: se registran en su actividad** (R.13, R.14; reemplaza los botones Retirar y Devolver). Más de lo
   planificado **se permite** y avisa al Administrador (consumo adicional). Solo materiales de la orden.
6. **La tela del pedido no se retira** (no está en el estante): se muestra «Tela del pedido · N yd» y solo admite
   **retazo** (queda con el pedido, es del cliente) o **pérdida** con causa. Pérdida por «Tela dañada en el trabajo» encarga
   tela nueva para hoy (compra urgente en Reponer) y avisa al Administrador. Un retazo de stock vuelve al almacén.
7. **Terminar (T3)** exige todas las actividades ✓, el **sobrante** de cada material que tiene en la mano (0 si nada) y
   **al menos 1 foto final**. El sobrante vuelve al almacén, lo reservado que no se retiró se libera, la OT queda
   «Terminada» y el pedido pasa a **Terminado** (avisos al Administrador y al cliente). La evaluación (A8/A11) es después.
8. **El cliente (W6a) ve el avance real:** qué trabajo está hecho y cuál falta, y cuándo se actualizó; sin horas.
9. **Fuera de esta etapa:** daño oculto / V2 (botón «pronto»), A18 recepciones (el «Llegó el mueble» de la ficha sigue
   provisional) y A11 evaluar.
10. **Un solo ingreso para el personal (23/11):** Producción y Conductor entran por `/equipo/ingresar` y,
    según el rol de su cuenta, cada quien llega a su zona (`/taller` o `/conductor`). Solo «Iniciar sesión» y «¿Olvidó su
    contraseña?», **sin «Crear cuenta»** (las cuentas las crea el Administrador en Usuarios y seguridad · D.1) ni textos
    para el cliente. La pantalla de contraseña temporal usa el mismo marco. Una cuenta de cliente no entra por ahí. G1
    (`/acceso`) no cambia para clientes y Administrador.
11. **Orden de las pantallas T1–T3 (23/11):** mismos flujos, otra disposición. La acción principal va siempre abajo.
    Tocar una actividad ya hecha permite corregir sus horas o quitar el ✓ (no se borra con un toque). En T1 todas las tarjetas dicen «Abrir orden»; se
    inicia dentro de la orden.
12. **Sin «Orden actual» ni barra inferior (23/11):** el prototipo las tenía, pero repetían el filtro «En producción» de T1
    (que muestra su cantidad). «Salir» va en la cabecera de T1 y pide confirmar. Puede haber varias órdenes en producción a
    la vez: iniciar una no pausa otra.
13. **Materiales por actividad (23/11, observación de Alejandro):** se podía terminar marcando las actividades sin registrar
    ningún material (stock sin bajar, reservas liberadas). Ahora **tocar una actividad abre su detalle: materiales y horas**.
    - Lo planificado sale de la cotización congelada (× la cantidad del mueble) y **ya viene puesto**. **Un solo botón, por
      pasos:** «Retirar N materiales» (baja el estante; la hoja sigue abierta) y, cuando ya están, «Marcar como hecha» con
      las horas. Sin materiales, va directo a las horas.
    - **No se marca hecha con materiales sin registrar**, y T3 lo vuelve a revisar. Lo valida el backend.
    - Más de lo planificado: se permite y avisa al Administrador. Menos: sin motivo. **0: con motivo** (No hizo falta · Se
      reutilizó · Otro). Si no alcanza el estante, no se registra (nada a medias): se pausa por «Falta material».
    - Del estante sale solo lo que falta (no descuenta dos veces lo ya retirado). Quitar el ✓ no devuelve nada.
    - La **tela** no se liga a una actividad. El **orden de las actividades es libre** (confirmado el 25/11: varias
      personas trabajan en el mismo mueble).
    - Lo que sale en fracción (0.4 cajas) se registra como está planificado; el conteo semanal (A9) corrige el estante.
    - Las órdenes sin terminar recibieron sus materiales en la migración; las actividades ya marcadas no se reabren, pero
      sus materiales se piden antes de terminar.
14. **Sin pestaña Materiales (23/11):** con R.13 repetía lo mismo. T2 queda con **Actividades** y **Datos**. «Cambiar» en la
    actividad reemplaza Retirar más y Devolver: **subir** la cantidad retira del estante y **bajarla devuelve la diferencia**
    (sin pasar de lo que hay en la mano: lo perdido no vuelve). «Merma o retazo» va al final de Actividades; la tela (yardas,
    si llegó, retazos y pérdidas) y lo retirado de cada material se ven en Datos. El sobrante al terminar (T3) no cambia.
15. **El Administrador ve lo del taller (23/11):** los avisos se guardaban, pero no tenía dónde verlos.
    - **Notificaciones** en su menú, con las no leídas (misma pantalla W11; filtros Taller, Pagos, Solicitudes, Citas).
    - **Toda pérdida le avisa** (pedido, material, cantidad, causa y quién); un retazo no. Sin mínimo: si son muchas, se
      pondrá un parámetro.
    - **Ficha del pedido (A6b) › Producción:** pérdidas y retazos, planificado vs usado, actividades con horas, pausas y
      fotos finales. Sin costos: eso es A11. Los resúmenes de mermas de A8 y A11 quedan para la evaluación.

## S. Pedidos sin fecha para terminar (25/11 · decisión de Alejandro; reemplaza P.4)
1. **No hay fecha para terminar ni «entrega estimada».** El dueño trabaja «de 1 a 2 semanas»: una fecha exacta no la prometió
   nadie. Se quitan «Terminar para», «Atrasado / Quedan N días», «Cambiar fecha» (y su ruta) y «Entrega estimada» de W6a.
   Lo guardado en `pedido.fecha_compromiso` no se borra (RG-03); los pedidos nuevos no lo llenan.
2. **Contador interno:** hace cuántos días está en su etapa («Lista hace 3 días»), vuelve a empezar al pasar a otra. En
   producción cuenta desde «Iniciar trabajo»: una pausa no lo vuelve a cero. Lo ven el Administrador (A6, A6b) y el taller
   (T1, T2); **el cliente no**.
3. **Se resalta** si lleva más de `pedido.plazo_dias` (14) lista sin empezar o en producción. Solo es una señal: no bloquea,
   no avisa al cliente y no dice «atrasado».
4. **Orden:** taller, en producción → en pausa → por iniciar, y en cada grupo la que lleva más tiempo. En A6, dentro de cada
   fase, la que lleva más tiempo en su etapa.
5. **El aviso al cliente cuando su mueble está terminado es obligatorio** (`pedido_terminado`: campana y correo siempre; antes
   podía apagarlo). La fecha de la **entrega** se coordina en Despacho.
6. Por confirmar con el dueño y el asesor: el CU-A05 y el prototipo hablan de una «fecha objetivo».
7. **Ficha (A6b):** «Actividad del pedido» pasa a **«Historial del pedido», plegado al final** (repetía lo de arriba, pero es
   donde se ve quién cambió cada estado y por qué), sin el enlace a la auditoría general. En Materiales, las columnas se
   llaman «Necesita» y «Disponible».
8. **Materiales, sobrante y merma · versión final (26/11; reemplaza R.6, R.13 y R.14 en lo que se oponga):**
   - **Durante el trabajo:** el tapicero solo saca material por actividad (lo planificado ya viene puesto) y marca las
     actividades con sus horas. **«Cambiar»** solo corrige cuánto sacó (0 con motivo si no se usó). Sacar más de lo
     planificado es **consumo adicional**: no es merma y se avisa al Administrador.
   - **Al terminar (T3):** cada material del almacén que tiene en la mano tiene **una sola respuesta**: **Se usó todo**
     (por defecto) · **Sobró** · **Merma**.
     - **Sobró:** cuánto → **vuelve al estante** (devolución). No hay «entero o pedazo» ni retazos de stock.
     - **Merma:** cuánto y por qué (Corte errado · Defecto de fábrica · Se dañó en el trabajo · Otra). **«Otra»** exige
       escribir la razón (máx. 120; se guarda como «Otra: …»). Un solo aviso al Administrador con todas las mermas.
     - La app muestra la cuenta: «Merma 0.25 → quedó en el mueble 3 yd». Regla: **sacó = en el mueble + sobró + merma**.
   - **Tela del pedido:** **no se registra en el taller**. La tapicería la mide y la compra al cotizar, y es del cliente: en
     la app del taller está en **Datos**, solo para consultar (nombre, color, yardas, si llegó). Si no alcanza, se pausa la
     orden por **«Espera de tela»**; qué se paga y cómo se pide más tela está pendiente (sección F). Lo que sobra se
     entrega al cliente.
   - **Ficha › Producción:** Planificado · Retirado · Perdido · En el mueble, mermas con su causa, horas, pausas y fotos.
   - **Datos anteriores** (pérdidas anotadas en una actividad, retazos y pérdidas de tela, retazos de stock): se conservan
     y se siguen viendo (RG-03); la API ya no los recibe. Una pérdida anotada en una actividad impide bajar su cantidad
     por debajo de ella.
   - *Diferencias con la tesis y el prototipo (CU-A07, A8, A11), a **confirmar con el asesor**:* sin «merma útil → retazo
     a costo $0» de materiales, sin retazo ni pérdida de tela y sin «tela dañada → compra urgente» desde el taller.
   - **Fuera de esta etapa:** reportar daño oculto (foto → pausa → V2), la evaluación cotizado vs ejecutado (A8/A11) y las
     piezas (A18 recepciones y Despacho).
   - *Historial de esta decisión (25–26/11), ya reemplazado:* «Se perdió» en la actividad → «¿Pasó algo?» (Me sobró /
     Necesité más / Se arruinó) → «¿Por qué sacó más?» → «¿Le sobró? ¿Sirve?» → botones opcionales con entero o pedazo y
     tela al terminar → versión final de arriba. Migraciones: `perdida_actividad` y `merma_otra_razon`.

## T. Despacho · app del conductor D1–D5 (26/11 · decisiones de Alejandro · diseño el 26/11; backend desde el 27/11: T.7, AC.8, AD, AE)
1. **Una sola app del equipo:** el conductor entra por `/equipo/ingresar` y llega a `/conductor` (R.10). Mismas piezas
   táctiles que el taller (`shared/movil`). ~~Despacho no tiene backend todavía: la salida del día sale de datos de ejemplo
   (`features/despacho/conductor/datos.ts`) y lo registrado vive en memoria mientras la app está abierta.~~ *Actualizado el
   30/11:* recojos, entregas, sacar de la ruta y cierre ya usan el servidor (`/api/conductor`). `datos.ts` solo se usa sin
   `VITE_API_URL` y para tipos y textos comunes. Lo único que queda en el celular es la marca «cargué las piezas» (AE.3).
2. **D1 Hoja de ruta:** paradas en el orden planificado (A13), con tipo, franja, piezas, cobro («Cobrar $684», «Pagado»,
   «Sin cobro») y estado (antes de salir, si el cliente confirmó; en ruta, la parada). «Fuera de esta ruta»: reprogramados
   y pedidos sacados por piezas faltantes. *(Mapa y «Cómo llegar»: reemplazados por AF, con un mapa propio y sin abrir Google Maps.)* **Lista o Mapa:** el mapa usa **Google Maps** como los demás módulos (pines
   numerados; sin clave, mapa ilustrado). «Cómo llegar» abre la navegación de Google Maps del celular y «Llamar», el teléfono.
3. **(Reemplazado por la sección V: ahora es una lista por tipo de mueble.)** Piezas: solo el número, y las cuenta el conductor (27/11, cambia el «pieza por pieza» del prototipo; no toca otros
   flujos). Se registra **cuántas piezas** tiene el mueble (estructura, cojines, patas sueltas…), sin nombre por pieza:
   - **Recojo (D3):** el conductor las cuenta al recoger (si ya se conocían, se comparan y la diferencia queda anotada).
   - **D2 Validar carga:** si el pedido ya tiene número, un toque («Cargué las 9 piezas»); si nadie las contó (el cliente
     lo llevó al taller, se lo llevó el Administrador en la visita o es un mueble nuevo), el conductor **las cuenta al
     cargar**. Si falta alguna (**D2b**): «Buscar de nuevo» o «Sacar de la ruta» (avisa al Administrador y al cliente); no
     hay entregas parciales. Con todo confirmado: «Iniciar salida» → paradas En ruta.
   - **D4 Entrega:** un toque «El cliente recibió las 9 piezas»; si no coinciden, incidencia «Piezas distintas».
   - *Pendiente:* que la recepción del taller (A18), cuando exista, también pueda anotar el número.
4. **D4 Entrega:** 1) entregar las piezas (confirmar el número), 2) foto (mínimo 1), 3) cobro del saldo, 4) firma con el dedo.
   **Cobro sin lector de tarjetas** (decidido): Efectivo, Cheque (foto opcional) o Zelle (foto de la captura obligatoria);
   todos quedan **«Por confirmar»** y el Administrador los confirma en A5 al recibirlos. Con tarjeta, el cliente paga en
   línea (W5). Incidencias: Cliente ausente o Dirección incorrecta → parada fallida, por reprogramar; Rechaza una pieza
   (foto del daño obligatoria, abre reclamo) o Piezas distintas → entrega con observación.
5. **D3 Recojo:** cuántas piezas recoge (si difiere de lo registrado, queda como observación) y fotos (mínimo 1, ángulos
   sugeridos). Incidencias: Cliente ausente o Dirección incorrecta.
6. **D5 Cierre:** realizadas, no realizadas y cobrado; lo que hay que **entregar al Administrador** (efectivo y cheques) y
   lo que **vuelve al taller** (recojos y entregas no hechas → A18). Se cierra cuando todas las paradas tienen resultado.
7. **Paso 1 con backend · los recojos del día (27/11):** la ruta de recojos **es la agenda del camión** (el cliente, o el
   Administrador con él, ya eligió día y hora; un recojo por hora): `GET /api/conductor/ruta` devuelve los recojos
   agendados para hoy, por hora. El conductor registra el recojo (`POST /api/conductor/recojos/:id`): **piezas** (≥ 1) y
   **al menos 1 foto** (fotos del pedido tipo «recojo»), o la incidencia (Cliente ausente · Dirección incorrecta) y el
   recojo queda **«Fallido»**. Se avisa al Administrador; al cliente, «Recogimos su mueble». **El pedido no cambia de
   estado**: sigue «Esperando mueble» hasta que el taller lo recibe (A18, como L.3). Solo rol Conductor; sin montos.
   - Un día con solo recojos no tiene nada que cargar: «Iniciar salida» directo. El paso de la salida (Programada → En ruta
     → Cerrada) y la carga se recuerdan en el celular durante el día (todavía no hay salidas en el backend).
   - Si el Administrador ya marcó «Llegó el mueble», la parada dice «El mueble ya está en el taller».
   - Migraciones: `recojo_resultado`, `recojo_fallido` (estado «Fallido» en el CHECK) y `foto_recojo`.
   - **Siguiente:** A18 Recepciones (el taller recibe y ve piezas y fotos del recojo) y que el Administrador pueda
     **reprogramar un recojo fallido** (hoy queda «Fallido» con el aviso, pero no hay pantalla para darle otra fecha).
8. **Mapa con la ruta y el camión en vivo · solo para el repartidor (28/11):** al Administrador solo le importa que se
   recogió y se entregó, así que **no se guarda ni se envía la ubicación**.
   - **Ruta por las calles con OSRM (OpenStreetMap, sin clave)**, dibujada sobre Google Maps: **taller → paradas en orden →
     taller**, con distancia y tiempo total. Si OSRM no responde, se unen los puntos en línea recta y se dice que es aprox.
     El servidor público de OSRM es de pruebas (≈1 consulta/s): para producción, uno propio u OpenRouteService.
   - **El taller** sale del parámetro `taller.direccion`, ubicado con Nominatim (OpenStreetMap) y guardado en el celular.
   - **El camión** se mueve con el **GPS del celular** solo mientras se ve el mapa y la salida está **En ruta**; flecha con
     el rumbo, botón «Siguiendo / Seguir» y la **siguiente parada con distancia y hora de llegada** (se recalcula cada
     minuto o cada 300 m). Créditos «Rutas © OpenStreetMap».
9. **Pendiente:** backend de las entregas y de las salidas (paradas, cobros `origen = conductor`), paradas por reclamo con datos,
   funcionamiento **sin señal** con cola de sincronización (CU-D03 a D07) y quién paga el segundo viaje si el cliente no
   estaba (pendiente con el dueño, prototipo D3/D4).

## U. A18 Taller: recepciones (27/11 · decisiones de Alejandro · reemplaza el «Llegó el mueble» provisional de P/Q)
1. **Solo «Recibir mueble»** por ahora; «Entregar en el taller» (retiro con cobro del saldo) llega con las entregas.
2. **Pantalla del Administrador** (`/admin/taller`, menú Despacho › Taller: recepciones). Lista: **Por recibir** (lo recogió el
   conductor, se lo llevó el Administrador en la visita o lo trae el cliente), **Revisar con el cliente** (detenidos) y
   **Todavía no llegan** (recojo agendado, fallido o sin agendar).
3. **Recibir:** 1) **piezas** (sugiere las que contó el conductor; si no coinciden, lo avisa y queda en la bitácora),
   2) **fotos** al llegar (mínimo el parámetro `recepcion.fotos_minimas` = 1, RG-04; se ven también las del recojo),
   3) **revisión inicial** «¿El mueble está como se cotizó?» con lo cotizado a la vista.
   - **Sí, coincide:** el sistema decide como antes: materiales completos → «Listo para producir»; si falta → «Esperando
     material». Aviso al cliente.
   - **No, encontré algo distinto:** se escribe qué (obligatorio). El mueble queda en el taller pero el pedido **no pasa a
     producción** (sigue «Esperando mueble», con la fecha de recepción). Se avisa al cliente que lo llamarán. Cuando hablen,
     **«Ya hablé con el cliente: continuar»** lo pasa a producción. La recotización por daño oculto (V2) se conecta después.
4. El pedido guarda **cuántas piezas llegaron** (`pedido.piezas`, el número que usará la carga del conductor al entregar) y
   la observación. El recojo «Programado» queda «Realizado».
5. **Ficha (A6b):** el botón «Recibir el mueble» lleva a Recepciones con el pedido elegido; ya no se recibe desde la ficha.
   **A6:** avisos «Recogido: regístrelo en Recepciones», «Recojo no realizado…» y «Recibido con una observación…».
6. API: `GET /api/admin/recepciones`, `POST /api/admin/recepciones/:codigo` (datos + fotos), `POST …/:codigo/continuar`. Se
   quitó `POST /api/admin/pedidos/:codigo/recibir-mueble`. Migración `recepcion`.
7. **Pendiente:** reprogramar un recojo fallido; que la carga del conductor tome `pedido.piezas` cuando existan las entregas.

## V. Piezas por tipo de mueble (28/11 · idea de Alejandro · reemplaza «solo el número» de T.3)
1. **Plantillas › «Piezas por tipo de mueble»** (pestaña nueva de A16): el Administrador define las piezas típicas de cada
   **tipo de mueble** (no por plantilla: las piezas son del mueble, no del servicio). Ej.: Sofá de 3 cuerpos = Estructura × 1 ·
   Cojín de asiento × 3 · Cojín de respaldo × 3. Sin repetidas (se suman); quitar deja las anteriores inactivas (RG-03) y
   queda en la bitácora. Un tipo sin piezas aparece como una sola pieza (el mueble).
2. **Recojo (D3):** el conductor ve la lista sugerida (piezas del tipo × cantidad de muebles; con varios tipos, el nombre
   lleva el tipo delante). **Marca ✓** lo que tiene, **ajusta la cantidad** y **puede agregar piezas** que no están (varía por
   pedido). Se guarda la lista del recojo (`pedido_pieza`, momento «recojo»); el total queda en `recojo.piezas`.
3. **Recepción (A18):** la lista llega marcada como la registró el conductor (o la típica, si el cliente trajo el mueble);
   el taller la revisa, corrige o agrega y queda la lista de **recepción** (momento «recepcion»; `pedido.piezas` = total). Las
   dos listas se conservan.
4. **Carga y entrega (D2/D4 · todavía con datos de ejemplo):** se marca cada línea de la lista de recepción al subirla y al
   entregarla con el cliente; si falta algo, «Falta alguna» (no sale) o incidencia «Piezas distintas».
5. API: `GET/PUT /api/admin/plantillas/piezas[/:tipoMuebleId]`; el recojo y la recepción reciben `piezas` como lista
   `[{ nombre, cantidad, agregada? }]`. Migración `piezas` (tablas `tipo_mueble_pieza` y `pedido_pieza`).
6. **Listas iniciales (28/11):** el seed (`prisma/seed-solicitud.ts`, `PIEZAS_TIPICAS`) carga las piezas típicas de cada tipo
   (taller residencial en EE. UU.: estructura, cojines de asiento/respaldo/decorativos, secciones y herrajes del seccional,
   cabecera/piecera/largueros de la cama, asiento desmontable de la silla…). Solo si el tipo nunca tuvo lista: lo que el
   Administrador cambie o vacíe en Plantillas no se vuelve a escribir. *Revisar con el dueño* que coincidan con su taller.

## W. Recojo con anticipación y rediseño de la app del repartidor (28/11 · decisiones de Alejandro)
1. **Anticipación del recojo:** cuando el cliente paga el adelanto y agenda el recojo desde su cuenta (W4), la agenda empieza
   **desde mañana** (parámetro `recojo.dias_anticipacion_min` = 1, visible en Parámetros). Se valida también en el backend.
   En la visita, el Administrador puede agendar desde hoy (y está «Me lo llevo ahora»).
2. **Estado de cada parada:** **Pendiente · Hecha · No se pudo** (con ícono y texto). «En ruta» es solo de la salida
   (Sin iniciar · En ruta · Terminada): antes, todas las paradas decían «En ruta» al iniciar.
3. **Sin «Sin cobro»:** un recojo no muestra nada de cobro; solo las entregas dicen «Cobrar $…» o «Pagado».
4. **«Siguiente parada» solo en rutas que planifica el Administrador** (entregas). Los recojos tienen la hora que eligió el
   cliente: no hay «Sigue», ni «Ir a la parada», ni distancia a la siguiente; el mapa muestra solo dónde va el camión.
5. **Avance con concordancia:** «0 de 1 recojo hecho», «1 de 3 paradas hechas».
6. **Piezas agregadas:** el repartidor puede **quitar** las piezas que él agregó; las de la lista del tipo de mueble se desmarcan.
7. **Rediseño de la hoja de ruta (TO BE):** tarjeta «Hoy» (cantidad, horario, avance y qué hacer primero), **línea del día
   por hora** con un punto de estado por parada y, en cada tarjeta pendiente, **Llamar** y **Cómo llegar** directos y el botón
   «Hacer el recojo / la entrega». Botones de 48 px o más, acciones abajo (pulgar) y estados que no dependen solo del color.
   El recojo muestra los pasos **Piezas → Fotos → Registrar**, que se marcan al completarse.

## X. El repartidor consulta otros días (28/11 · decisión de Alejandro)
1. **Filtro en la hoja de ruta:** **Hoy · Mañana · Semana · Fecha**. «Hoy» es donde se trabaja (iniciar, registrar, cerrar el
   día) y abre por defecto. Los demás son **solo para mirar**: recojos agrupados por día y por hora, con dirección, mueble,
   franja y las piezas que se esperan; en los días que vienen, **Llamar** y **Cómo llegar**.
2. **Semana de lunes a domingo**, con «Anterior / Siguiente». Como máximo **7 días** por consulta.
3. **Hacia atrás, hasta 7 días** (parámetro `conductor.dias_historial`): se ve cómo terminó cada recojo (Hecho, No se pudo o
   **Sin registrar**). Lo más antiguo lo consulta el Administrador.
4. **Registrar sigue siendo solo de hoy** (se valida en el backend). Ver con anticipación la dirección y el teléfono del
   cliente es válido: son recojos que le tocan al mismo repartidor (RG-07). Nunca montos (RG-08).

## Y. Limpieza de pantallas (28/11 · decisiones de Alejandro)
1. **Mi perfil:** sin el selector Persona / Empresa: parecía que el cliente podía cambiar su tipo. Lo cambia el taller.
2. **A4 Cotización:** queda solo **Armar cotización**. Se quitan las pestañas «Recotización (V2) tras la revisión»,
   «Registrar respuesta del cliente» y «Renovar vencida»: eran escenarios del prototipo, no vistas de la misma pantalla.
   La cotización **vence sola** al pasar la vigencia del parámetro. La V2 por daño oculto queda para la etapa de daño oculto.
3. **A4 Cotización:** sin el texto del capitoneado y los canales en «Acabado y tela», y sin la sección
   «¿El cliente está con usted?» (la respuesta en el momento se registra en la visita, en Atender).
4. **Detalle de la solicitud (cliente):** sin el botón «Cerrar» de abajo; se cierra con la ✕, tocando fuera o con Esc.
5. **Mi cotización (cliente):** ve **todas** las fotos y videos que envió de cada mueble (la grande y las miniaturas) y la
   tela como una fila con la muestra de color, el nombre y el color, en vez de un recuadro grande con el texto encima.

## Z. Sin paso «Tela» cuando el servicio no la lleva (28/11 · decisión de Alejandro)
1. Si **ningún mueble** de la solicitud necesita tela (**Solo cambio de espuma** o **Reparación de estructura**), el paso
   «Tela» **se salta**: Mueble y fotos → Traslado → Revisar y enviar. La solicitud queda «No lleva tela» sola y el resumen
   dice «Tela: No lleva (su servicio no la necesita)».
2. «No lleva tela» **deja de ser una opción** del paso Tela: si el cliente quiere tela nueva, elige «Retapizado».
3. Si vuelve atrás y cambia a un servicio que sí lleva tela, el paso vuelve con sus 4 opciones.
4. El backend lo exige en los dos sentidos: «sin tela» solo si ningún mueble la necesita, y entonces siempre.

## AA. Sin «Avisos por correo» (28/11 · decisión de Alejandro · reemplaza E.3)
1. Se quita la tarjeta **«Avisos por correo»** de Mi perfil y la casilla **«Quiero recibir avisos de mis pedidos por correo»**
   al crear la cuenta: como funcionalidad no va.
2. El cliente recibe **todos** los avisos por correo (si tiene correo) y en la campana (RG-05). Ya no hay avisos que se
   puedan apagar.
3. La columna `acepta_avisos_correo` queda en la base sin uso (no se borra: RG-03); no hizo falta migración.

## AB. A18 Recepciones: piezas del recojo y daño al recibir (28/11 · decisiones de Alejandro · ajusta U y V)
1. **Piezas:** si el repartidor las registró al recoger, en el taller **solo se miran** (no se marcan, ni se cambian
   cantidades, ni se agregan). El conteo válido es el que hizo frente al cliente; la recepción las copia tal cual. Si
   no hubo lista del recojo (lo trajo el cliente, se lo llevó en la visita), el Administrador las cuenta y puede agregar.
   El backend rechaza piezas distintas a las del recojo.
2. **La pregunta es por el estado del mueble:** «¿El mueble está como se cotizó?» → «Sí, como se cotizó» o «No, tiene un
   daño o algo no cotizado». No es para corregir piezas: lo distinto es un daño o algo que la cotización no consideraba
   (estructura rota, polilla, resortes vencidos) y lleva a la **recotización (V2)**.
3. **Fotos solo con daño:** si está como se cotizó, no se piden (ya están las del cliente y las del recojo). Con daño,
   son obligatorias (parámetro `recepcion.fotos_minimas`) junto con qué se encontró: son la prueba para el cliente.
4. **Detenido:** el pedido queda en el taller sin pasar a producción, para recotizar con el cliente. Mientras la V2 no
   exista, se sigue con «Continuar» tras hablar con él. **Pendiente (etapa de daño oculto):** desde aquí se arma la V2;
   si el cliente la acepta pasa a producción y si la rechaza se cancela con su cargo. El daño que aparece al desarmar
   (A07, en producción) sigue el mismo camino.

## AC. A13 Salidas del Administrador (29/11 · decisiones de Alejandro · diseño y backend: ver AC.8)
1. **Por entregar:** solo pedidos **Terminados** cuyo cliente pagó el delivery, agrupados por ciudad, con piezas, saldo y
   días de espera (alerta pasados `despacho.dias_aviso_terminado`). Los de retiro en el taller no aparecen.
2. **Varios pedidos a la vez en un trayecto:** el camión es grande, no hay límite de carga; el límite es el horario.
3. **Sin franja por pedido.** La salida tiene **día, conductor y horario del taller** (parámetros `taller.franja_manana` /
   `taller.franja_tarde`): **Mañana (9–12) o Tarde (15–17)**; sin «Todo el día» (29/11). A todos los clientes de la salida
   se les avisa ese rango, que es **solo de referencia** para el cliente: **no limita** cuántos pedidos van ni bloquea
   nada (sin hora de vuelta al taller ni aviso de «no entra»). El mapa muestra el trayecto (OSRM, como el repartidor) **solo de ida**: taller → entregas en orden, sin la vuelta.
   **El recorrido se ordena solo por cercanía** (desde el taller, siempre al más cercano) cada vez que se marca o quita un
   pedido. Si el Administrador mueve uno con las flechas, queda en «orden manual» y puede «Volver a ordenar por cercanía».
4. **Programar y avisar:** la salida le aparece al repartidor ese día (su hoja de ruta, en el orden planificado) y a cada
   cliente le llega el aviso (correo + plataforma, con el día y el rango), más un **recordatorio el día anterior**. Sin
   vista previa del aviso: una barra final con el resumen y «Programar y avisar».
5. **Una sola vista, sin vigilar confirmaciones (29/11, reemplaza «Programadas»):** como se hace hoy, armar el trayecto y que
   le aparezca al repartidor. No hay pestaña ni barras de confirmación ni estados en pantalla.
   - **«No estaré» (versión simple, 29/11):** el cliente solo tiene «Confirmar» o «No estaré»; **no elige fecha** (las
     salidas son de un solo día y cambian). Si dice «No estaré», su pedido sale de esa salida, vuelve a «Por entregar» y
     al Administrador le llega un aviso en la campana; lo incluye en la próxima salida que arme. Sin respuesta, se
     mantiene. Una salida, después de su día y del cierre del repartidor, queda solo como historial.
   - **Prioridad:** todo pedido que ya estuvo en una salida y no se entregó vuelve con la marca **«Prioridad»** y su motivo
     (Pidió otra fecha · No se pudo entregar · Salida cancelada · Quitado de una salida). Es una **marca, no un estado
     del pedido** (sigue «Terminado» en la máquina de estados): va primero en la lista, con borde rojo, y ya viene marcado
     para la próxima salida.
   - **Las salidas programadas se ven en una línea** («Programadas: Jue 3 dic · mañana · 3 entregas»). Al tocar una se abre
     un panel lateral con sus pedidos y solo dos acciones: **Quitar** un pedido o **Cancelar la salida** (con
     confirmación). En ambos casos los pedidos vuelven a «Por entregar» y se avisa a los clientes. Una salida deja de
     verse cuando el repartidor cierra el día (D08), o antes si se cancela o se quitan todos sus pedidos.
   - **En ruta:** desde que el repartidor inicia el recorrido, la salida se marca «En ruta» y el panel queda **solo para
     ver** (sin Quitar ni Cancelar: los muebles ya van en el camión). Lo que no se entregue vuelve a «Por entregar» como
     prioridad al cerrar el día. (Si el repartidor olvida cerrar el día: no se agrega un aviso por ahora.)
6. **Sin salidas en domingo:** el taller atiende de lunes a sábado. Si se elige un domingo, el día pasa solo al lunes y se
   avisa («Los domingos no hay salidas: se pasó al lunes…»); el día propuesto nunca es domingo. Feriados: pendiente.
7. **App del repartidor (D1 Mapa):** la ruta también es **solo de ida** y el mapa ocupa casi toda la pantalla (sin el filtro
   de días ni la tarjeta «Hoy» mientras se ve el mapa). Al terminar todas las paradas aparece **«Volver al taller»**, que
   abre la navegación de Google Maps (la vuelta no se dibuja). Reemplaza «taller → paradas → taller» de T.8.
8. **Backend (29/11):** tablas `salida` (Programada → En ruta → Cerrada · Cancelada) y `salida_pedido` (orden del
   recorrido; Asignado · Quitado con su motivo · Entregado · No entregado; nada se borra) y la marca `pedido.prioridad_entrega`
   (migración `20261129100000_salidas`; un pedido va en una sola salida activa, lo garantiza un índice único parcial).
   - `GET /api/admin/salidas`: por entregar (Terminado + delivery, sin salida activa; pueblo, piezas de A18, saldo, días
     desde que se terminó, prioridad), salidas programadas o en ruta, conductores activos y el rango de cada horario.
   - `POST /api/admin/salidas` (programar), `POST /:codigo/quitar` y `POST /:codigo/cancelar` (solo «Programada»).
     Validan día (desde mañana, nunca domingo), horario, conductor y que cada pedido esté «Terminado» con delivery.
     Avisos al cliente `entrega_programada` / `entrega_reprogramada` (obligatorios) y bitácora en todo.
   - Repartidor: `GET /api/conductor/ruta` trae primero las **entregas** de su salida de hoy (orden planificado, saldo a
     cobrar, piezas y lista de A18) y luego los recojos; `POST /api/conductor/salida/iniciar` la pasa a «En ruta».
   - El pueblo se toma de la ciudad; si Google guardó ahí «Nueva Jersey 07114», se toma de la dirección («Newark»).
9. **Pendiente:** registrar la entrega en el backend (D4: piezas, foto, cobro, firma; pedido → Entregado), el cierre del
   día (D08: Cerrada y lo no entregado vuelve como prioridad «No se pudo entregar»), la respuesta del cliente en W7
   («No estaré» → vuelve como prioridad «Pidió otra fecha») y el recordatorio del día anterior (tarea programada).

## AD. «No estaré» del cliente y entrega sin firma (29/11 · decisiones de Alejandro)
1. **«No estaré» (W7, en Mis pedidos):** en la ficha del pedido que tiene una entrega programada, la tarjeta «Fecha y hora de
   la entrega» muestra el día y el horario de referencia y un solo botón **«No estaré»** (sin «Confirmar»: sin respuesta, la
   entrega se mantiene). Pide confirmación y un motivo opcional. El pedido sale de la salida y vuelve a «Por entregar» como
   prioridad «Pidió otra fecha»; el Administrador recibe un aviso en la campana (`despacho_no_estara`). Si era el último
   pedido, la salida se cancela. Se puede hasta **24 h antes** del inicio del horario (parámetro `entrega.horas_confirmar`)
   y mientras el camión no salió; después, «llame al taller». `POST /api/solicitudes/pedidos/:codigo/no-estare`.
2. **Registrar la entrega (D4, lo hace el repartidor) — SIN FIRMA (cambia lo que dice CU-D06):** 1) piezas que recibe el
   cliente (la lista que confirmó el taller), 2) **foto del mueble entregado** (mínimo 1: es la prueba de la entrega),
   3) cobro del saldo si hay (Efectivo · Cheque · Zelle con foto de la captura; queda «Por confirmar» para A5, origen
   `conductor`). El pedido pasa por la máquina de estados: al iniciar el recorrido **Terminado → En reparto**; al entregar
   **→ Entregado** (aviso al cliente «Pedido entregado»). Con observación (piezas distintas, rechaza una pieza) se entrega
   igual y queda anotada. **No se pudo** (cliente ausente, dirección incorrecta): **→ Terminado** y vuelve a «Por entregar»
   como prioridad «No se pudo entregar», con aviso al cliente y al Administrador. `POST /api/conductor/entregas/:id`.
   Migración `20261129120000_entrega` (fotos y piezas de tipo «entrega»; resultado en `salida_pedido`).
3. **Pendiente:** comprobante final y «Cerrado» con saldo 0 (C13) y el recordatorio del día anterior (tarea programada).

## AE. Sacar de la ruta y cerrar el día en el servidor (29/11 · decisión de Alejandro)
1. **Sacar de la ruta (D2b):** si al cargar falta una pieza, el repartidor saca ese pedido (no hay entregas parciales). Ahora
   se guarda en el servidor: la parada queda «Quitado» con motivo «Faltan piezas», el pedido vuelve a «Terminado» si ya iba
   «En reparto» y a «Por entregar» como prioridad «No se pudo entregar»; aviso al Administrador y al cliente.
   `POST /api/conductor/entregas/:id/sacar`.
2. **Cerrar el día (D5/D08):** «Volví al taller: cerrar el día» exige que todas sus entregas estén registradas o sacadas. Sus
   salidas de hoy pasan a **«Cerrada»** (con la hora) y dejan de verse en «Programadas» (A13). Al Administrador le llega el
   resumen: entregas hechas, sin entregar y lo cobrado por medio (todo «Por confirmar» en Pagos). Bitácora.
   `POST /api/conductor/salida/cerrar`.
3. **Queda solo en el celular:** la marca de «cargué las piezas» de cada pedido (D2), que es una revisión del repartidor
   antes de salir; lo que importa (sacar un pedido) ya llega al servidor.

## AF. Mapa del repartidor a pantalla completa, sin Google Maps (30/11 · decisiones de Alejandro)
1. **Sin salir de la app:** se quita «Cómo llegar» (abría Google Maps) de la hoja de ruta, del detalle de la parada, de la
   consulta de otros días y de «Volver al taller». En su lugar, **«Ver en el mapa»** abre el mapa de la app.
2. **Mapa a pantalla completa** (`/conductor/mapa`): arriba una **flecha ←** para volver a la hoja de ruta; abajo una tarjeta
   con la parada elegida (cliente, dirección, hora, mueble), **Llamar** y la acción que toca (Iniciar el recorrido, Validar
   la carga, Hacer el recojo/la entrega o Ver detalle). Con el recorrido iniciado, el camión se mueve con el GPS y dice cuánto
   falta y a qué hora llega.
3. **Recojo ≠ reparto:** un **recojo** es un solo viaje a una casa: el mapa dibuja solo la ruta hasta esa casa. Si el día tiene
   varios recojos, «Mapa» los muestra como **pines sueltos** (no es un recorrido) y al elegir uno se dibuja su ruta. El
   **reparto** (entregas) mantiene el recorrido planificado taller → parada 1 → parada 2…
4. **Volver al taller:** el mapa muestra el taller y dónde va el camión, con «Volví al taller: cerrar el día».
5. Lo que se pierde: la guía por voz paso a paso de Google Maps (decisión aceptada: el repartidor conoce la zona).

## AG. Después de registrar una parada, de vuelta a la hoja de ruta (30/11 · decisión de Alejandro)
Al registrar un recojo o una entrega (o que no se pudo), la app **vuelve sola a la hoja de ruta** y muestra arriba un aviso
verde («Recojo registrado · Grace Lee · 3 piezas y 1 foto: el mueble va al taller») o ámbar si no se pudo. El aviso se
cierra con la ✕ o solo a los 8 s y no vuelve a salir al recargar. Ya no se queda en el detalle con la pantalla vacía.

## AH. Detalle de una parada hecha: lo que registró el repartidor, solo lectura (30/11 · decisión de Alejandro)
«Ver detalle» de una parada «Hecha» muestra lo que marcó el repartidor al registrarla, sin poder cambiar nada: la hora y
quién; cuántas piezas y fotos (y en una entrega, lo cobrado y el medio); la **lista de piezas** (las agregadas marcadas
«agregada»); las **fotos** (al tocarlas se ven en grande); y la observación. Si no se pudo: qué pasó y su detalle. La ruta
del repartidor ahora trae las fotos (enlace temporal) y, en las entregas, la lista y el cobro.
Una vez «Hecha», la parada ya no muestra «Ver en el mapa», «Llamar» ni «Volver a la hoja de ruta» (se vuelve con la flecha).

## AI. Fin del día del repartidor: sin botones de regreso al taller (30/11 · decisión de Alejandro)
Se quitan «Volver al taller (ver en el mapa)» y el modo «taller» del mapa: el repartidor sabe volver. El cierre (CU-D07)
queda **solo para el reparto**, porque su fin es entregar cuentas (lo cobrado en efectivo/cheque y lo que no se entregó):
aparece «Volví al taller: entregar lo cobrado» recién cuando todas las entregas están registradas. Un día de **solo
recojos** no tiene cierre: al hacer el último, el día se ve «Terminada» con la nota «deje los muebles en el taller»
(el Administrador los recibe en Recepciones).

## AJ. El repartidor ve sus entregas de otros días (30/11 · reporte de Alejandro)
Una salida programada para mañana no se veía en la app del repartidor: «Hoy» solo muestra el día y «Mañana / Semana /
Fecha» solo leían recojos. Ahora esas vistas traen también las **entregas de sus salidas** (Programada, En ruta o
Cerrada; la cancelada no), primero en cada día y en el orden que planificó el Administrador, con el saldo a cobrar y
«Piezas que lleva». Sigue siendo **solo consulta**: la entrega se registra el día de la salida, desde «Hoy».

## AK. Acciones del día solo en la hoja de ruta (01/12 · decisión de Alejandro)
Regla: lo que cambia **todo el día** (validar la carga, iniciar el recorrido, volví al taller) va **solo en la hoja de
ruta**; el detalle de una parada y la tarjeta del mapa tienen solo lo de **esa parada** (hacer el recojo o la entrega,
llamar, ver en el mapa, ver detalle). Antes de iniciar, el detalle es solo para mirar, sin botones abajo, con la línea
«Primero valide la carga desde la hoja de ruta» o «Inicie el recorrido desde la hoja de ruta». Tampoco tiene «Volver a
la hoja de ruta»: para eso está la flecha. Evita iniciar la salida sin querer al entrar solo a mirar una parada.
El detalle de una parada «Hecha» tampoco tiene «Siguiente: parada N»: a la siguiente se va desde la hoja de ruta.

## AL. El repartidor no adjunta foto del pago (01/12 · decisión de Alejandro · validar con el asesor: cambia CU-D06)
Al registrar la entrega, el repartidor solo elige **cómo pagó** (efectivo, cheque o Zelle): sin foto del cheque ni
captura del Zelle, y sin los textos de ayuda debajo de cada medio. Motivo: el efectivo y el cheque se entregan en mano al
Administrador, y el Zelle lo confirma él contra el banco; la captura no prueba nada y trababa la entrega. El cobro sigue
«Por confirmar» hasta que el Administrador lo confirma. Se mantiene la **foto del mueble entregado** (prueba de la
entrega). No cambia el pago que **informa el cliente** desde su cuenta (ahí sigue el comprobante).

## AM. Hoja de ruta por tipo y avisos del repartidor (01/12 · decisión de Alejandro)
- **Pestañas «Entregas (n)» y «Recojos (n)»** en el lugar y con el estilo de «Lista / Mapa», **siempre visibles** (una
  pestaña sin paradas dice «Hoy no tiene recojos/entregas»). Cada una con su flujo:
  Entregas = validar la carga → en el orden de la ruta → al final «Volví al taller: entregar lo cobrado» (el cierre es del
  reparto; si faltan recojos, lo dice). Recojos = por hora, cada uno con «Hacer el recojo». El mapa pasa a ser un botón «Ver en el mapa» en cada pestaña (abre el de ese tipo).
- **Campana del repartidor** (cabecera, con el número sin leer) y su página «Avisos». Solo en la plataforma, sin correo,
  y solo lo que le cambia el trabajo: **nueva salida asignada**, **cambios en su salida** (pedido quitado, salida
  cancelada, «No estaré» del cliente) y **recojo nuevo** (el cliente lo agenda solo; va a todos los conductores, porque
  el recojo no tiene conductor asignado). Al tocar un aviso se marca leído y abre ese día. No se hizo el recordatorio
  diario (necesita tarea programada); reprogramar o cancelar un recojo todavía no existe en el sistema.

## AN. La ficha del pedido refleja la entrega (01/12 · reporte de Alejandro)
- **Traslado:** la línea de la entrega sale de su salida: «Programada / En ruta» (día y horario), «Entregada» (fecha y
  quién la registró), «No se pudo» (vuelve a «Por entregar») o «Por reprogramar» (se sacó de la salida).
- **Trabajo:** «Mueble en el taller» cambia a «En el camión» (en reparto) y a «Entregado el …».
- **Pagos:** lo que cobró el repartidor («Por confirmar») ya no se muestra como «al entregar · Pendiente»; la acción pasa
  de «Registrar pago» a «Confirmar pago». En Pedidos, el aviso dice «Pago por confirmar» en vez de «Debe $…».
- La ficha se vuelve a cargar sola al volver a la pestaña y cada minuto.
- La hoja de ruta del repartidor sigue mostrando el día después de cerrarlo (antes quedaba vacía): «Terminada».

## AO. El pedido pasa solo a «Cerrado» (01/12 · decisión de Alejandro · parte de C13)
Regla: **Entregado + saldo $0 + nada «Por confirmar» → Cerrado**, sin botón. Se revisa en los momentos en que puede
cumplirse: al registrar la entrega (si ya estaba pagado), al confirmar un pago en A5, al registrar un pago manual y al
pagar con tarjeta. Pasa por la máquina de estados (historial «Entregado y pagado en su totalidad» y bitácora) y el
cliente recibe «Pedido completo» (tipo `pedido_cerrado`). Un pedido cerrado va al Historial, ya no recibe pagos y cuenta
como pedido con historial para el adelanto del cliente (0 %). Los entregados de antes de esta regla se cierran al abrir
Pedidos. No bloquea reclamos (el plazo se cuenta desde la entrega). Pendiente para después: el comprobante final en PDF
(C13) y las fotos para archivar (H03).

## AP. «Lo llevo y lo recojo yo»: sin turnos, en el horario de atención (02/12 · decisión de Alejandro)
- **Sin turnos para dejar ni retirar el mueble** (son minutos y lo recibe cualquiera del taller). El horario de atención
  es el de **Parámetros › Horario de citas** (mañana y tarde): no hay un parámetro aparte.
- **Traslado (W2):** «Tráigalo al taller cuando acepte la cotización, en el horario de atención. Cuando esté listo, le
  avisamos para que lo retire.» Mis pedidos muestra la dirección del taller y ese horario.
- **Dejarlo:** igual que antes, el Administrador lo registra en Taller › Recepciones.
- **Retirarlo:** al terminar el trabajo, el pedido pasa solo de «Terminado» a **«Listo para retiro»** y el cliente recibe
  «Puede retirarlo en el taller (dirección) en el horario de atención: …». En la ficha, el Administrador marca
  **«Entregado en el taller»** → «Entregado»; si paga el saldo en ese momento se registra en Pagos, y con todo pagado el
  pedido se cierra solo (AO).

## AQ. Pagos del cliente: fraccionados, con tarjeta o Zelle (02/12 · decisión de Alejandro con el Administrador · validar con el asesor: cambia CU-C12)
- **Regla:** registra el pago quien recibe el dinero. Tarjeta en línea → confirmado al instante (pasarela). Zelle desde
  su casa → el cliente lo informa con **captura obligatoria** → «Por confirmar» → el Administrador lo confirma o rechaza
  al verlo en el banco. Efectivo o cheque → en persona al recibir o retirar: lo registra el Administrador (confirmado) o
  el repartidor («Por confirmar», AL).
- **Pagos fraccionados, sin mínimo** («son flexibles», Administrador): el cliente elige cuánto paga ahora (viene con todo
  lo que falta; máximo, lo que debe sin contar lo «Por confirmar»), y el resto lo paga después o al recibir/retirar.
  No se usa el 40 % como mínimo: el adelanto es la garantía antes de empezar, no una regla del saldo. Si después hay
  pagos muy chicos con tarjeta, se agrega un mínimo fijo como parámetro.
- **Pantalla W5:** «¿Cuánto quiere pagar ahora?» + Tarjeta o Zelle. Se quitaron «Cuenta bancaria (ACH)» (no existía),
  «Cheque con foto» y el detalle de Efectivo; queda una línea: «También puede pagar en efectivo o cheque al retirarlo en
  el taller / al recibirlo, al repartidor».
- **«En curso» (W6a):** un pedido «Entregado» con saldo sigue ahí («Ya lo retiró. Le falta pagar $X» + «Pagar el saldo»,
  o «su último pago está en revisión»); al quedar pagado se cierra solo (AO) y sale de «En curso».
- Pendiente: el correo o teléfono real de Zelle de Garwood (hoy dice «[correo o teléfono Zelle]»).

## AR. Limpieza de Mis pedidos y Pagos (02/12 · lista de Alejandro)
- **«Solicitar cancelación»** ya no aparece desde que el trabajo terminó (Terminado, En reparto, Listo para retiro,
  Entregado). Antes sigue igual; como la solicitud en línea (C15) no existe, dice «Avísenos en el taller: calculamos el
  cargo con usted».
- **Sin teléfono del taller ni «llámenos»** en ninguna pantalla ni mensaje al cliente (se quitó «Llamar al taller ·
  (908) 555-0110»): las salidas son «envíe una nueva solicitud», «escríbalas al responder» o «puede pagarlo en el taller».
- **Registrar pago (A5):** sin los campos «Concepto» (lo decide el sistema: adelanto o saldo) ni «Referencia».

## AT. Las piezas se validan antes de salir, no en la casa del cliente (02/12 · decisión de Alejandro)
- **Validar la carga (D2):** el repartidor marca **cada pieza de cada pedido** al subirla (la lista que confirmó el taller
  al recibir el mueble), con el avance «Subidas 2 de 4». La ruta de entregas empieza solo con **todos los pedidos
  cargados o sacados** («Falta alguna» → sacar de la ruta). Al iniciar, lo cargado de cada pedido queda en la bitácora
  de la salida (`salida_iniciada` → `carga`).
- **En la entrega (D4):** ya no se revisa pieza por pieza; la lista se ve solo como referencia y basta con un toque:
  «El cliente recibió las N piezas». Si algo no cuadra, «Registrar incidencia». Luego la foto (prueba) y el cobro.
- Los recojos no cambian: el camión sale vacío y las piezas se cuentan al recoger.

## AU. Los recojos no dependen de la carga ni de «Iniciar» (02/12 · decisión de Alejandro)
- El día tenía un solo estado (Sin iniciar → En ruta → Terminada) y «Hacer el recojo» esperaba «En ruta»; con entregas
  eso obligaba a validar la carga antes de un recojo que no tiene nada que cargar. Ahora cada flujo va por su lado:
  **entregas** = validar la carga → iniciar salida → hacer la entrega (sin cambios); **recojos** = cada uno se puede
  hacer **siempre en su día**, sin carga ni «Iniciar» (el servidor ya lo permitía: solo exige que sea de hoy).
- Se quita «Iniciar el recorrido» de los días de solo recojos (reemplaza lo dicho en AK) y el aviso «Para empezar,
  valide la carga en "Entregas"» de la pestaña Recojos. En Recojos, abajo: «Ir a [cliente] · hora» al próximo pendiente.
- El GPS del mapa («Faltan X mi») se enciende con el reparto en ruta o al abrir el viaje a un recojo.

## AV. Mis pedidos · Anteriores con datos reales (05/12 · CU-H06)
- **Qué muestra:** los pedidos del cliente **Cerrados** (entregados y pagados) y **Cancelados**
  (`GET /api/solicitudes/pedidos/anteriores`, solo rol Cliente y solo los suyos, RG-07). Un «Entregado» con saldo sigue
  en «En curso» (AQ) hasta cerrarse solo (AO).
- **Tarjeta:** código · servicio, muebles, fecha de entrega (o de cancelación), telas, piezas, plazo de reclamo, estado
  y total pagado con sus medios; fotos de antes (la de su solicitud) y después (la del mueble entregado), si existen.
- **Panel:** qué se hizo (actividades de la cotización), tela y yardas, piezas, traslado, tiempo total, «Cómo fue su
  pedido» (pasos del historial en palabras del cliente), pagos confirmados con su recibo, documentos (recibos y
  comprobante final; los PDF siguen pendientes, C13) y reclamos.
- **Reclamo:** hasta `reclamo.plazo_dias` (7) días desde la entrega; con el plazo abierto aparece «Reportar un
  problema» (el módulo de reclamos A19 todavía no existe). Cancelado: no aplica.
- Búsqueda, filtros (mueble, servicio y año, con opciones sacadas de sus pedidos) y orden, como en el prototipo.
  Nunca costos, márgenes ni precio sugerido (RG-08).

## AW. «Repetir trabajo» del cliente (05/12 · CU-H05 · decisión de Alejandro)
- Desde un pedido de «Anteriores», «Repetir trabajo» abre «Nueva solicitud» (`/cliente/solicitud?repetir=PED-XXXX`)
  **precargada** con lo vigente de ese pedido: tipo de mueble y cantidad, servicio, acabado, medidas, telas usadas (si
  siguen activas en el catálogo → «Elegir del catálogo», sin cita; si la trajo o no llevaba, igual que antes) y traslado
  con su dirección guardada. El cliente cambia lo que quiera. Los precios no se copian: se cotiza con los de hoy.
- Arriba, un recuadro «Basado en su pedido PED-XXXX» con las fotos de antes y después, **solo de referencia**.
- **Las fotos no se reutilizan:** la solicitud pide, como siempre, fotos de cómo está el mueble hoy (la cotización
  depende del estado actual).

## AX. W9 Reclamos del cliente: diseño (05/12 · rediseñado el mismo día · solo pantalla, sin backend)
- **Una columna y una tarea a la vez** (cómodo en el celular), en tres vistas con la dirección propia:
  1. **Lista:** «Puede reportar» (sus pedidos **reales** de Anteriores dentro del plazo de 7 días, cada uno con foto,
     plazo y «Reportar un problema») y «Sus reclamos» (tarjetas con estado y qué sigue). Sin reclamos de ejemplo a la
     vista: «Ver un ejemplo» los carga solo para mostrar el diseño.
  2. **Reportar** (`?nuevo=PED-XXXX`): 1 ¿Qué pedido? (tarjetas con foto) · 2 ¿Qué pasó? (Costura o tela · Falta una
     pieza · Daño en el traslado · Otro, botones de 52 px) · 3 Cuéntenos (obligatorio) · 4 Fotos (recomendado) ·
     Enviar. En el celular los botones quedan fijos abajo.
  3. **Detalle** (`?ver=REC-XXXX`): primero la **respuesta del taller** («Lo arreglamos»: qué haremos, costo, recojo y
     devolución · o el motivo si no procede · o «Lo estamos revisando»), luego «En qué va» (línea vertical) y «Lo que
     nos envió».
- «Reportar un problema» en Anteriores abre directo el paso de reportar con ese pedido. Sin teléfono (AR).
- Clases con prefijo `rcl-` (el prefijo `rc-` es de Recepciones y los estilos son globales).
- Falta el módulo A19: guardar, revisar, reposición (OT) y parada de recojo por reclamo.

## AY. A12 Historial del Administrador (05/12 · CU-H04, H07)
- **Trabajos (datos reales):** los pedidos **Cerrados y Cancelados de todos los clientes** (`GET /api/admin/historial`,
  solo Administrador), con el mismo contenido que ve el cliente en Anteriores más quién es el cliente (nombre, teléfono,
  ciudad). Sin costos internos (RG-08).
- **Búsqueda en una sola barra** (H04): cliente, teléfono (por dígitos), mueble, tela o código, sin tildes ni
  mayúsculas; filtros por mueble, servicio, fecha (últimos 3 meses · este año · años anteriores) y estado; orden.
- **Ficha al costado:** antes / después, cliente, tela, entrega y tiempo, piezas y traslado, total y medios, qué se
  hizo, «Lo que pasó» (se arma solo) y pagos con recibo; «Abrir la ficha del pedido».
- **Folders en papel (H07): solo diseño** (escanear la orden + datos mínimos + avance). Falta la tabla
  `folder_digitalizado` y que esos trabajos aparezcan en la búsqueda como «Folder».

## AZ. A17 Clientes: pantalla aparte, diseño (05/12 · CU-H01, H02 · sin backend todavía)
- Se mantiene como pantalla propia: es la vista **por persona** (Historial es por trabajo y Pedidos por pedido en curso)
  y cubre H01 (registrar) y H02 (actualizar o desactivar).
- **Lista:** búsqueda por nombre, teléfono (dígitos) o correo y filtros Todos · Con saldo · Con pedidos en curso ·
  Inactivos; cada cliente muestra cuántos pedidos tiene en curso y cuánto debe.
- **Expediente:** cabecera (cliente desde, por dónde se registró, Editar datos / Desactivar) · cifras (en curso,
  trabajos terminados, saldo y lo «por confirmar») · contacto y direcciones · pedidos y solicitudes como **enlaces** a sus
  pantallas (no se copian) · adelanto sugerido de su próxima cotización · estado de cuenta (total, pagado, saldo y
  movimientos; sin costos internos).
- **Desactivar** pide motivo y no se permite con pedidos en curso (RG-03: nada se borra). **Registrar cliente**
  (llamada o visita): nombres y apellidos, teléfono de EE. UU., correo y dirección opcionales; con correo le llega la
  invitación; avisa si el teléfono o el correo ya existen. ~~Sin selector Persona/Empresa (decisión Y).~~ Corregido
  en **BC** (12/12): sí lleva el selector, como A3.
- **Rediseño (05/12):** la lista pasa a una **tabla a todo el ancho** con pestañas Activos · Con saldo · En curso ·
  Inactivos (cada una con su número), búsqueda y orden (nombre, saldo, más reciente), para comparar clientes de un
  vistazo. El expediente se abre en un **panel lateral** con pestañas Resumen · Pedidos · Pagos, así no se pierde la
  lista. «Desactivar cliente» queda **aparte, al final** (lejos de «Editar datos») para evitar errores. «Nuevo cliente»
  se abre en el mismo panel y avisa al escribir si el teléfono o el correo ya existen. En celular la tabla se vuelve
  lista y el panel ocupa toda la pantalla.
- **Backend conectado (05/12):** `GET /api/admin/clientes/todos` (tabla) y `/:id` (expediente), `POST /` (registrar),
  `PATCH /:id` (editar), `POST /:id/desactivar` y `/:id/reactivar`. Solo el Administrador; todo queda en la bitácora.
  - El saldo suma los pedidos no cancelados (total − pagos confirmados), igual que Pagos; sin costos internos (RG-08).
  - **Registrar:** el mismo registro de A3; nombres y apellidos por separado; no se repite ni el teléfono ni el correo; con
    correo se le crea la cuenta y le llega la invitación; la dirección queda como principal; «¿Cómo nos contactó?»
    (teléfono o taller).
  - **Editar:** nombres, apellidos y teléfono. El correo **no** se cambia aquí: con él entra a su cuenta y lo cambia el
    cliente desde Mi perfil (E.1.4).
  - **Desactivar:** motivo obligatorio (se guarda en la bitácora; no hace falta migración) y bloqueado con pedidos en
    curso. Inactivo, **ya no puede entrar a su cuenta** y su sesión abierta deja de renovarse; reactivado, vuelve a entrar.
- Pendiente: agregar correo a un cliente que se registró sin él (hoy solo desde una solicitud nueva) y editar direcciones
  desde el expediente.

## BA. Impuesto a las ventas en la cotización (12/12 · pedido del asesor · CU-C08)
- El asesor pidió tener en cuenta los impuestos. Se cobra el **sales tax de New Jersey (6.625 %)**, guardado en
  Parámetros (`impuesto.venta_pct`, grupo «Cotización y pagos», editable por el Administrador; RG-04).
- **Sobre todo el total:** servicio (materiales y mano de obra) + transporte. **Se suma aparte:** servicio + transporte +
  impuesto = total. Redondeado al centavo. **Sin clientes exentos** por ahora.
- Se calcula **una sola vez, en la cotización**, y se congela con ella (`cotizacion.impuesto_pct` e `impuesto`). El
  adelanto, los pagos en partes, el saldo y el cierre automático salen de ese total, así que ya lo llevan incluido.
- **No se usa Stripe Tax:** solo vería los cobros con tarjeta (no el efectivo, el cheque ni el Zelle), calcularía el
  impuesto en cada cobro (un pago en partes lo duplicaría), cobra una comisión aparte y NJ tiene una sola tasa.
- Se muestra en el panel de precio de «Solicitudes y cotizaciones», en la cotización del cliente (W4) y en la ficha del
  pedido. Las cotizaciones publicadas antes del 12/12 quedan como estaban (impuesto $0, sin línea).
- Parámetros acepta hasta 3 decimales en los porcentajes (6.625).
- Por confirmar con el dueño o su contador: si algún cliente es exento (por ejemplo, con certificado de reventa).

## BB. Anticipación mínima de la cita en el local (12/12 · decisión de Alejandro · CU-C03, C04)
1. **Problema:** a las 10:59 el cliente podía tomar el turno de las 11:00 del mismo día.
2. **Regla:** el cliente toma un turno en el local solo si empieza al menos **`cita.anticipacion_min` minutos** después
   de la hora actual de New York (valor inicial **120 min**, en Parámetros › Agenda y despacho; 0 = cualquier turno que
   aún no empezó). Es parámetro y no un valor fijo, igual que `recojo.dias_anticipacion_min` (RG-04).
3. **Dónde se aplica:** en los turnos libres que ve el cliente (W3 y reprogramar) y, otra vez, en el backend al
   confirmar: «Las citas en el local se piden con al menos 2 horas de anticipación. Elija un turno más tarde.».
4. **El Administrador queda exento** (A2, A3 y solicitudes registradas por él): solo se valida que el turno no haya
   empezado, para atender al cliente que llama o llega al local.
5. La visita a domicilio no cambia: sigue desde el día siguiente.
6. **Reprogramaciones del cliente (cita en el local):** por su cuenta puede reprogramar hasta
   **`cita.reprogramaciones_cliente`** veces (valor inicial **1**). Después, el botón «Reprogramar» se cambia por
   «Ya usó su reprogramación · comuníquese con el taller» y el backend lo rechaza. Solo cuentan los cambios que hizo el
   cliente: lo que mueve el Administrador no le resta. La reprogramación tras una inasistencia sigue aparte
   (`cita.reprogramaciones_inasistencia`). En W3, «Reprogramaciones» muestra «1 de 1» (y «· 1 por
   inasistencia» si corresponde) en lugar de «Ninguna».
7. **Plazo para reprogramar o cancelar:** el cliente cambia o cancela la cita en el local hasta
   **`cita.anticipacion_min` antes del turno** (el mismo parámetro del punto 2). Después ve «Faltan menos de 2 horas
   para su cita: comuníquese con el taller». El Administrador puede hacerlo hasta que empiece.

## BC. A17 «Nuevo cliente»: persona o empresa (12/12 · decisión de Alejandro · CU-H01)
1. **Problema:** A17 registraba a todos como persona (valor fijo en el backend), mientras que el registro de cuenta y A3
   sí preguntan el tipo. Un hotel quedaba sin nombre legal ni EIN, y eso afecta el nombre que se muestra y el comprobante
   (C13). La nota de AZ («sin selector, decisión Y») era una mala lectura: Y.1 lo quitó de **Mi perfil** porque lo decide
   el taller.
2. **Ahora:** «Nuevo cliente» tiene el selector **Persona / Empresa** con los mismos campos y reglas que A3 (una sola
   validación en el backend, `revisarTipoCliente`):
   - persona: nombres, apellidos, teléfono; correo opcional;
   - empresa: nombre legal, EIN (12-3456789, no se repite), persona de contacto (apellido opcional), teléfono y
     **correo de trabajo obligatorio**.
3. **El tipo se elige solo al registrar y no se edita** («Editar datos» sigue con nombres, apellidos y teléfono): cambiarlo
   descuadraría los comprobantes ya emitidos. El formulario lo advierte junto al selector. Si con el uso los errores de
   tipo resultan frecuentes, se evaluará permitir el cambio solo mientras el cliente no tenga cotizaciones ni pedidos.

## BD. A17 «Nuevo cliente»: dirección obligatoria con mapa y sin «¿Cómo nos contactó?» (12/12 · decisión de Alejandro)
1. **Sin «¿Cómo nos contactó?»:** no aportaba. El cliente registrado desde A17 queda con `canal_registro = local`
   («se registró en el taller»). A3 sigue guardando el canal de cada solicitud.
2. **Dirección obligatoria** para persona y empresa (backend y pantalla). Debajo del campo hay un **mapa pequeño**:
   - al elegir una sugerencia de Google, el pin se mueve a esa dirección;
   - al tocar el mapa, se busca la dirección de ese punto (OpenStreetMap) y llena el campo;
   - si se reescribe la dirección a mano, se quita el pin.
   El punto se guarda en `direccion.latitud/longitud` (dirección principal) para el transporte y el repartidor. Sin
   clave de Google se muestra el campo de texto y el mapa ilustrado, como en W2.
3. **Correo:** se mantiene **opcional para persona** (hay clientes que no usan correo; sin él no tiene cuenta web ni
   avisos por correo, y el taller lo atiende por teléfono) y **obligatorio para empresa** (ahí llegan la cotización y
   los comprobantes).

## BE. W1 Inicio: página pública (06/12 · Jesús)
- **Ruta `/`** (antes redirigía a `/acceso`): se ve sin sesión. Botones: sin sesión, «Solicitar cotización» → `/registro`
  (al crear la cuenta abre W2), «Iniciar sesión» → `/acceso`, «Ver mis pedidos» → `/cliente/pedidos`. Con sesión de
  cliente van directo a W2 y a Mis pedidos; el personal ve un solo botón a su zona (RG-07).
- **Datos públicos:** `GET /api/publico/inicio`, sin sesión y solo lectura: telas **activas y en la web** (las de W2: nombre,
  familia, código y color; nunca precio ni stock, RG-08), horario de atención (Parámetros › Horario de citas, AP; lunes a
  sábado como la Agenda) y `taller.direccion`. El pie ya no dice «Garwood, NJ» ni «lunes a viernes 9:30–17:00».
- **Antes y después:** dibujos de referencia, no fotos de clientes.
- **Textos del prototipo corregidos:** adelanto sin 40 % fijo y pago con tarjeta o Zelle, fraccionado (AQ); sin
  «reprogramar hasta 24 h» (es un parámetro y ahora es «No estaré», AD.1); «o lo retira en el taller» (AP); sin «igual a la
  actual» en la tela (A.6) y con la visita sin costo; daño oculto sin «solo paga lo ya hecho» (la V2 aún no existe);
  «cuenta a nombre de su empresa» (el registro sí ofrece Empresa; Y solo la quitó de Mi perfil); sin el campo de correo
  falso en «¿Ya tiene un pedido?».

## AS. Usuarios y seguridad: sin «Dispositivo» (02/12 · decisión de Alejandro)
Se quita el campo «Dispositivo» (Computadora / Celular / Tablet) de «Crear usuario», de la edición del usuario y de la
tabla: no cambia nada en el sistema (cada rol ya abre su vista: el taller y el repartidor en la app del personal). La
columna `usuario.dispositivo` queda en la base, opcional, con los datos que ya tenía (sin migración).

## F. Pendientes por confirmar con el dueño (vía Alejandro)
- Duración real de la cita para ver telas (prototipo: 30 min).
- Límite de distancia para la visita a domicilio gratuita.
- Tarifas reales de transporte por tamaño de carga.
- **Tela que se arruina o no alcanza durante el trabajo (pendiente, 26/11; ver S.8).** Por la trayectoria de la empresa es
  raro, así que no se registra en el taller: el tapicero pausa con **«Espera de tela»** (ya existe). Falta decidir:
  - **Quién paga.** Propuesta: la empresa, si la tela es suya y se dañó en el taller o se midió mal (el precio aceptado
    solo cambia por daño oculto, V2); el proveedor, si vino fallada; si la tela es **del cliente** y no alcanza, el
    cliente trae más (antes se había propuesto recotizar con V2: decidir). Si la del cliente **se daña en el taller**:
    ¿la empresa la repone o compensa?
  - **Pedir tela extra para un pedido.** Hoy la tela se encarga **solo al generarse el pedido**; desde que el taller ya
    no registra la tela, el Administrador **no puede pedir más desde el sistema**. Propuesta: un botón «Pedir más tela
    para este pedido» (tela y yardas) en la **ficha del pedido** o en **Reponer**; el encargo extra deja registrado el
    costo del error para la evaluación (A11). Mientras tanto se resuelve por fuera del sistema, con la orden en pausa.
- Si "¿Qué tela busca?" es obligatorio u opcional (y si "¿Qué tela trae?" es opcional).
- Fotos y códigos reales de las telas: están en los libros del dueño; por ahora el catálogo usa datos de prueba.

## G. Por decidir en el equipo (reunión del 08/11)
- A3: quitar «Pedírselas por enlace» y el estado «Esperando fotos».
- A3: «¿Por dónde se comunicó?» como lista desplegable en vez de tarjetas.
- Supabase desde ahora o recién en Tesis 2 (hoy se trabaja en local con Docker).
