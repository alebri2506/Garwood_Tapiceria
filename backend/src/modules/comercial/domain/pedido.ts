// Máquina de estados del pedido (RG-09: un solo ciclo, visible para todos · decisiones P, 22/11). Depende del TIPO de
// pedido, que sale de su solicitud:
//  - conMueble: el cliente tiene un mueble que hay que traer al taller (retapizado, espuma, estructura). Si TODOS sus
//    muebles son «fabricación a medida», no hay mueble que recoger: el pedido empieza esperando el material.
//  - delivery: el taller recoge y entrega (camión). Si no, el cliente lo trae y lo retira en el taller.
// Ningún módulo cambia el estado de un pedido sin pasar por aquí (el backend lo valida; CLAUDE.md §5).

export const ESTADOS_PEDIDO = [
  'Generado', 'Esperando mueble', 'Esperando material', 'Listo para producir', 'En producción', 'En pausa', 'Terminado',
  'En reparto', 'Listo para retiro', 'Entregado', 'Cerrado', 'Cancelado',
] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export interface TipoPedido {
  /** Hay mueble del cliente que traer al taller (no es todo fabricación a medida). */
  conMueble: boolean;
  /** El taller recoge y entrega; si no, el cliente lo trae y lo retira. */
  delivery: boolean;
}

/** Con al menos un mueble que no sea fabricación, hay mueble del cliente que traer. */
export const tipoDePedido = (servicios: string[], traslado: string | null): TipoPedido => ({
  conMueble: servicios.some((s) => s !== 'fabricacion'),
  delivery: traslado === 'delivery',
});

/** Al nacer: con mueble, espera el mueble; fabricación a medida, espera el material (la tela se encarga). */
export const estadoInicial = (t: TipoPedido): EstadoPedido => (t.conMueble ? 'Esperando mueble' : 'Esperando material');

/** Ya no recibe cambios: pasa al Historial. */
export const ESTADOS_FINALES: EstadoPedido[] = ['Cerrado', 'Cancelado'];

// Transiciones posibles para cualquier tipo; `siguientes` quita las que no aplican al tipo del pedido.
const TRANSICIONES: Record<EstadoPedido, EstadoPedido[]> = {
  Generado: ['Esperando mueble', 'Esperando material', 'Listo para producir', 'Cancelado'],
  // Llegó el mueble: con todo el material pasa a producir; si falta algo, espera el material.
  'Esperando mueble': ['Listo para producir', 'Esperando material', 'Cancelado'],
  'Esperando material': ['Listo para producir', 'Cancelado'],
  // Si al revisar falta algo (p. ej. tela dañada), vuelve a esperar material.
  'Listo para producir': ['En producción', 'Esperando material', 'Cancelado'],
  'En producción': ['En pausa', 'Terminado', 'Cancelado'],
  'En pausa': ['En producción', 'Cancelado'],
  Terminado: ['En reparto', 'Listo para retiro', 'Cancelado'],
  // Entrega fallida: vuelve a «Terminado» para otra salida. En ruta ya no se cancela (CU-C15: antes de la entrega).
  'En reparto': ['Entregado', 'Terminado'],
  'Listo para retiro': ['Entregado', 'Cancelado'],
  Entregado: ['Cerrado'],
  Cerrado: [],
  Cancelado: [],
};

/** Los estados a los que puede pasar un pedido de este tipo desde su estado actual. */
export function siguientes(estado: EstadoPedido, t: TipoPedido): EstadoPedido[] {
  return (TRANSICIONES[estado] ?? []).filter((n) => {
    if (n === 'Esperando mueble' && !t.conMueble) return false;
    if (n === 'En reparto' && !t.delivery) return false;
    if (n === 'Listo para retiro' && t.delivery) return false;
    return true;
  });
}

export const puedePasar = (de: EstadoPedido, a: EstadoPedido, t: TipoPedido) => siguientes(de, t).includes(a);

/**
 * Fase del tablero A6: 0 Por empezar · 1 En el taller · 2 Para despacho · 3 Entregados (con saldo o por cerrar).
 * Los finales (Cerrado, Cancelado) no se muestran en A6: están en el Historial.
 */
export function faseDe(estado: EstadoPedido): 0 | 1 | 2 | 3 | null {
  switch (estado) {
    case 'Generado': case 'Esperando mueble': case 'Esperando material': case 'Listo para producir': return 0;
    case 'En producción': case 'En pausa': return 1;
    case 'Terminado': case 'En reparto': case 'Listo para retiro': return 2;
    case 'Entregado': return 3;
    default: return null;
  }
}

/** La línea de tiempo del pedido según su tipo (A6b y W6a): los pasos que de verdad recorre. */
export function cicloDe(t: TipoPedido): string[] {
  return [
    'Confirmado',
    t.conMueble ? (t.delivery ? 'Recojo del mueble' : 'Mueble en el taller') : 'Materiales',
    'Listo para producir',
    'En producción',
    'Terminado',
    t.delivery ? 'En reparto' : 'Listo para retiro',
    'Entregado',
    'Cerrado',
  ];
}

/** En qué paso de `cicloDe` está un estado (Cancelado: el paso donde quedó no se sabe aquí → 0). */
export function pasoDe(estado: EstadoPedido): number {
  switch (estado) {
    case 'Generado': return 0;
    case 'Esperando mueble': case 'Esperando material': return 1;
    case 'Listo para producir': return 2;
    case 'En producción': case 'En pausa': return 3;
    case 'Terminado': return 4;
    case 'En reparto': case 'Listo para retiro': return 5;
    case 'Entregado': return 6;
    case 'Cerrado': return 7;
    default: return 0;
  }
}

export const esEstadoPedido = (x: string): x is EstadoPedido => (ESTADOS_PEDIDO as readonly string[]).includes(x);
