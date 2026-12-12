// A6 Pedidos y A6b Ficha (CU-C16 · decisiones P): lo que devuelve el backend. El estado solo cambia por la máquina de
// estados del servidor (domain/pedido.ts); aquí solo se muestra y se piden las acciones permitidas.
import { apiFetch } from '../../../shared/api/http';
import { DIAS, MESES } from '../fechas';

export interface TipoPedido { conMueble: boolean; delivery: boolean }
/** Cuánto lleva en su etapa; `largo`: más de lo que dice el parámetro, listo sin empezar o en producción (decisiones S). */
export interface Etapa { desde: string; dias: number; largo: boolean }
export const haceCuanto = (e: Etapa) => (e.dias === 0 ? 'Desde hoy' : `Hace ${e.dias} ${e.dias === 1 ? 'día' : 'días'}`);
export interface AvisoPedido { texto: string; tono: 'danger' | 'warn' | 'info' }
/** Avance por actividades de la cotización (sin etapas fijas): lo marcará el taller con la orden de trabajo. */
export interface Avance { hechas: number; total: number; actual: string | null }

export interface FilaPedido {
  codigo: string;
  descripcion: string;
  cliente: string;
  solicitud: string | null;
  estado: string;
  /** 0 Por empezar · 1 En el taller · 2 Para despacho · 3 Entregados con saldo */
  fase: 0 | 1 | 2 | 3;
  tipo: TipoPedido;
  traslado: 'Entrega' | 'Retiro';
  avance: Avance;
  etapa: Etapa;
  saldo: number;
  total: number;
  recojo: { tipo: string; fecha: string | null; hora: string | null; estado: string } | null;
  avisos: AvisoPedido[];
}

export interface ListaPedidos {
  hoy: string;
  limite: number;
  resumen: { activos: number; enTaller: number; paraDespacho: number; largos: number; saldoPorCobrar: number };
  pedidos: FilaPedido[];
}

/** Provisional hasta A18 Taller: recepciones. «Listo para producir» es automático (decisiones Q). */
export type AccionId = 'recibir_mueble' | 'entregar_taller';

/** Un material del pedido: stock reservado o tela encargada al proveedor (decisiones Q · CU-A02). */
export interface LineaMaterial {
  materialId: number;
  nombre: string;
  unidad: string;
  origen: 'Stock' | 'Bajo pedido';
  necesario: number;
  disponible: number;
  estado: 'Reservado' | 'Retirado' | 'Faltante' | 'Por encargar' | 'Encargada' | 'Llegó' | 'Usado' | 'Perdido' | 'No se usó';
  ok: boolean;
  falta: number;
}
export interface Materiales { lineas: LineaMaterial[]; completo: boolean }
/** Orden de trabajo: se emite sola al nacer el pedido; el taller marcará cada actividad. */
export interface OrdenTrabajo { codigo: string; estado: string; emitida: string; inicio: string | null; fin: string | null; actividades: { mueble: string; nombre: string; horas: number; hecha: boolean }[] }

/** «Para entrar a producción» (en la ficha): materiales completos y mueble en el taller (null = no aplica). */
export interface Requisito { id: 'materiales' | 'mueble'; texto: string; ok: boolean | null; detalle: string }

/** A6b › Producción: lo que registró el taller (sin costos). */
export interface Produccion {
  inicio: string | null; fin: string | null; horas: { plan: number; reales: number };
  actividades: { n: number; mueble: string; nombre: string; horasPlan: number; horasReales: number | null; hecha: boolean; quien: string | null; fecha: string | null; materiales: { nombre: string; unidad: string; plan: number; cantidad: number | null; motivo: string | null; perdida: number; causa: string | null }[] }[];
  consumo: { materialId: number; nombre: string; unidad: string; plan: number; retirado: number; perdido: number; enMueble: number }[];
  mermas: { id: string; tipo: 'retazo' | 'perdida'; causa: string | null; material: string; tela: boolean; cantidad: number; unidad: string; actividad: string | null; quien: string | null; fecha: string }[];
  pausas: { id: number; motivo: string; detalle: string | null; desde: string; hasta: string | null; quien: string | null; reanudo: string | null }[];
  fotos: string[];
}

