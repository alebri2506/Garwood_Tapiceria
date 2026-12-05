import { API_URL, apiFetch } from '../../../shared/api/http';
import { salidaDeEjemplo, type Parada, type PiezaLista } from './datos';

/** Resultado de un recojo ya registrado (lo que devuelve la API). */
export interface ResultadoApi {
  hora: string; piezas: number; fotos: number; incidencia: string | null; detalle: string; quien: string | null; enTaller?: boolean; lista?: PiezaLista[] | null;
  /** Las fotos que tomó (enlaces temporales) y lo que cobró: para ver en el detalle (decisiones AH). */
  fotosUrls?: string[]; cobro?: { metodo: string; monto: number; estado: string } | null;
}
export interface ParadaApi extends Parada { id: number; estado: 'Programado' | 'Realizado' | 'Fallido'; resultado: ResultadoApi | null }
/** `enRuta`: el conductor ya inició el recorrido de su salida de hoy (A13 · decisiones AC). */
export interface RutaApi { fecha: string; taller: { direccion: string }; paradas: ParadaApi[]; deEjemplo: boolean; enRuta?: boolean; cerrada?: boolean }

/** Otros días, solo para mirar (decisiones X · AJ): las entregas de sus salidas y los recojos, agrupados por día. */
export interface AgendaApi { hoy: string; desde: string; hasta: string; historialDias: number; dias: { fecha: string; paradas: ParadaApi[] }[] }

/** D4 (decisiones AD): sin firma; la foto del mueble entregado es la prueba. */
export type DatosEntrega =
  | { resultado: 'entregada'; piezas: PiezaLista[]; cobro?: { metodo: 'efectivo' | 'cheque' | 'zelle'; monto: number }; observacion?: string }
  | { resultado: 'fallida'; incidencia: string; detalle?: string };

export type DatosRecojo = { resultado: 'realizado'; piezas: PiezaLista[] } | { resultado: 'fallido'; incidencia: string; detalle?: string };

interface ConductorApi {
  /** D1: la ruta del día. Con backend, los recojos agendados para hoy (decisiones T); sin backend, la salida de ejemplo. */
  ruta(): Promise<RutaApi>;
  /** D1 · otros días (una fecha o una semana, máx. 7 días): solo para consultar. */
  agenda(desde: string, hasta: string): Promise<AgendaApi>;
  /** D2 «Iniciar el recorrido»: su salida de hoy pasa a «En ruta» (el Administrador ya no la corrige). */
  iniciar(cargas?: { codigo: string; piezas: number }[]): Promise<void>;
  /** D2b: sacar una entrega de la ruta porque faltan piezas (vuelve a «Por entregar» como prioridad). */
  sacar(id: number, motivo?: string): Promise<void>;
  /** D5: cerrar el día; las salidas de hoy quedan «Cerradas» y al Administrador le llega el resumen. */
  cerrar(): Promise<{ entregadas: number; noEntregadas: number }>;
  /** D4: registrar la entrega (piezas, fotos y cobro) o por qué no se pudo. */
  registrarEntrega(id: number, datos: DatosEntrega, fotos: File[]): Promise<void>;
  /** D3: registrar el recojo (piezas + fotos) o por qué no se pudo. */
  registrarRecojo(id: number, datos: DatosRecojo, fotos: File[]): Promise<void>;
}

