import { API_URL, apiFetch } from '../../../shared/api/http';
import { POR_ENTREGAR, salidasDeEjemplo, hoyLocal, type Horario, type MotivoPrioridad, type PorEntregar, type SalidaPlan } from './datos';

// A13 Salidas (decisiones AC): con backend, `/api/admin/salidas`; sin VITE_API_URL, datos de ejemplo en memoria.

export interface VistaSalidas {
  hoy: string;
  /** Rango de cada horario, del horario del taller (Parámetros). */
  horarios: { id: Horario; rango: string }[];
  porEntregar: PorEntregar[];
  /** Salidas que todavía se ven: «Programada» (se corrige) o «En ruta» (solo se mira). */
  programadas: SalidaPlan[];
  conductores: { id: number; nombre: string }[];
}
export interface DatosSalida { fecha: string; horario: Horario; conductorId: number; pedidos: string[] }

interface SalidasApi {
  vista(): Promise<VistaSalidas>;
  programar(d: DatosSalida): Promise<{ codigo: string }>;
  quitar(salida: string, pedido: string): Promise<void>;
  cancelar(salida: string): Promise<void>;
}

const base = '/admin/salidas';
const http: SalidasApi = {
  vista: () => apiFetch<VistaSalidas>(base),
  programar: (d) => apiFetch<{ codigo: string }>(base, { method: 'POST', body: JSON.stringify(d) }),
  quitar: async (salida, pedido) => { await apiFetch(`${base}/${encodeURIComponent(salida)}/quitar`, { method: 'POST', body: JSON.stringify({ pedido }) }); },
  cancelar: async (salida) => { await apiFetch(`${base}/${encodeURIComponent(salida)}/cancelar`, { method: 'POST' }); },
};

// ---------------------------------------------------------------- sin backend: las mismas reglas, en memoria
const hoy = hoyLocal();
let salidas: SalidaPlan[] = salidasDeEjemplo(hoy);
let pedidos: PorEntregar[] = [...POR_ENTREGAR, ...salidas.flatMap((s) => s.pedidos)];
let siguiente = 13;
const asignados = () => new Set(salidas.flatMap((s) => s.pedidos.map((p) => p.codigo)));
const devolver = (lista: PorEntregar[], motivo: MotivoPrioridad) => {
  const codigos = lista.map((p) => p.codigo);
  pedidos = pedidos.map((p) => (codigos.includes(p.codigo) ? { ...p, prioridad: motivo } : p));
};
const simulada: SalidasApi = {
  async vista() {
    return {
      hoy,
      horarios: [{ id: 'manana', rango: '9:00–12:00' }, { id: 'tarde', rango: '15:00–17:00' }],
      porEntregar: pedidos.filter((p) => !asignados().has(p.codigo)),
      programadas: salidas,
      conductores: [{ id: 1, nombre: 'Luis' }],
    };
  },
  async programar(d) {
    const codigo = `SAL-${String(siguiente++).padStart(4, '0')}`;
    const lista = d.pedidos.map((c) => pedidos.find((p) => p.codigo === c)!).map((p) => ({ ...p, prioridad: null }));
    pedidos = pedidos.map((p) => (d.pedidos.includes(p.codigo) ? { ...p, prioridad: null } : p));
    salidas = [...salidas, { codigo, fecha: d.fecha, horario: d.horario, estado: 'Programada' as const, conductor: 'Luis', pedidos: lista }].sort((a, b) => a.fecha.localeCompare(b.fecha));
    return { codigo };
  },
  async quitar(salida, pedido) {
    const s = salidas.find((x) => x.codigo === salida)!;
    devolver(s.pedidos.filter((p) => p.codigo === pedido), 'Quitado de una salida');
    salidas = salidas.map((x) => (x.codigo === salida ? { ...x, pedidos: x.pedidos.filter((p) => p.codigo !== pedido) } : x)).filter((x) => x.pedidos.length);
  },
  async cancelar(salida) {
    devolver(salidas.find((x) => x.codigo === salida)!.pedidos, 'Salida cancelada');
    salidas = salidas.filter((x) => x.codigo !== salida);
  },
};

export const salidasApi: SalidasApi = API_URL ? http : simulada;
export const conBackend = Boolean(API_URL);
