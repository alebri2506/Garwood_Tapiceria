# Guía de diseño de GARWEB

Reglas para que las pantallas se vean sobrias y profesionales, sin perder la paleta ni el estilo del prototipo.
**Se aplicaron primero en A1 Panel de hoy y A21 Estadísticas** (`frontend/src/features/panel/`).
Desde el 06/12/2026 hay una **base común para todas las pantallas del administrador** al final de
`frontend/src/app/layout/admin.css` (solo dentro de `.main`): tarjetas de 12 px sin sombra, títulos de sección en
Inter 600, cifras en Inter 600, encabezados de tabla sin mayúsculas y vacíos en una línea. Lo que cada módulo
define con sus propias clases se va pasando por tandas. El portal del cliente tiene su propia base al final de
`frontend/src/app/layout/cliente.css` (solo dentro de `.wmain`), y en sus pantallas se cambió solo la presentación:
las notas siguen visibles porque al cliente le sirven a la vista. La app del taller y del conductor (`shared/movil/movil.css`,
`taller.css`, `conductor.css`) también se pasó solo en presentación: superficies de 12 px sin sombra y cifras en Inter 600.
Jakarta se queda en el título de la barra y en la marca, y la sombra en lo que flota (hoja inferior, aviso, marcadores y
tarjetas sobre el mapa).

La regla general: **cambia la presentación, no el contenido ni los flujos.** Los textos, estados y nombres siguen
siendo los del prototipo y de `decisiones-recientes.md`.

## 1. Paleta
- No cambia. Se usan solo los tokens de `frontend/src/shared/styles/tokens.css` (`--primary`, `--ink`, `--ink-muted`,
  `--line`, `--surface`, `--surface-sunken`, `--success-ink`, `--warning-ink`, `--danger-ink`…), que ya tienen su
  versión clara y oscura.
- Nada de colores fijos (`#…`) en las pantallas, salvo los de las telas reales.
- El color **significa algo**: verde = subió o está bien, rojo = bajó o falla, ámbar = revisar.
  Una cifra en $0 o sin cambio va en gris o en el color normal del texto, no resaltada.

## 2. Letra
| Uso | Letra | Peso | Tamaño |
|---|---|---|---|
| Título de la página (h1) | Plus Jakarta Sans | 700 | 32 px (24 px en celular), espaciado −0.02em |
| Título de sección (h2) | Inter | 600 | 16 px |
| Cifras grandes (KPI) | Inter | 600 | 28 px, con números tabulares (`.num`) |
| Texto normal | Inter | 400/500 | 14–15 px |
| Notas y pies | Inter | 400 | 12–13 px, `--ink-muted` |

- Plus Jakarta Sans queda **solo para el título de la página**. Usarla en todos los títulos y cifras era lo que más
  delataba una pantalla hecha con IA.
- Sin MAYÚSCULAS con letras espaciadas en encabezados de tabla o ejes: en minúscula, 12 px, gris.
- Las fuentes solo traen 400/500/600/700 (Inter) y 600/700/800 (Jakarta). No usar pesos intermedios.

## 3. Superficies, radios y sombras
- **Una superficie por bloque grande**, con las secciones separadas por **líneas de 1 px** (`--line`), en lugar de
  muchas tarjetas sueltas. En el Panel: «Atención ahora», la franja de cifras y el tablero.
- El tablero tiene 2 columnas que pasan a 1 en pantallas angostas (`@container main`).
- Radio de **12 px** (`--radius-md`) en superficies; 8 px en lo pequeño (selector, nota de ayuda, tooltip).
  Nada de cajitas dentro de cajitas.
- **Sombra solo en lo que flota** sobre el resto: la nota de ayuda abierta y el tooltip del gráfico.
- El tono de un aviso se marca con una franja de 3 px a la izquierda y el ícono, no con un borde de color alrededor.

## 4. Cifras y comparaciones
- Porcentajes con espacio que no se corta: `pct(38)` → «38 %» (en `vista.ts`). Nunca `38%` ni `38 %` con espacio común.
- Dólares con `dolares()` → «$1,340» (la empresa está en EE. UU.).
- Fechas y nombres de días y meses con `Intl` (en `vista.ts`), no con listas escritas a mano.
- Una comparación es **una línea**: «+9 % vs. 1–13 sep ($58,600)». Si no hay datos de un periodo, se dice **una vez**
  arriba de la página, no en cada cifra.
- Un contador en cero dice «0 · Ninguna hoy», nunca «0 de 0» ni una barra vacía.
- Sin barras de progreso decorativas: solo donde la proporción es el dato (formas de pago, rankings).

## 5. Vacíos, ayudas y carga
- Lo vacío se dice **en una línea gris**, sin caja ni ilustración: «Sin citas hoy.», «Todo el material alcanza.».
- Las explicaciones (qué es «Reservado», cómo se calcula el margen, qué pagos se confirman solos) van en la **ayuda**:
  el ícono «i» junto al título (`shared/ui/Ayuda.tsx`, con `details`/`summary`; se abre con clic, Enter o Espacio
  y se cierra con Escape o con un clic fuera).
  No se dejan como párrafos sueltos debajo de cada bloque.
- **Excepción:** la nota que dice **qué pasa al pulsar el botón de al lado** se queda visible junto a ese botón
  (por ejemplo «Si no asiste, el cliente puede reprogramar una vez; la segunda inasistencia vence la solicitud»),
  igual que las instrucciones del paso en curso de un asistente. Esconderlas haría decidir sin esa información.
- Si la nota no cabe a la derecha (panel lateral), se abre sola hacia la izquierda.
- Cargando: una línea «Cargando…» con `role="status"`. Error: `Alert` con botón «Reintentar».

## 6. Interacción y accesibilidad (AA)
- Todo enlace o botón tiene foco visible: contorno de 2 px en `--primary`.
- Lo que se elige en la pantalla y conviene conservar va en la dirección (por ejemplo `?grafico=dia` en Estadísticas):
  se puede recargar o compartir sin perderlo.
- Lo ya hecho (citas atendidas) va en gris, **no con transparencia**: la transparencia baja el contraste por debajo de AA.
- Botones con estado `:hover`; animaciones cortas y desactivadas con `prefers-reduced-motion`.
- Desde 360 px: las tablas entran completas (los nombres se parten en renglones), sin columnas escondidas a la derecha.

## 7. Tono de los textos
- Español claro, sin tecnicismos, como en el prototipo. Frases cortas que dicen qué pasa y qué hacer.
- Sin frases de relleno debajo del título («Primero, lo que necesita una decisión suya»): el título y los datos bastan.
- Sin «atrasado» ni fecha prometida (decisiones S): «lleva 18 días en producción · más de 14 días, el plazo de Parámetros».

## 8. Cómo aplicarla en otro módulo
1. Envolver la pantalla en una clase propia con prefijo, para no afectar a las demás.
2. Reemplazar tarjetas sueltas por una superficie con secciones y líneas.
3. Pasar los títulos de sección y las cifras a Inter 600; dejar Jakarta solo en el h1.
4. Mover las notas explicativas a la ayuda «i».
5. Revisar en 1440 y 360 px, claro y oscuro.