const http: ConductorApi = {
  async ruta() {
    const r = await apiFetch<{ fecha: string; taller: { direccion: string }; enRuta?: boolean; cerrada?: boolean; paradas: (Omit<ParadaApi, 'piezas' | 'confirmacion' | 'saldo'> & { piezas?: number | null; saldo?: number })[] }>('/conductor/ruta');
    return {
      fecha: r.fecha, taller: r.taller, deEjemplo: false, enRuta: r.enRuta, cerrada: r.cerrada,
      // Recojo: lo agendó el cliente (ya está confirmado) y las piezas se cuentan allá. Entrega (A13): trae sus piezas y el
      // saldo a cobrar; se avisó al cliente al programarla.
      paradas: r.paradas.map((p) => (p.tipo === 'Entrega'
        ? { ...p, piezas: p.piezas ?? null, confirmacion: 'Confirmada' as const, saldo: p.saldo ?? 0 }
        : { ...p, piezas: null, confirmacion: 'Confirmada' as const, saldo: 0 })),
    };
  },
  async iniciar(cargas = []) {
    await apiFetch('/conductor/salida/iniciar', { method: 'POST', body: JSON.stringify({ cargas }) });
  },
  async agenda(desde, hasta) {
    const r = await apiFetch<AgendaApi>(`/conductor/agenda?desde=${desde}&hasta=${hasta}`);
    return { ...r, dias: r.dias.map((d) => ({ ...d, paradas: d.paradas.map((p) => (p.tipo === 'Entrega'
      ? { ...p, piezas: p.piezas ?? null, confirmacion: 'Confirmada' as const, saldo: p.saldo ?? 0 }
      : { ...p, piezas: null, confirmacion: 'Confirmada' as const, saldo: 0 })) })) };
  },
  async sacar(id, motivo) {
    await apiFetch(`/conductor/entregas/${id}/sacar`, { method: 'POST', body: JSON.stringify({ motivo }) });
  },
  cerrar: () => apiFetch<{ entregadas: number; noEntregadas: number }>('/conductor/salida/cerrar', { method: 'POST' }),
  async registrarEntrega(id, datos, fotos) {
    const fd = new FormData();
    fd.append('datos', JSON.stringify(datos));
    for (const f of fotos) fd.append('fotos', f, f.name);
    await apiFetch<{ ok: true }>(`/conductor/entregas/${id}`, { method: 'POST', body: fd });
  },
  async registrarRecojo(id, datos, fotos) {
    const fd = new FormData();
    fd.append('datos', JSON.stringify(datos));
    for (const f of fotos) fd.append('fotos', f, f.name);
    await apiFetch<{ ok: true }>(`/conductor/recojos/${id}`, { method: 'POST', body: fd });
  },
};

/** Sin VITE_API_URL: la salida de ejemplo (entregas y recojos) para ver el diseño completo. */
const simulada: ConductorApi = {
  async ruta() {
    const s = salidaDeEjemplo();
    return { fecha: s.fecha, taller: { direccion: '469 South Avenue E B, Westfield, NJ 07090' }, deEjemplo: true, paradas: s.paradas.map((p) => ({ ...p, id: p.n, estado: 'Programado' as const, resultado: null })) };
  },
  async agenda(desde, hasta) {
    // Ejemplo: los recojos de la salida de ejemplo, repartidos en pasado mañana (pendientes) y hace dos días (hechos).
    const s = salidaDeEjemplo();
    const corrido = (n: number) => { const d = new Date(`${s.fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const recojos = s.paradas.filter((p) => p.tipo === 'Recojo');
    const dias = [
      { fecha: corrido(-2), paradas: recojos.map((p, i) => ({ ...p, n: i + 1, id: p.n, estado: 'Realizado' as const, resultado: { hora: '10:12', piezas: p.lista?.reduce((t, x) => t + x.cantidad, 0) ?? 1, fotos: 2, incidencia: null, detalle: '', quien: 'Luis', lista: p.lista ?? null } })) },
      { fecha: corrido(2), paradas: recojos.map((p, i) => ({ ...p, n: i + 1, id: p.n, estado: 'Programado' as const, resultado: null })) },
    ].filter((d) => d.fecha >= desde && d.fecha <= hasta);
    return { hoy: s.fecha, desde, hasta, historialDias: 7, dias };
  },
  async iniciar() { /* en el ejemplo, el paso de la salida vive en el celular */ },
  async registrarEntrega() { /* en el ejemplo, lo registrado queda solo en memoria */ },
  async sacar() { /* en el ejemplo, solo en memoria */ },
  async cerrar() { return { entregadas: 0, noEntregadas: 0 }; },
  async registrarRecojo() { /* en el ejemplo, lo registrado queda solo en memoria */ },
};

export const conductorApi: ConductorApi = API_URL ? http : simulada;
export const conBackend = Boolean(API_URL);
