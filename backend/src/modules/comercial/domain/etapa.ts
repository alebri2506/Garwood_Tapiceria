// Cuánto lleva un pedido en su etapa (decisiones S, 25/11): reemplaza a la fecha para terminar. El negocio dice «de 1 a 2
// semanas», así que no se promete una fecha: solo se cuenta. Interno (Administrador y taller); el cliente no lo ve.
import { enNY } from './agenda.js';

export interface Etapa {
  /** Día (New Jersey) en que entró a la etapa. */
  desde: string;
  /** Días que lleva: 0 = entró hoy. */
  dias: number;
  /** Lleva más de `pedido.plazo_dias` listo sin empezar o en producción: solo una señal, no bloquea ni avisa al cliente. */
  largo: boolean;
}

interface PedidoConEtapa {
  estado: string;
  fechaCreacion: Date;
  /** De lo más antiguo a lo más reciente. */
  historial: { estadoNuevo: string; fecha: Date }[];
  ordenTrabajo: { fechaInicio: Date | null } | null;
}

const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/**
 * Desde cuándo está en su etapa: la última vez que pasó a ese estado. En producción cuenta desde que se inició el trabajo
 * (una pausa no lo vuelve a cero). Los pedidos anteriores al historial cuentan desde que se crearon.
 */
export function etapaDe(p: PedidoConEtapa, hoy: string, limite: number): Etapa {
  const entrada = [...p.historial].reverse().find((h) => h.estadoNuevo === p.estado)?.fecha;
  const instante = (p.estado === 'En producción' ? p.ordenTrabajo?.fechaInicio : null) ?? entrada ?? p.fechaCreacion;
  const desde = enNY(instante).fecha;
  const dias = Math.max(0, diasEntre(desde, hoy));
  return { desde, dias, largo: (p.estado === 'Listo para producir' || p.estado === 'En producción') && dias > limite };
}
