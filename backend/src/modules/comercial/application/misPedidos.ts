// W6a Mis pedidos · En curso (CU-C16): los pedidos del cliente con sesión que todavía no terminan (RG-07).
// Solo lo que el cliente puede ver: qué se hará, tela, traslado, recojo, total, pagos confirmados y saldo (RG-08: nada de
// costos internos). Es de solo lectura: no escribe en la bitácora. El saldo se calcula, nunca se guarda (CU-C12).
import { prisma } from '../../../shared/infrastructure/prisma.js';
import type { AlmacenArchivos } from '../../../shared/infrastructure/archivos.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { SERVICIOS } from '../domain/solicitud.js';
import { tipoDePedido } from '../domain/pedido.js';
import { entregaDelPedido } from '../../despacho/application/salidas.js';
import { tallerParaCliente } from './retiro.js';

/** Estados en los que el pedido ya salió de «En curso» (pasa a Anteriores o se canceló). */
/** Fuera de «En curso» (decisiones AQ): un pedido «Entregado» sigue en curso mientras deba algo; al pagarlo se cierra solo (AO). */
export const PEDIDO_TERMINADO = ['Cerrado', 'Cancelado'] as const;

const num = (d: { toString(): string } | null | undefined) => (d == null ? 0 : Number(d.toString()));
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const nombreServicio = (codigo: string) => SERVICIOS.find((x) => x.codigo === codigo)?.nombre.replace(' (desde una foto)', '') ?? codigo;
const SEGUNDOS_ENLACE = 15 * 60;

export async function misPedidosEnCurso(usuarioId: number, almacen: AlmacenArchivos) {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!u?.clienteId) throw new ReglaNegocioError('Solo un cliente puede ver sus pedidos.', 403);

  const pedidos = await prisma.pedido.findMany({
    where: { clienteId: u.clienteId, estado: { notIn: [...PEDIDO_TERMINADO] } },
    orderBy: { fechaCreacion: 'desc' },
    include: {
      recojo: { include: { direccion: true } },
      pagos: { where: { estado: 'Confirmado' }, orderBy: { fecha: 'asc' } },
      // Avance real del taller (T2): solo si cada trabajo está hecho; nunca horas ni costos (RG-08).
      ordenTrabajo: { select: { actividades: { orderBy: { orden: 'asc' }, select: { hecha: true, fechaHecha: true } } } },
      cotizacion: { include: { muebles: { include: { actividades: { orderBy: { orden: 'asc' } }, telas: { include: { material: true } } } } } },
      solicitud: {
        include: {
          direccion: true,
          muebles: { orderBy: { orden: 'asc' }, include: { tipoMueble: true, adjuntos: { where: { tipo: 'foto' }, orderBy: { id: 'asc' }, take: 1 } } },
        },
      },
    },
  });

  // Dónde y en qué horario traer o retirar el mueble (decisiones AP): el horario de atención de Parámetros.
  const taller = await tallerParaCliente();
  return Promise.all(pedidos.map(async (p) => {
    const s = p.solicitud;
    const cot = p.cotizacion;
    const total = num(cot?.total);
    const pagado = p.pagos.reduce((a, x) => a + num(x.monto), 0);
    // La OT copia las actividades de la cotización en el mismo orden (mueble por mueble · materialesPedido.ts).
    const hechas = p.ordenTrabajo?.actividades ?? [];
    let i = 0;
    const trabajosDe = new Map(s.muebles.map((m) => [m.id, (cot?.muebles.find((x) => x.solicitudMuebleId === m.id)?.actividades ?? []).map((a) => ({ nombre: a.nombre, hecha: Boolean(hechas[i++]?.hecha) }))]));
    const muebles = await Promise.all(s.muebles.map(async (m) => {
      const cm = cot?.muebles.find((x) => x.solicitudMuebleId === m.id);
      const foto = m.adjuntos[0];
      return {
        tipo: m.tipoMueble.nombre, cantidad: m.cantidad, servicio: nombreServicio(m.servicio),
        trabajos: trabajosDe.get(m.id) ?? [],
        telas: (cm?.telas ?? []).map((t) => [t.material.nombre, t.material.numeroColor].filter(Boolean).join(' ')),
        foto: foto ? await almacen.urlTemporal(foto.ruta, SEGUNDOS_ENLACE).catch(() => null) : null,
      };
    }));
    const r = p.recojo && p.recojo.estado !== 'Cancelado' ? p.recojo : null;
    return {
      codigo: p.codigo, estado: p.estado, descripcion: p.descripcion,
      creado: p.fechaCreacion.toISOString(), taller,
      solicitud: s.codigo, cotizacion: cot?.codigo ?? null,
      traslado: s.traslado, telaOpcion: s.telaOpcion,
      // Fabricación a medida: no hay mueble del cliente que recoger (decisiones P). Recibido: ya llegó al taller.
      conMueble: tipoDePedido(s.muebles.map((m) => m.servicio), s.traslado).conMueble, recibido: Boolean(p.fechaRecepcion),
      direccion: r?.direccion?.direccion ?? s.direccion?.direccion ?? null,
      muebles,
      avance: {
        hechas: hechas.filter((a) => a.hecha).length, total: hechas.length,
        actualizado: hechas.reduce<Date | null>((u, a) => (a.fechaHecha && (!u || a.fechaHecha > u) ? a.fechaHecha : u), null)?.toISOString() ?? null,
      },
      recojo: r ? { tipo: r.tipo, fecha: iso(r.fecha), hora: r.hora, duracionMin: r.duracionMin, estado: r.estado } : null,
      // W7 (decisiones AD): la entrega programada y si todavía puede avisar «No estaré».
      entrega: await entregaDelPedido(p.id),
      cuenta: {
        total, transporte: num(cot?.transporte), pagado, saldo: Math.max(0, Math.round((total - pagado) * 100) / 100),
        // Lo que informó (Zelle) o cobró el repartidor y el taller todavía no confirma (decisiones AQ).
        porConfirmar: num((await prisma.pago.aggregate({ where: { pedidoId: p.id, estado: 'Por confirmar' }, _sum: { monto: true } }))._sum.monto),
        pagos: p.pagos.map((x) => ({ concepto: x.concepto, metodo: x.metodo, monto: num(x.monto), fecha: x.fecha.toISOString() })),
      },
    };
  }));
}
