// A13 Salidas (CU-D01 y D02 · decisiones AC). Con backend, los datos vienen de `/api/admin/salidas` (salidasApi.ts);
// sin VITE_API_URL se usan estos datos de ejemplo.
//  - «Por entregar»: pedidos **Terminados** cuyo cliente pagó el delivery (los de retiro en el taller no aparecen).
//  - El Administrador marca varios a la vez y los asigna a una salida (un trayecto del camión grande, sin límite de carga).
//  - Horario de la salida según el horario del taller (Parámetros): mañana o tarde (sin «todo el día», decisiones AC).
//    A todos los clientes de esa salida se les dice ese rango, que es solo de referencia: no limita cuántos pedidos van.
import type { Punto } from '../conductor/rutas';

export const TALLER = { direccion: '469 South Avenue E B, Westfield, NJ 07090', ubicacion: { lat: 40.6515, lng: -74.3232 } };

/** Horario del taller (parámetros `taller.franja_manana` y `taller.franja_tarde`). */
export const HORARIO = { manana: { desde: '09:00', hasta: '12:00' }, tarde: { desde: '15:00', hasta: '17:00' } };
/** Aviso de pedido terminado sin salida (parámetro `despacho.dias_aviso_terminado`). */
export const DIAS_AVISO = 7;

export type Horario = 'manana' | 'tarde';
export const HORARIOS: { id: Horario; titulo: string; rango: string }[] = [
  { id: 'manana', titulo: 'Mañana', rango: `${HORARIO.manana.desde} – ${HORARIO.manana.hasta}` },
  { id: 'tarde', titulo: 'Tarde', rango: `${HORARIO.tarde.desde} – ${HORARIO.tarde.hasta}` },
];

export interface PorEntregar {
  codigo: string;
  cliente: string;
  telefono: string;
  mueble: string;
  direccion: string;
  ciudad: string;
  /** null si la dirección no tiene punto en el mapa. */
  ubicacion: Punto | null;
  /** Las que confirmó el taller al recibir el mueble (A18); null si nadie las contó. */
  piezas: number | null;
  lista?: { nombre: string; cantidad: number }[] | null;
  /** Saldo a cobrar en la entrega (0 = pagado). */
  saldo: number;
  /** Días desde que se terminó. */
  dias: number;
  /**
   * Prioridad (decisiones AC): el pedido ya estaba en una salida y no se entregó, así que el cliente lleva más tiempo
   * esperando. Es una marca, no un estado del pedido (sigue «Terminado»): va primero en la lista y ya viene marcado.
   */
  prioridad?: MotivoPrioridad | string | null;
}

export type MotivoPrioridad = 'Pidió otra fecha' | 'No se pudo entregar' | 'Salida cancelada' | 'Quitado de una salida';

