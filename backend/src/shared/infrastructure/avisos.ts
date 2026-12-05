import { correoPermitido, type TipoAvisoCliente } from '../domain/tiposAviso.js';
import type { Correo } from './correo.js';
import { logger } from './logger.js';
import { prisma, type Db } from './prisma.js';

/** Un aviso para un usuario: siempre queda como notificación y, si trae correo, también se envía (RG-05). */
export interface Aviso {
  usuarioId: number;
  solicitudId?: number;
  tipo: string;
  titulo: string;
  mensaje: string;
  enlace?: string;
  correo?: { para: string; asunto: string; texto: string };
}

/** Guarda las notificaciones (dentro de la transacción del caso de uso). */
export async function guardarAvisos(db: Db, avisos: Aviso[]) {
  if (!avisos.length) return;
  await db.notificacion.createMany({
    data: avisos.map(({ correo: _c, ...a }) => ({ ...a, solicitudId: a.solicitudId ?? null, enlace: a.enlace ?? null })),
  });
}

/** Envía los correos después de confirmar la transacción: si el correo falla, lo hecho no se deshace. */
export async function enviarCorreos(correo: Correo, avisos: Aviso[]) {
  for (const a of avisos) {
    if (!a.correo) continue;
    try {
      await correo.enviar(a.correo);
    } catch (err) {
      logger.error({ err, tipo: a.tipo, usuarioId: a.usuarioId }, 'No se pudo enviar el correo del aviso (la notificación sí quedó)');
    }
  }
}

/** Usuarios activos con rol Administrador: reciben los avisos del taller. */
export async function administradores(db: Db = prisma) {
  return db.usuario.findMany({ where: { activo: true, rol: { nombre: 'Administrador' } }, select: { id: true } });
}

/** Avisos para todos los administradores (solo notificación en la plataforma). */
export async function avisosAlTaller(db: Db, a: Omit<Aviso, 'usuarioId' | 'correo'>): Promise<Aviso[]> {
  return (await administradores(db)).map((u) => ({ ...a, usuarioId: u.id }));
}

/**
 * Avisos al repartidor (decisiones AM): solo en su campana, sin correo, y solo lo que le cambia el trabajo (salida nueva,
 * cambios en su salida, recojo nuevo). Con `conductorId`, a ese conductor; sin él (los recojos no tienen conductor
 * asignado), a todos los conductores activos.
 */
export async function avisosAlConductor(db: Db, conductorId: number | null, a: Omit<Aviso, 'usuarioId' | 'correo'>): Promise<Aviso[]> {
  const ids = conductorId != null ? [conductorId]
    : (await db.usuario.findMany({ where: { activo: true, rol: { nombre: 'Conductor' } }, select: { id: true } })).map((u) => u.id);
  return ids.map((usuarioId) => ({ ...a, usuarioId }));
}

/** Enlace de un aviso al repartidor: abre ese día en su app («Fecha»). */
export const enlaceDiaConductor = (fecha: string) => `/conductor?vista=fecha&f=${fecha}`;

/**
 * Aviso al cliente: siempre queda en su campana si tiene usuario (RG-05). El correo depende del tipo (decisiones E.3):
 * los obligatorios llegan siempre; los informativos, solo si no los apagó en Mi perfil.
 */
export async function avisoAlCliente(
  db: Db, clienteId: number, a: Omit<Aviso, 'usuarioId' | 'correo' | 'tipo'> & { tipo: TipoAvisoCliente }, asunto: string, texto: string,
): Promise<Aviso[]> {
  const cliente = await db.cliente.findUnique({ where: { id: clienteId }, include: { usuario: true } });
  if (!cliente?.usuario) return [];
  const correo = correoPermitido(a.tipo, cliente) ? { para: cliente.email!, asunto, texto } : undefined;
  return [{ ...a, usuarioId: cliente.usuario.id, correo }];
}
