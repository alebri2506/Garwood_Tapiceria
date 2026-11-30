// Las pruebas comparten base y pueden correr en cualquier orden: las que retiran material o llenan el estante lo dejan como
// estaba, para que las de Inventario (que cuentan con el stock y el consumo del seed) no dependan de quién corrió antes.
import { prisma } from '../src/shared/infrastructure/prisma.js';

export async function fotoDelStock() {
  const antes = await prisma.material.findMany({ select: { id: true, stockFisico: true } });
  const ultimo = (await prisma.movimientoInventario.aggregate({ _max: { id: true } }))._max.id ?? 0;
  return async () => {
    for (const m of antes) await prisma.material.update({ where: { id: m.id }, data: { stockFisico: m.stockFisico } });
    await prisma.movimientoInventario.deleteMany({ where: { id: { gt: ultimo }, pedido: { solicitud: { codigo: { startsWith: 'SOL-9' } } } } });
  };
}