export interface FichaPedido {
  codigo: string;
  descripcion: string;
  estado: string;
  fase: number | null;
  tipo: TipoPedido;
  fabricacion: boolean;
  cliente: { nombre: string; telefono: string | null; email: string | null; direccion: string | null; saldoTotal: number; pedidosAbiertos: number };
  ciclo: { pasos: string[]; actual: number; pausado: boolean; cancelado: boolean; fechas: (string | null)[] };
  etapa: Etapa | null;
  limite: number;
  fechaRecepcion: string | null;
  solicitud: string | null;
  cotizacion: { codigo: string; version: number; total: number; transporte: number; impuestoPct: number; impuesto: number; adelanto: number; sugerido: number; propuesto: number; aceptada: string | null; medio: string | null } | null;
  muebles: { tipo: string; cantidad: number; servicio: string; telas: { nombre: string; color: string | null; colorHex: string | null; yardas: number }[]; actividades: { nombre: string; hecha: boolean }[] }[];
  avance: Avance;
  ot: OrdenTrabajo | null;
  materiales: Materiales;
  requisitos: Requisito[];
  pagos: { total: number; pagado: number; porConfirmar: number; saldo: number; lista: { id: number; concepto: string; monto: number; metodo: string; origen: string; estado: string; fecha: string; recibo: string | null }[] };
  recojo: { tipo: string; fecha: string | null; hora: string | null; estado: string; direccion: string | null } | null;
  /** Su última salida (A13 · D4): programada, en ruta, entregada, no se pudo o se sacó. */
  entrega?: {
    salida: string; fecha: string | null; horario: string; estadoSalida: string;
    estado: 'Asignado' | 'Quitado' | 'Entregado' | 'No entregado'; motivo: string | null; incidencia: string | null;
    registradoEn: string | null; quien: string | null;
  } | null;
  actividad: { fecha: string; texto: string; quien: string; tipo: 'estado' | 'pago' | 'recojo' | 'fecha' | 'cotizacion' }[];
  siguientes: string[];
  acciones: { id: AccionId; texto: string; detalle: string }[];
}

const base = '/admin/pedidos';

export const pedidosAdminApi = {
  lista: () => apiFetch<ListaPedidos>(base),
  produccion: (codigo: string) => apiFetch<Produccion>(`/admin/produccion/${encodeURIComponent(codigo)}`),
  ficha: (codigo: string) => apiFetch<FichaPedido>(`${base}/${encodeURIComponent(codigo)}`),
  /** Retiro en el taller (decisiones AP): el cliente se llevó su pedido. */
  entregarEnTaller: (codigo: string) => apiFetch<{ ok: true }>(`${base}/${encodeURIComponent(codigo)}/entregar-taller`, { method: 'POST' }),
  /** Provisional hasta A18: el sistema decide «Listo para producir» o «Esperando material» con los materiales. */
};

// ---------------------------------------------------------------- Formatos
export const dinero = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** «vie 9 oct» desde «2026-10-09». */
export const diaCorto = (iso: string | null) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number];
  const f = new Date(y, m - 1, d);
  return `${DIAS[f.getDay()]!.slice(0, 3)} ${f.getDate()} ${MESES[f.getMonth()]!.slice(0, 3)}`;
};
/** «vie 9 oct · 14:10» desde un instante ISO. */
export const cuandoFue = (iso: string) => {
  const f = new Date(iso);
  return `${DIAS[f.getDay()]!.slice(0, 3)} ${f.getDate()} ${MESES[f.getMonth()]!.slice(0, 3)} · ${f.toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
};
