import { API_URL, apiFetch } from '../../shared/api/http';
import { estadisticasDeEjemplo, panelDeEjemplo } from './datos';

// A1 Panel de hoy y A21 Estadísticas: con backend, `/api/admin/panel/...`; sin VITE_API_URL, los datos de ejemplo del
// prototipo con la misma forma. La pantalla arma los textos (vista.ts).

export interface PanelHoy {
  ahora: { fecha: string; hora: string };
  dia: {
    citas: { total: number; atendidas: number; proxima: string | null };
    recojos: { total: number; hechos: number; vencidos: number };
    entregas: { total: number; hechas: number; fallidas: number };
    cobrado: { monto: number; pagos: number; pasarela: number };
    solicitudes: { nuevasHoy: number; sinResponder: number; masAntigua: string | null };
  };
  agenda: { hora: string; tipo: string; estado: string; solicitud: string | null; cliente: string; muebles: string[]; direccion: string | null; reprogramaciones: number }[];
  salidas: {
    codigo: string; horario: string; estado: string; conductor: string | null; iniciadaEn: string | null;
    paradas: { pedido: string; cliente: string; mueble: string; estado: string; hora: string | null; incidencia: string | null }[];
  }[];
  recojos: { pedido: string; cliente: string; mueble: string; hora: string | null; fin: string | null; estado: string; vencido: boolean }[];
  taller: {
    enTrabajo: number;
    terminadosHoy: number;
    /** Decisiones S: llevan más de `plazoDias` listos sin empezar o en producción. Solo una señal: no hay «atrasado». */
    largos: { pedido: string; mueble: string; estado: string; cliente: string; dias: number }[];
    plazoDias: number;
    esperandoMaterial: { pedido: string; mueble: string; materiales: string[] }[];
    sinSalida: { pedido: string; mueble: string; dias: number }[];
  };
  material: { nombre: string; unidad: string; hay: number; reservado: number; libre: number; pedidos: string[]; llegaEl: string | null; porLlegar: number; falta: boolean }[];
  porConfirmar: { pedido: string; cliente: string; monto: number; concepto: string; metodo: string; fecha: string }[];
}

export interface Rango { desde: string; hasta: string }
export interface ResumenPeriodo {
  cobrado: number; adelantos: number; saldos: number;
  ventas: number; ventaPromedio: number; aceptacion: number | null;
  margen: number; entregados: number; materialUsado: number; materialCotizado: number;
}
export interface Estadisticas {
  hoy: string;
  periodos: { actual: Rango; mesAnterior: Rango; anioPasado: Rango };
  /** null: todavía no hay datos de ese periodo (la pantalla lo indica). */
  resumen: { actual: ResumenPeriodo; mesAnterior: ResumenPeriodo | null; anioPasado: ResumenPeriodo | null };
  sinRespuesta: { cantidad: number; monto: number; venceEnDias: number | null };
  formasPago: { total: number; formas: { clave: string; nombre: string; monto: number; pct: number; pctAntes: number | null }[] };
  porMueble: { nombre: string; n: number }[];
  porServicio: { nombre: string; n: number }[];
  telas: { nombre: string; yardas: number }[];
  serieDia: { fecha: string; margen: number; entregados: number }[];
  serieMeses: { mes: string; margen: number; entregados: number }[];
}

export const panelApi = API_URL
  ? {
    hoy: () => apiFetch<PanelHoy>('/admin/panel/hoy'),
    estadisticas: () => apiFetch<Estadisticas>('/admin/panel/estadisticas'),
  }
  : {
    hoy: async () => panelDeEjemplo(),
    estadisticas: async () => estadisticasDeEjemplo(),
  };
