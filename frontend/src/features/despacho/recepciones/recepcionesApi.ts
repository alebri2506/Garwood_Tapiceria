import { API_URL, apiFetch } from '../../../shared/api/http';

/** Cómo está cada mueble respecto del taller (A18 · decisiones U). Los tres primeros se pueden recibir ya. */
export type Situacion = 'recogido' | 'en_visita' | 'lo_trae' | 'detenido' | 'agendado' | 'fallido' | 'sin_recojo';

/** Una línea de piezas (decisiones V). */
export interface PiezaLinea { nombre: string; cantidad: number; agregada?: boolean }

export interface PorRecibir {
  codigo: string;
  descripcion: string;
  cliente: string;
  telefono: string;
  cotizacion: string | null;
  /** Lo cotizado, para la revisión inicial («¿está como se cotizó?»). */
  trabajo: string[];
  situacion: Situacion;
  texto: string;
  sePuedeRecibir: boolean;
  /** Lo que contó y fotografió el conductor al recoger. */
  recojo: { piezas: number | null; quien: string | null; fotos: string[] } | null;
  /** Recibido con una observación: espera hablar con el cliente. */
  detenido: { piezas: number | null; observacion: string; lista?: PiezaLinea[] | null } | null;
  /** Lista para marcar al recibir: la que registró el conductor al recoger o, si no, la típica del tipo de mueble. */
  lista: PiezaLinea[];
  /** La lista viene del recojo (ya la contó el conductor). */
  listaDelRecojo: boolean;
  /** Qué pasará al recibirlo: completos → «Listo para producir»; si no, «Esperando material» (lo que falta). */
  materiales: { completo: boolean; faltan: string[] } | null;
}
export interface ListaRecepciones { fotosMinimas: number; pedidos: PorRecibir[] }
/** Sin `piezas` cuando las registró el repartidor: el sistema usa las del recojo (decisiones AB). */
export interface DatosRecepcion { piezas?: PiezaLinea[]; coincide: boolean; observacion?: string }

interface RecepcionesApi {
  lista(): Promise<ListaRecepciones>;
  recibir(codigo: string, d: DatosRecepcion, fotos: File[]): Promise<{ estado: string }>;
  continuar(codigo: string): Promise<{ estado: string }>;
}

const base = '/admin/recepciones';
const http: RecepcionesApi = {
  lista: () => apiFetch<ListaRecepciones>(base),
  recibir: (codigo, d, fotos) => {
    const fd = new FormData();
    fd.append('datos', JSON.stringify(d));
    for (const f of fotos) fd.append('fotos', f, f.name);
    return apiFetch(`${base}/${encodeURIComponent(codigo)}`, { method: 'POST', body: fd });
  },
  continuar: (codigo) => apiFetch(`${base}/${encodeURIComponent(codigo)}/continuar`, { method: 'POST' }),
};

/** Sin VITE_API_URL: dos muebles de ejemplo para ver el diseño. */
const EJEMPLO: PorRecibir[] = [
  { codigo: 'PED-0083', descripcion: 'Puff', cliente: 'Ana Ruiz', telefono: '+19085550190', cotizacion: 'COT-0083', trabajo: ['Puff · Retapizado'], situacion: 'recogido', texto: 'Lo recogió Luis hoy a las 15:42.', sePuedeRecibir: true, recojo: { piezas: 1, quien: 'Luis', fotos: [] }, detenido: null, materiales: { completo: true, faltan: [] }, lista: [{ nombre: 'Puff', cantidad: 1 }], listaDelRecojo: true },
  { codigo: 'PED-0085', descripcion: 'Cabecera', cliente: 'Grace Lin', telefono: '+19735550133', cotizacion: 'COT-0085', trabajo: ['Cabecera · Retapizado'], situacion: 'lo_trae', texto: 'El cliente lo trae al taller (sin hora fija).', sePuedeRecibir: true, recojo: null, detenido: null, materiales: { completo: false, faltan: ['Terciopelo Gris 300'] }, lista: [{ nombre: 'Cabecera', cantidad: 1 }], listaDelRecojo: false },
];
const simulada: RecepcionesApi = {
  async lista() { return { fotosMinimas: 1, pedidos: EJEMPLO }; },
  async recibir(_c, d) { return { estado: d.coincide ? 'Listo para producir' : 'Esperando mueble' }; },
  async continuar() { return { estado: 'Listo para producir' }; },
};

export const recepcionesApi: RecepcionesApi = API_URL ? http : simulada;