export const POR_ENTREGAR: PorEntregar[] = [
  { codigo: 'PED-0076', cliente: 'Laura Méndez', telefono: '+19735550142', mueble: 'Sofá de 3 cuerpos', direccion: '48 Park St', ciudad: 'Montclair', ubicacion: { lat: 40.8126, lng: -74.216 }, piezas: 9, saldo: 684, dias: 9 },
  { codigo: 'PED-0079', cliente: 'Emily Stone', telefono: '+19735550177', mueble: 'Sillón', direccion: '12 Belleville Ave', ciudad: 'Bloomfield', ubicacion: { lat: 40.8068, lng: -74.1854 }, piezas: 2, saldo: 0, dias: 5 },
  { codigo: 'PED-0081', cliente: 'J. Ortega', telefono: '+19735550190', mueble: '4 sillas de comedor', direccion: '210 Van Houten Ave', ciudad: 'Clifton', ubicacion: { lat: 40.8584, lng: -74.1638 }, piezas: 4, saldo: 320, dias: 3 },
  { codigo: 'PED-0084', cliente: 'Sara Kim', telefono: '+19085550111', mueble: 'Cabecera de cama', direccion: '33 Elm St', ciudad: 'Westfield', ubicacion: { lat: 40.659, lng: -74.3474 }, piezas: 1, saldo: 0, dias: 2 },
  { codigo: 'PED-0085', cliente: 'Kevin Park', telefono: '+19085550123', mueble: 'Sofá cama', direccion: '8 North Ave E', ciudad: 'Cranford', ubicacion: { lat: 40.6584, lng: -74.2995 }, piezas: 5, saldo: 450, dias: 2 },
  { codigo: 'PED-0086', cliente: 'Ana Ruiz', telefono: '+19085550190', mueble: 'Otomán', direccion: '90 Springfield Ave', ciudad: 'Summit', ubicacion: { lat: 40.7157, lng: -74.3646 }, piezas: 1, saldo: 0, dias: 1 },
  { codigo: 'PED-0087', cliente: 'Michael Reyes', telefono: '+19085550155', mueble: 'Banco (bench)', direccion: '1500 Morris Ave', ciudad: 'Union', ubicacion: { lat: 40.6976, lng: -74.2632 }, piezas: 1, saldo: 180, dias: 1 },
  { codigo: 'PED-0072', cliente: 'Lucía Gómez', telefono: '+19735550166', mueble: '2 sillones', direccion: '48 Main Ave', ciudad: 'Clifton', ubicacion: { lat: 40.8812, lng: -74.1449 }, piezas: 2, saldo: 210, dias: 4, prioridad: 'Pidió otra fecha' },
  { codigo: 'PED-0088', cliente: 'Paula Díaz', telefono: '+19735550133', mueble: 'Sofá de 2 cuerpos', direccion: '77 Glenridge Ave', ciudad: 'Montclair', ubicacion: { lat: 40.8164, lng: -74.2089 }, piezas: 6, saldo: 290, dias: 0 },
];

/**
 * Una salida programada (decisiones AC): el día, el horario de referencia, el conductor y los pedidos en el orden del
 * recorrido. Es lo que le aparece al repartidor ese día. No se vigila aquí la respuesta de cada cliente: si uno dice
 * «No estaré», su pedido se mueve solo (a la otra salida que eligió o a «Por entregar») y llega un aviso a la campana.
 */
export interface SalidaPlan {
  codigo: string;
  fecha: string;
  horario: Horario;
  /**
   * «Programada»: se puede quitar un pedido o cancelarla. «En ruta»: el repartidor ya salió (los muebles van en el
   * camión), solo se mira; lo que no se entregue vuelve a «Por entregar» como prioridad al cerrar el día.
   */
  estado: 'Programada' | 'En ruta';
  conductor: string;
  /** En el orden del recorrido. */
  pedidos: PorEntregar[];
}

const de = (codigo: string) => POR_ENTREGAR.find((p) => p.codigo === codigo)!;

/** Salidas ya programadas (ejemplo): una que ya salió hoy y otra para los próximos días. */
export function salidasDeEjemplo(hoy: string): SalidaPlan[] {
  const f = sumarDias(hoy, 4);
  return [
    {
      codigo: 'SAL-0011', fecha: hoy, horario: 'manana', conductor: 'Luis', estado: 'En ruta',
      pedidos: [
        { ...de('PED-0084'), codigo: 'PED-0066', cliente: 'Grace Lee', dias: 3 },
        { ...de('PED-0087'), codigo: 'PED-0067', cliente: 'Omar Haddad', dias: 2 },
      ],
    },
    {
      codigo: 'SAL-0012', fecha: esDomingo(f) ? sumarDias(f, 1) : f, horario: 'manana', conductor: 'Luis', estado: 'Programada',
      pedidos: [
        { ...de('PED-0076'), codigo: 'PED-0070', cliente: 'Rosa Vega', dias: 4 },
        { ...de('PED-0079'), codigo: 'PED-0071', cliente: 'David Cho', dias: 3 },
        { ...de('PED-0085'), codigo: 'PED-0073', cliente: 'Tom Becker', dias: 2 },
      ],
    },
  ];
}

// ---------------------------------------------------------------- fechas y horas
/** El taller no sale los domingos (atiende de lunes a sábado). */
export const esDomingo = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay() === 0;
export function sumarDias(fecha: string, n: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const hoyLocal = () => new Date().toLocaleDateString('en-CA');
export const fechaLarga = (f: string) => {
  const t = new Date(`${f}T12:00:00Z`).toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const dinero = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

