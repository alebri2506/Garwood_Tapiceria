// App del taller (T1–T3 · decisiones R): lo que devuelve /api/taller. El estado solo cambia en el servidor (máquina de
// estados); aquí se muestra y se piden las acciones. Nunca trae precios ni costos (RG-08).
import { ApiError, apiFetch } from '../../shared/api/http';

/** Cuánto lleva en su etapa (interno: el cliente no lo ve). */
export interface Etapa { desde: string; dias: number; largo: boolean }

export interface OrdenFila {
  codigo: string;
  ot: string;
  estado: 'Listo para producir' | 'En producción' | 'En pausa';
  descripcion: string;
  cliente: string;
  tela: string;
  fabricacion: boolean;
  etapa: Etapa;
  avance: { hechas: number; total: number };
  pausa: { motivo: string; detalle: string | null; desde: string } | null;
}

export interface Actividad { n: number; mueble: string; nombre: string; horasPlan: number; hecha: boolean; horasReales: number | null; quien: string | null; fecha: string | null; materiales: MaterialActividad[] }
/** Material de stock de una actividad: lo planificado y lo retirado (null = falta; 0 = no se usó, con motivo). */
export interface MaterialActividad {
  materialId: number; nombre: string; unidad: string; plan: number; cantidad: number | null; motivo: string | null; quien: string | null;
  /** Cuánto de lo retirado se perdió, y por qué. En el mueble = cantidad − pérdida. */
  perdida: number; causa: string | null;
  /** Lo más que se puede registrar: el estante más lo que ya se retiró sin asignar. */
  maximo: number;
}
export interface UsoMaterial { materialId: number; cantidad: number; motivo?: string; detalle?: string }
export interface MaterialOrden {
  materialId: number; nombre: string; unidad: string; plan: number; retirado: number; devuelto: number; perdidas: number;
  /** Lo que tiene en la mano: retirado − devuelto − pérdidas. */
  enMano: number;
  enEstante: number;
  adicional: boolean;
}
export interface TelaOrden { materialId: number; nombre: string; color: string | null; colorHex: string | null; yardas: number; llego: boolean; retazos: number; perdidas: number }

export interface FinMaterial { materialId: number; entero: number; perdida: number; causa?: string; detalle?: string }

export interface Orden {
  codigo: string;
  ot: { codigo: string; estado: string; inicio: string | null };
  estado: OrdenFila['estado'] | string;
  descripcion: string;
  cliente: string;
  tipo: { conMueble: boolean; delivery: boolean };
  etapa: Etapa;
  trabajo: { mueble: string; servicio: string; medidas: string | null; acabado: string | null }[];
  notas: string[];
  fotos: string[];
  actividades: Actividad[];
  horas: { plan: number; reales: number };
  materiales: MaterialOrden[];
  telas: TelaOrden[];
  pausa: { motivo: string; detalle: string | null; desde: string; quien: string | null } | null;
  fotosFinales: number;
  puede: { iniciar: boolean; trabajar: boolean; reanudar: boolean; terminar: boolean };
  motivosPausa: string[];
  causasMaterial: string[];
  motivosSinUso: string[];
}

const base = (codigo: string) => `/taller/ordenes/${encodeURIComponent(codigo)}`;
const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

/** Lecturas con límite de espera: con mala señal la petición podía quedar colgada para siempre. */
const ESPERA_MS = 12_000;
async function leer<T>(ruta: string, valida: (x: T) => boolean): Promise<T> {
  const corte = new AbortController();
  const t = setTimeout(() => corte.abort(), ESPERA_MS);
  try {
    const x = await apiFetch<T>(ruta, { signal: corte.signal });
    // Si se cortó a media respuesta, llega vacía: es un problema de conexión, no datos.
    if (!valida(x)) throw new ApiError('No pudimos conectar con GARWEB. Revise su conexión e intente de nuevo.', 0);
    return x;
  } finally {
    clearTimeout(t);
  }
}

export const tallerApi = {
  ordenes: () => leer<OrdenFila[]>('/taller/ordenes', (x) => Array.isArray(x)),
  orden: (codigo: string) => leer<Orden>(base(codigo), (x) => Boolean(x?.codigo)),
  iniciar: (codigo: string) => apiFetch<{ ok: true }>(`${base(codigo)}/iniciar`, json('POST')),
  pausar: (codigo: string, motivo: string, detalle?: string) => apiFetch<{ ok: true }>(`${base(codigo)}/pausar`, json('POST', { motivo, detalle })),
  reanudar: (codigo: string) => apiFetch<{ ok: true }>(`${base(codigo)}/reanudar`, json('POST')),
  /** Marcar hecha (con horas; sus materiales ya registrados) o quitar el ✓. */
  marcar: (codigo: string, n: number, m: { hecha: boolean; horas?: number }) =>
    apiFetch<{ adicional: boolean }>(`${base(codigo)}/actividades/${n}`, json('PUT', m)),
  /** Retirar los materiales de una actividad antes de marcarla, o corregir lo registrado. */
  registrar: (codigo: string, n: number, materiales: UsoMaterial[]) =>
    apiFetch<{ adicional: boolean }>(`${base(codigo)}/actividades/${n}/materiales`, json('PUT', { materiales })),
  /** S.8: solo lo que sobró o se arruinó; lo que no se manda, se usó todo. */
  terminar: (codigo: string, fin: { materiales: FinMaterial[] }, fotos: File[]) => {
    const fd = new FormData();
    fd.append('datos', JSON.stringify(fin));
    for (const f of fotos) fd.append('fotos', f, f.name);
    return apiFetch<{ ok: true }>(`${base(codigo)}/terminar`, { method: 'POST', body: fd });
  },
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
/** «vie 16 oct» a partir de una fecha AAAA-MM-DD. */
export function diaCorto(iso: string) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(a!, m! - 1, d!);
  return `${DIAS[f.getDay()]} ${d} ${MESES[m! - 1]}`;
}
/** «Lista hace 3 días», «En producción desde hoy»: sin fecha límite, solo se resalta si lleva demasiado (decisiones S). */
export function cuanto(estado: string, e: Etapa): { texto: string; tono: '' | 'warn' } {
  const que = estado === 'Listo para producir' ? 'Lista' : estado;
  const tiempo = e.dias === 0 ? 'desde hoy' : `hace ${e.dias} ${e.dias === 1 ? 'día' : 'días'}`;
  return { texto: `${que} ${tiempo}`, tono: e.largo ? 'warn' : '' };
}
/** Paso para ajustar lo planificado de una actividad: si es una fracción (0.4 conos), de a poco. */
export function pasoPlan(unidad: string, plan: number) {
  if (plan < 0.1) return 0.01;
  if (plan < 1) return 0.1;
  return Number.isInteger(plan) ? pasoDe(unidad) : 0.25;
}
/** Paso del − / +: yardas y metros de a 0.25; lo demás de a 1. */
export const pasoDe = (unidad: string) => (/^(yd|yarda|metro|m$)/i.test(unidad.trim()) ? 0.25 : 1);
/** «hoy 10:40» o «lun 12 oct · 10:40» a partir de un instante. */
export function momento(iso: string) {
  const f = new Date(iso);
  const hora = f.toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  const hoy = new Date();
  if (f.toDateString() === hoy.toDateString()) return `hoy ${hora}`;
  return `${DIAS[f.getDay()]} ${f.getDate()} ${MESES[f.getMonth()]} · ${hora}`;
}
/** Número sin ceros de más: 14, 2.5, 0.25. */
export const cifra = (n: number) => String(Math.round(n * 100) / 100);
