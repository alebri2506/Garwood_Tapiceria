import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { NO_SE_HACE, esEntrega, type Incidencia, type MedioCobro, type Parada, type PiezaLista, type Salida } from './datos';
import { conductorApi, type ParadaApi } from './conductorApi';
import { ubicarDireccion, type Punto } from './rutas';

/**
 * Estado de la salida del día en el celular. Las paradas y lo ya registrado vienen de la API (con backend: los recojos de
 * hoy · decisiones T); el paso de la salida (Programada → En ruta → Cerrada) y la carga todavía viven en el celular,
 * porque Despacho aún no guarda salidas: se recuerdan durante el día en este dispositivo.
 */
export type EstadoSalida = 'Programada' | 'En ruta' | 'Cerrada';
/** Estado de cada parada (decisiones W): «Pendiente» hasta que se hace; «En ruta» es de la salida, no de cada parada. */
export type EstadoParada = 'Pendiente' | 'Hecha' | 'No se pudo' | 'Fuera de la ruta';

export interface Resultado {
  hora: string;
  incidencia: Incidencia | null;
  detalle: string;
  fotos: number;
  /** Recojo: piezas que de verdad recogió. Entrega: piezas entregadas. */
  piezas: number;
  cobro: { medio: MedioCobro; monto: number } | null;
  firma: boolean;
  /** Ya lo registró el taller (el Administrador marcó que llegó el mueble): no hay nada que hacer en esta parada. */
  enTaller?: boolean;
  /** Lo que registró el repartidor, para verlo en el detalle (solo lectura · decisiones AH). */
  lista?: PiezaLista[] | null;
  fotosUrls?: string[];
  quien?: string | null;
}

export interface Estado {
  salida: Salida;
  estado: EstadoSalida;
  /** Piezas que se cargaron de cada pedido (D2): el número que luego se confirma con el cliente al entregar. */
  cargadas: Record<string, number>;
  /** Pedidos sacados de la ruta por faltar piezas (D2b): no hay entregas parciales. */
  sacados: string[];
  resultados: Record<number, Resultado>;
}

type Accion =
  | { tipo: 'cargar'; codigo: string; piezas: number | null }
  | { tipo: 'sacar'; codigo: string }
  | { tipo: 'iniciar' }
  | { tipo: 'registrar'; n: number; r: Resultado }
  | { tipo: 'cerrar' }
  | { tipo: 'cargada'; e: Estado };

function reducir(e: Estado, a: Accion): Estado {
  switch (a.tipo) {
    case 'cargar': {
      const cargadas = { ...e.cargadas };
      if (a.piezas == null) delete cargadas[a.codigo]; else cargadas[a.codigo] = a.piezas;
      return { ...e, cargadas };
    }
    case 'sacar': return { ...e, sacados: [...e.sacados, a.codigo] };
    case 'iniciar': return { ...e, estado: 'En ruta' };
    case 'registrar': return { ...e, resultados: { ...e.resultados, [a.n]: a.r } };
    case 'cerrar': return { ...e, estado: 'Cerrada' };
    case 'cargada': return a.e;
  }
}

/** Lo que recuerda el celular durante el día (sin backend de salidas todavía). */
interface Recuerdo { estado: EstadoSalida; cargadas: Record<string, number>; sacados: string[] }
const claveDia = (fecha: string) => `garweb.conductor.${fecha}`;
function leerRecuerdo(fecha: string): Recuerdo | null {
  try { const t = localStorage.getItem(claveDia(fecha)); return t ? (JSON.parse(t) as Recuerdo) : null; } catch { return null; }
}
function guardarRecuerdo(fecha: string, r: Recuerdo) {
  try { localStorage.setItem(claveDia(fecha), JSON.stringify(r)); } catch { /* sin almacenamiento: sigue en memoria */ }
}

/** Lo que ya registró la API, en el formato de la app. */
function resultadoDe(p: ParadaApi): Resultado | null {
  if (!p.resultado) return null;
  const c = p.resultado.cobro;
  const medio = c ? ({ efectivo: 'Efectivo', cheque: 'Cheque', zelle: 'Zelle' } as Record<string, MedioCobro>)[c.metodo] : undefined;
  return {
    hora: p.resultado.hora, incidencia: (p.resultado.incidencia as Incidencia | null) ?? null, detalle: p.resultado.detalle, fotos: p.resultado.fotos, piezas: p.resultado.piezas,
    cobro: c && medio ? { medio, monto: c.monto } : null, firma: false, enTaller: p.resultado.enTaller,
    lista: p.resultado.lista ?? null, fotosUrls: p.resultado.fotosUrls ?? [], quien: p.resultado.quien,
  };
}

interface Ctx {
  e: Estado;
  despachar(a: Accion): void;
  /** Paradas que siguen en la ruta (sin las sacadas por piezas faltantes). */
  paradas: Parada[];
  estadoDe(p: Parada): EstadoParada;
  /** Primera parada sin hacer (la que «sigue»). */
  siguiente: Parada | undefined;
  cargando: boolean;
  error: string;
  recargar(): Promise<boolean>;
  /** Sin backend: la salida es de ejemplo (se avisa en la pantalla). */
  deEjemplo: boolean;
  /** De dónde sale y adónde vuelve la camioneta. */
  taller: { direccion: string; ubicacion: Punto | null } | null;
}

