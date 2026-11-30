// App del conductor (D1–D5 · CU-D03 a D07) · SOLO FRONTEND por ahora: Despacho todavía no tiene backend, así que la salida
// del día sale de estos datos de ejemplo. El formato es el que debería devolver la API cuando exista.

export type TipoParada = 'Entrega' | 'Recojo' | 'Entrega por reclamo' | 'Recojo por reclamo';
export type Confirmacion = 'Confirmada' | 'Sin respuesta';

export interface Parada {
  n: number;
  /** Id del recojo (o de la parada) en la API. */
  id?: number;
  tipo: TipoParada;
  codigo: string;
  cliente: string;
  telefono: string;
  direccion: string;
  ciudad: string;
  /** null si la dirección no tiene punto en el mapa: «Cómo llegar» usa el texto. */
  ubicacion: { lat: number; lng: number } | null;
  referencia?: string | null;
  franja: string;
  /** Qué se entrega o se recoge, en palabras del cliente. */
  mueble: string;
  /**
   * Cuántas piezas tiene el mueble (estructura, cojines, patas sueltas…), solo el número (decisión T.3). Las cuenta el
   * conductor: al recogerlo, o al cargarlo si nunca pasó por él (lo trajo el cliente o es nuevo). null = sin contar.
   */
  piezas: number | null;
  /** De dónde salió el número, para mostrarlo («Se recogieron el 20 nov»). */
  piezasNota?: string;
  /**
   * Lista de piezas (decisiones V). Recojo: la sugerida por el tipo de mueble, para marcar. Entrega: la que confirmó el
   * taller al recibir, para cargar y entregar comparando línea por línea.
   */
  lista?: PiezaLista[];
  confirmacion: Confirmacion;
  /** Saldo a cobrar en la entrega (0 = ya pagó o no corresponde). */
  saldo: number;
  /** Si ya pagó, cómo (para mostrarlo). */
  pagado?: string;
  /** Solo reclamos: qué pasó y qué se hizo. */
  reclamo?: string;
}

export interface PiezaLista { nombre: string; cantidad: number; agregada?: boolean }

export interface FueraDeRuta { codigo: string; cliente: string; motivo: string }

export interface Salida {
  fecha: string;
  vehiculo: string;
  paradas: Parada[];
  fueraDeRuta: FueraDeRuta[];
}

/** Salida de ejemplo: 3 entregas y 1 recojo en el norte de New Jersey, en el orden planificado por el Administrador (A13). */
export function salidaDeEjemplo(): Salida {
  return {
    fecha: new Date().toLocaleDateString('en-CA'), // AAAA-MM-DD del día local (no UTC)
    vehiculo: 'Camioneta 1',
    paradas: [
      {
        n: 1, tipo: 'Entrega', codigo: 'PED-0076', cliente: 'Laura Méndez', telefono: '+19735550142',
        direccion: '48 Park St', ciudad: 'Montclair, NJ 07042', ubicacion: { lat: 40.8126, lng: -74.216 }, franja: '10:00–12:00',
        mueble: 'Sofá de 3 cuerpos', confirmacion: 'Confirmada', saldo: 684,
        piezas: 9, piezasNota: 'Confirmadas al recibirlo en el taller',
        lista: [{ nombre: 'Estructura del sofá', cantidad: 1 }, { nombre: 'Cojín de asiento', cantidad: 3 }, { nombre: 'Cojín de respaldo', cantidad: 3 }, { nombre: 'Cojín decorativo', cantidad: 2 }],
      },
      {
        n: 2, tipo: 'Entrega', codigo: 'PED-0079', cliente: 'Emily Stone', telefono: '+19735550178',
        direccion: '120 Broad St', ciudad: 'Bloomfield, NJ 07003', ubicacion: { lat: 40.8068, lng: -74.1854 }, franja: '11:30–13:00',
        mueble: 'Cabecera retapizada', confirmacion: 'Sin respuesta', saldo: 0, pagado: 'Pagó antes con tarjeta',
        piezas: 1, piezasNota: 'Confirmada al recibirla en el taller',
        lista: [{ nombre: 'Cabecera', cantidad: 1 }],
      },
      {
        n: 3, tipo: 'Entrega', codigo: 'PED-0081', cliente: 'J. Ortega', telefono: '+19735550113',
        direccion: '23 Clifton Ave', ciudad: 'Clifton, NJ 07011', ubicacion: { lat: 40.8784, lng: -74.1532 }, franja: '13:30–15:00',
        mueble: 'Sofá + 3 cojines', confirmacion: 'Confirmada', saldo: 520,
        piezas: 4, piezasNota: 'Confirmadas al recibirlo en el taller',
        lista: [{ nombre: 'Estructura del sofá', cantidad: 1 }, { nombre: 'Cojín de asiento', cantidad: 3 }],
      },
      {
        n: 4, tipo: 'Recojo', codigo: 'PED-0083', cliente: 'Ana Ruiz', telefono: '+19085550190',
        direccion: '300 North Ave', ciudad: 'Garwood, NJ 07027', ubicacion: { lat: 40.6515, lng: -74.3232 }, franja: '15:30–16:30',
        mueble: 'Puff', confirmacion: 'Confirmada', saldo: 0,
        piezas: null,
        lista: [{ nombre: 'Puff', cantidad: 1 }],
      },
    ],
    fueraDeRuta: [
      { codigo: 'PED-0074', cliente: 'Kevin Park', motivo: 'Reprogramó con más de 24 h de anticipación: va en la próxima salida.' },
    ],
  };
}

/** Dónde queda el taller (de ahí sale y ahí vuelve la camioneta). */
export const TALLER = { nombre: 'Taller Garwood', ubicacion: { lat: 40.6515, lng: -74.3232 } };

export const MEDIOS_COBRO = ['Efectivo', 'Cheque', 'Zelle'] as const;
export type MedioCobro = (typeof MEDIOS_COBRO)[number];
export const INCIDENCIAS_ENTREGA = ['Cliente ausente', 'Dirección incorrecta', 'Rechaza una pieza', 'Piezas distintas'] as const;
/** En el recojo, «piezas distintas» sale sola del conteo: solo quedan las que impiden recoger. */
export const INCIDENCIAS_RECOJO = ['Cliente ausente', 'Dirección incorrecta'] as const;
export type Incidencia = (typeof INCIDENCIAS_ENTREGA)[number];
/** Con estas, la parada no se hace: queda por reprogramar (el Administrador acuerda otra fecha). */
export const NO_SE_HACE: readonly string[] = ['Cliente ausente', 'Dirección incorrecta'];

export const dinero = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 ? 2 : 0 });
/** La dirección para mostrar, sin repetir la ciudad si ya viene en el texto. */
export const direccionDe = (p: Parada) => (p.ciudad && !p.direccion.includes(p.ciudad) ? `${p.direccion}, ${p.ciudad}` : p.direccion);
export const esEntrega = (p: Parada) => p.tipo === 'Entrega' || p.tipo === 'Entrega por reclamo';
export const cuantasPiezas = (n: number) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;
/** Texto corto de las piezas de una parada; si nadie las contó, lo dice. */
export const textoPiezas = (n: number | null) => (n == null ? 'piezas por contar' : cuantasPiezas(n));
/** «Cómo llegar»: abre la navegación de Google Maps del celular (no necesita clave). */
export const comoLlegar = (p: Parada) => `https://www.google.com/maps/dir/?api=1&destination=${p.ubicacion ? `${p.ubicacion.lat},${p.ubicacion.lng}` : encodeURIComponent(`${p.direccion}, ${p.ciudad}`)}&travelmode=driving`;
