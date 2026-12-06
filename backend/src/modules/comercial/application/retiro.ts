// Retiro en el taller (decisiones AP, 02/12): el cliente que eligió «Lo llevo y lo recojo yo» no reserva turnos. Trae el
// mueble en el horario de atención (lo registra el Administrador en Recepciones) y, cuando está terminado, el pedido pasa a
// «Listo para retiro» con un aviso que dice dónde y en qué horario retirarlo. Al llevárselo, el Administrador marca
// «Entregado en el taller»: pasa por la máquina de estados y, si ya está pagado, el pedido se cierra solo (decisiones AO).
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { parametroTexto } from '../../../shared/infrastructure/parametros.js';
import { avisoAlCliente, enviarCorreos, guardarAvisos } from '../../../shared/infrastructure/avisos.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { tipoDePedido } from '../domain/pedido.js';
import { cambiarEstadoPedido } from './estadoPedido.js';
import { cerrarSiPagado } from './pagos.js';

interface Quien { usuarioId: number; ip?: string }

/** «09:30-12:00» → «9:30 a 12:00». */
const rango = (x: string) => x.trim().replace(/[–-]/, ' a ').replace(/(^|a )0(\d)/g, '$1$2');

/**
 * El horario de atención del taller: el mismo de las citas en el local (Parámetros › «Horario de citas» mañana y tarde),
 * p. ej. «9:30 a 12:00 y 15:00 a 17:00». No hay un parámetro aparte: es cuando hay alguien para atender.
 */
export async function horarioAtencion(db: Db = prisma) {
  const [m, t] = await Promise.all([parametroTexto(db, 'agenda.turnos_manana'), parametroTexto(db, 'agenda.turnos_tarde')]);
  return [m, t].filter((x) => x && x.trim()).map(rango).join(' y ');
}

/** Dónde y cuándo llevar o retirar el mueble: lo que ve el cliente en Mis pedidos y en el aviso. */
export async function tallerParaCliente(db: Db = prisma) {
  const [direccion, horario] = await Promise.all([parametroTexto(db, 'taller.direccion'), horarioAtencion(db)]);
  return { direccion, horario };
}

/** «Entregado en el taller»: el cliente se llevó su pedido. Solo desde «Listo para retiro». */
export async function entregarEnTaller(codigo: string, q: Quien, correo: Correo) {
  const avisos = await prisma.$transaction(async (tx) => {
    const p = await tx.pedido.findUnique({ where: { codigo }, include: { solicitud: { select: { traslado: true, muebles: { select: { servicio: true } } } } } });
    if (!p) throw new ReglaNegocioError('No encontramos ese pedido.', 404);
    if (p.estado !== 'Listo para retiro') throw new ReglaNegocioError(`El pedido ${codigo} está «${p.estado}»: se entrega en el taller cuando está listo para retiro.`, 409);
    const tipo = tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado);
    await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo }, 'Entregado', 'Retirado en el taller', q);
    const texto = `Entregamos su ${p.descripcion.toLowerCase()} (pedido ${p.codigo}) en el taller. ¡Gracias por confiar en Garwood!`;
    const lista = [
      ...await avisoAlCliente(tx, p.clienteId, { solicitudId: p.solicitudId, tipo: 'pedido_avance', titulo: `Pedido entregado · ${p.codigo}`, mensaje: texto, enlace: '/cliente/pedidos/anteriores' }, `Pedido entregado · ${p.codigo}`, texto),
      // Si ya estaba pagado, se cierra en el acto; si debe, se cierra al registrar el pago (decisiones AO).
      ...await cerrarSiPagado(tx, p.id, q),
    ];
    await guardarAvisos(tx, lista);
    return lista;
  });
  await enviarCorreos(correo, avisos);
}