const SalidaCtx = createContext<Ctx | null>(null);
const VACIO: Estado = { salida: { fecha: '', vehiculo: 'Camioneta 1', paradas: [], fueraDeRuta: [] }, estado: 'Programada', cargadas: {}, sacados: [], resultados: {} };

export function SalidaProvider({ children }: { children: ReactNode }) {
  const [e, despachar] = useReducer(reducir, VACIO);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [deEjemplo, setDeEjemplo] = useState(false);
  const [taller, setTaller] = useState<Ctx['taller']>(null);

  const recargar = useCallback(() => conductorApi.ruta()
    .then((r) => {
      const resultados: Record<number, Resultado> = {};
      for (const p of r.paradas) { const x = resultadoDe(p); if (x) resultados[p.n] = x; }
      const rec = r.deEjemplo ? null : leerRecuerdo(r.fecha);
      despachar({ tipo: 'cargada', e: {
        salida: { fecha: r.fecha, vehiculo: 'Camioneta 1', paradas: r.paradas, fueraDeRuta: r.deEjemplo ? [{ codigo: 'PED-0074', cliente: 'Kevin Park', motivo: 'Reprogramó con más de 24 h de anticipación: va en la próxima salida.' }] : [] },
        // Si el servidor dice que ya salió (inició en otro celular, por ejemplo), queda «En ruta».
        // Con entregas cuya salida sigue «Programada» en el servidor, manda el servidor (decisiones AT): hay que validar
        // la carga aunque el celular recuerde un recorrido de recojos iniciado antes ese día.
        estado: rec?.estado === 'Cerrada' || r.cerrada ? 'Cerrada' : r.enRuta ? 'En ruta'
          : r.paradas.some((p) => p.tipo === 'Entrega' && p.estado === 'Programado') ? 'Programada' : rec?.estado ?? 'Programada', cargadas: rec?.cargadas ?? {}, sacados: rec?.sacados ?? [], resultados,
      } });
      setDeEjemplo(r.deEjemplo); setError(''); setCargando(false);
      setTaller({ direccion: r.taller.direccion, ubicacion: null });
      void ubicarDireccion(r.taller.direccion).then((u) => setTaller({ direccion: r.taller.direccion, ubicacion: u }));
      return true;
    })
    .catch((x: Error) => { setError(x.message); setCargando(false); return false; }), []);
  useEffect(() => { void recargar(); }, [recargar]);
  // El paso de la salida y la carga se recuerdan en el celular durante el día.
  useEffect(() => { if (e.salida.fecha && !deEjemplo) guardarRecuerdo(e.salida.fecha, { estado: e.estado, cargadas: e.cargadas, sacados: e.sacados }); }, [e.salida.fecha, e.estado, e.cargadas, e.sacados, deEjemplo]);

  const valor = useMemo<Ctx>(() => {
    const paradas = e.salida.paradas.filter((p) => !e.sacados.includes(p.codigo));
    const estadoDe = (p: Parada): EstadoParada => {
      if (e.sacados.includes(p.codigo)) return 'Fuera de la ruta';
      const r = e.resultados[p.n];
      if (r) return r.incidencia && NO_SE_HACE.includes(r.incidencia) ? 'No se pudo' : 'Hecha';
      return 'Pendiente';
    };
    // «Siguiente parada» solo en una ruta que planificó el Administrador (entregas, decisiones W). Los recojos tienen cada
    // uno su hora agendada por el cliente: no hay un orden que seguir.
    const planificada = paradas.some(esEntrega);
    // «Iniciar el recorrido» también se avisa al servidor: la salida queda «En ruta» y A13 ya no la corrige (decisiones AC).
    const despacharCon = (a: Accion) => {
      despachar(a);
      if (a.tipo === 'iniciar' && !deEjemplo) void conductorApi.iniciar(Object.entries(e.cargadas).map(([codigo, piezas]) => ({ codigo, piezas }))).catch(() => undefined);
    };
    return { e, despachar: despacharCon, paradas, estadoDe, siguiente: e.estado === 'En ruta' && planificada ? paradas.find((p) => !e.resultados[p.n]) : undefined, cargando, error, recargar, deEjemplo, taller };
  }, [e, cargando, error, recargar, deEjemplo, taller]);
  return <SalidaCtx.Provider value={valor}>{children}</SalidaCtx.Provider>;
}

export function useSalida() {
  const c = useContext(SalidaCtx);
  if (!c) throw new Error('useSalida fuera de SalidaProvider');
  return c;
}

/**
 * Si la parada ya se puede hacer (decisiones AU): una entrega, con la salida en ruta (después de validar la carga);
 * un recojo, siempre en su día: es un viaje aparte, sin carga ni «Iniciar». Nada, con el día cerrado.
 */
export function sePuedeHacer(e: Estado, p: Parada) {
  if (e.estado === 'Cerrada') return false;
  return esEntrega(p) ? e.estado === 'En ruta' : true;
}

/** Si una entrega todavía no se cargó (los recojos se cargan en la parada). */
export function porCargar(e: Estado, p: Parada) {
  return esEntrega(p) && e.cargadas[p.codigo] == null;
}

/** Las piezas que lleva o trae la parada: las cargadas (entrega), las contadas al recoger o, si no, las conocidas. */
export function piezasDe(e: Estado, p: Parada): number | null {
  return e.cargadas[p.codigo] ?? (e.resultados[p.n]?.piezas || null) ?? p.piezas;
}

export const horaAhora = () => new Date().toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', hour12: false });
