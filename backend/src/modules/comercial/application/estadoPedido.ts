// El ÚNICO lugar donde cambia el estado de un pedido (RG-09 · CLAUDE.md §5): valida con la máquina de estados según el
// tipo de pedido (domain/pedido.ts), cambia solo si sigue en el estado leído, y deja el historial y la bitácora (RG-02).
// Lo usan Pedidos (A6b), el nacimiento del pedido y el Inventario (cuando llega el material).
import type { Db } from '../../../shared/infrastructure/prisma.js';
import { registrarBitacora } from '../../../shared/infrastructure/bitacora.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { esEstadoPedido, puedePasar, type EstadoPedido, type TipoPedido } from '../domain/pedido.js';

export async function cambiarEstadoPedido(
  tx: Db, p: { id: number; codigo: string; estado: string; tipo: TipoPedido }, nuevo: EstadoPedido, motivo: string,
  q: { usuarioId: number | null; ip?: string }, extra: Record<string, unknown> = {},
) {
  if (!esEstadoPedido(p.estado)) throw new ReglaNegocioError(`Estado de pedido desconocido: ${p.estado}.`, 500);
  const de = p.estado;
  if (!puedePasar(de, nuevo, p.tipo)) throw new ReglaNegocioError(`El pedido ${p.codigo} está «${de}»: no puede pasar a «${nuevo}».`, 409);
  const r = await tx.pedido.updateMany({ where: { id: p.id, estado: de }, data: { estado: nuevo, ...extra } });
  if (r.count === 0) throw new ReglaNegocioError(`El pedido ${p.codigo} cambió mientras lo revisaba. Vuelva a abrirlo.`, 409);
  await tx.historialEstadoPedido.create({ data: { pedidoId: p.id, estadoAnterior: de, estadoNuevo: nuevo, motivo, usuarioId: q.usuarioId } });
  await registrarBitacora(tx, {
    usuarioId: q.usuarioId ?? undefined, modulo: 'comercial', accion: 'pedido_estado', entidad: 'pedido', entidadId: p.id,
    valorAnterior: { estado: de }, valorNuevo: { estado: nuevo, motivo }, ip: q.ip,
  });
}
