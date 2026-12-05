// CU-C14 · el pedido nace en UN solo lugar, sea cual sea el camino (aceptó en la cita, en su cuenta sin adelanto, pagó con
// tarjeta o el Administrador registró el adelanto). Aquí se decide (decisiones P):
//  - su estado inicial según el tipo (con mueble del cliente → «Esperando mueble»; fabricación a medida → «Esperando
//    material»), con la máquina de estados de domain/pedido.ts;
//  - la primera línea de su historial de estados (RG-02);
//  - su orden de trabajo, la reserva del stock y el encargo de la tela (etapa 2 · decisiones Q). Una fabricación a medida
//    con todo el material en el estante pasa sola a «Listo para producir» (solo notificación: el correo del pedido ya sale).
import type { Db } from '../../../shared/infrastructure/prisma.js';
import { estadoInicial, tipoDePedido } from '../domain/pedido.js';
import { prepararPedido, revisarListoParaProducir } from './materialesPedido.js';

const codigoPedido = (n: number) => `PED-${String(n).padStart(4, '0')}`;

/** El siguiente PED-0000 (los pedidos de ejemplo tienen códigos propios: se sigue desde el mayor). */
export async function siguienteCodigoPedido(tx: Db) {
  const [r] = await tx.$queryRaw<{ n: number | null }[]>`SELECT MAX(CAST(SUBSTRING(codigo FROM 5) AS INTEGER)) AS n FROM pedido WHERE codigo ~ '^PED-[0-9]+$'`;
  return codigoPedido(Number(r?.n ?? 0) + 1);
}

interface SolicitudParaPedido {
  id: number;
  clienteId: number;
  traslado: string | null;
  muebles: { cantidad: number; servicio: string; tipoMueble: { nombre: string } }[];
}

/** Crea el pedido de una cotización aceptada. `usuarioId` vacío: lo creó el sistema (p. ej. el aviso de la pasarela). */
export async function crearPedido(tx: Db, s: SolicitudParaPedido, cotizacionId: number, usuarioId: number | null) {
  const codigo = await siguienteCodigoPedido(tx);
  const tipo = tipoDePedido(s.muebles.map((m) => m.servicio), s.traslado);
  const estado = estadoInicial(tipo);
  const descripcion = s.muebles.map((m) => `${m.cantidad > 1 ? `${m.cantidad} × ` : ''}${m.tipoMueble.nombre}`).join(', ').slice(0, 120);
  const pedido = await tx.pedido.create({
    data: { codigo, solicitudId: s.id, clienteId: s.clienteId, estado, descripcion, cotizacionId },
  });
  await tx.historialEstadoPedido.create({
    data: { pedidoId: pedido.id, estadoAnterior: null, estadoNuevo: estado, motivo: tipo.conMueble ? 'Nace el pedido: falta traer el mueble al taller' : 'Nace el pedido: fabricación a medida, falta el material', usuarioId },
  });
  await prepararPedido(tx, pedido.id);
  if (!tipo.conMueble) await revisarListoParaProducir(tx, pedido.id);
  const final = await tx.pedido.findUniqueOrThrow({ where: { id: pedido.id } });
  return { pedido: final, codigo, estado: final.estado, tipo };
}
