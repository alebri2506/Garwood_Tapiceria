// W6b Mis pedidos · Anteriores (CU-H06 · decisiones AV, 05/12): los pedidos del cliente con sesión que ya terminaron
// («Cerrado»: entregado y pagado; «Cancelado»). Solo lo que el cliente puede ver (RG-07, RG-08): qué se hizo, tela,
// traslado, total, sus pagos confirmados con recibo, cómo fue el pedido y hasta cuándo puede reportar un problema.
// Nunca costos, márgenes ni precio sugerido. Es de solo lectura: no escribe en la bitácora.
import type { Prisma } from '@prisma/client';
import { prisma } from '../../../shared/infrastructure/prisma.js';
import type { AlmacenArchivos } from '../../../shared/infrastructure/archivos.js';
import { parametroNumero } from '../../../shared/infrastructure/parametros.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { SERVICIOS } from '../domain/solicitud.js';
import { tipoDePedido } from '../domain/pedido.js';
import { enNY } from '../domain/agenda.js';

const num = (d: { toString(): string } | null | undefined) => (d == null ? 0 : Number(d.toString()));
const nombreServicio = (codigo: string) => SERVICIOS.find((x) => x.codigo === codigo)?.nombre.replace(' (desde una foto)', '') ?? codigo;
const SEGUNDOS_ENLACE = 15 * 60;
const DIA_MS = 86_400_000;

/** Cómo se cuenta cada paso al cliente (solo los que le importan; sin estados internos como «Esperando material»). */
const EVENTO: Record<string, string> = {
  'Listo para producir': 'Su mueble y los materiales listos en el taller',
  'En producción': 'Empezamos el trabajo',
  Terminado: 'Terminamos el trabajo',
  'En reparto': 'Salió a entrega',
  'Listo para retiro': 'Listo para retirar en el taller',
  Entregado: 'Entregado',
  Cerrado: 'Pagado en su totalidad',
  Cancelado: 'Pedido cancelado',
};

export async function misPedidosAnteriores(usuarioId: number, almacen: AlmacenArchivos, ahora = new Date()) {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  if (!u?.clienteId) throw new ReglaNegocioError('Solo un cliente puede ver sus pedidos.', 403);
  return pedidosTerminados({ clienteId: u.clienteId }, almacen, ahora, false);
}

/**
 * A12 Historial del Administrador (CU-H04 · decisiones AY): los trabajos terminados de todos los clientes, con quién fue
 * el cliente para buscarlo por nombre o teléfono. Lo mismo que ve el cliente en Anteriores (sin costos internos).
 */
export async function historialAdmin(almacen: AlmacenArchivos, ahora = new Date()) {
  return pedidosTerminados({}, almacen, ahora, true);
}

const nombreCliente = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();

async function pedidosTerminados(filtro: Prisma.PedidoWhereInput, almacen: AlmacenArchivos, ahora: Date, conCliente: boolean) {
  const plazoReclamo = await parametroNumero(prisma, 'reclamo.plazo_dias');

  const pedidos = await prisma.pedido.findMany({
    where: { ...filtro, estado: { in: ['Cerrado', 'Cancelado'] } },
    orderBy: { fechaCreacion: 'desc' },
    include: {
      cliente: true,
      pagos: { where: { estado: 'Confirmado' }, orderBy: { fecha: 'asc' } },
      historial: { orderBy: { fecha: 'asc' } },
      fotos: { where: { tipo: { in: ['entrega', 'final'] } }, orderBy: { id: 'desc' }, take: 1 },
      cotizacion: { include: { muebles: { include: { actividades: { orderBy: { orden: 'asc' } }, telas: { include: { material: true } } } } } },
      solicitud: {
        include: { direccion: true, muebles: { orderBy: { orden: 'asc' }, include: { tipoMueble: true, telas: { orderBy: { orden: 'asc' } }, adjuntos: { where: { tipo: 'foto' }, orderBy: { id: 'asc' }, take: 1 } } } },
      },
    },
  });

  const url = (ruta: string | undefined) => (ruta ? almacen.urlTemporal(ruta, SEGUNDOS_ENLACE).catch(() => null) : Promise.resolve(null));
  return Promise.all(pedidos.map(async (p) => {
    const s = p.solicitud;
    const cot = p.cotizacion;
    const tipo = tipoDePedido(s.muebles.map((m) => m.servicio), s.traslado);
    const entregado = p.historial.find((h) => h.estadoNuevo === 'Entregado')?.fecha ?? null;
    const final = p.historial.find((h) => h.estadoNuevo === p.estado)?.fecha ?? p.fechaCreacion;
    // Plazo para reportar un problema (CU-D08): N días desde la entrega (parámetro `reclamo.plazo_dias`).
    const reclamoHasta = entregado ? new Date(entregado.getTime() + plazoReclamo * DIA_MS) : null;
    return {
      codigo: p.codigo, estado: p.estado as 'Cerrado' | 'Cancelado', descripcion: p.descripcion,
      ...(conCliente ? { cliente: { nombre: nombreCliente(p.cliente), telefono: p.cliente.telefono, ciudad: s.direccion?.ciudad ?? null, email: p.cliente.email } } : {}),
      muebles: s.muebles.map((m) => {
        const cm = cot?.muebles.find((x) => x.solicitudMuebleId === m.id);
        return {
          tipo: m.tipoMueble.nombre, cantidad: m.cantidad, servicio: nombreServicio(m.servicio),
          actividades: (cm?.actividades ?? []).map((a) => a.nombre),
          telas: (cm?.telas ?? []).map((t) => ({ nombre: `${t.material.nombre}${t.material.numeroColor ? ` · color ${t.material.numeroColor}` : ''}`, yardas: num(t.yardas) })),
        };
      }),
      total: num(cot?.total), transporte: num(cot?.transporte), impuesto: num(cot?.impuesto),
      traslado: s.traslado, conMueble: tipo.conMueble, delivery: tipo.delivery, telaOpcion: s.telaOpcion,
      piezas: p.piezas,
      creado: enNY(p.fechaCreacion).fecha,
      entregado: entregado ? enNY(entregado).fecha : null,
      terminado: enNY(final).fecha,
      reclamo: reclamoHasta ? { hasta: enNY(reclamoHasta).fecha, abierto: p.estado !== 'Cancelado' && ahora < reclamoHasta, dias: plazoReclamo } : null,
      eventos: [{ fecha: enNY(p.fechaCreacion).fecha, texto: 'Pedido confirmado' }, ...p.historial.filter((h) => h.estadoAnterior && EVENTO[h.estadoNuevo]).map((h) => ({ fecha: enNY(h.fecha).fecha, texto: h.motivo && h.estadoNuevo === 'Cancelado' ? `${EVENTO[h.estadoNuevo]} · ${h.motivo}` : EVENTO[h.estadoNuevo]! }))],
      pagos: p.pagos.map((x) => ({ concepto: x.concepto, metodo: x.origen === 'pasarela' ? 'tarjeta en línea' : x.metodo, monto: num(x.monto), fecha: enNY(x.fechaRevision ?? x.fecha).fecha, recibo: x.recibo })),
      // Antes: la primera foto que mandó en su solicitud. Después: la del mueble entregado (o la del taller al terminar).
      fotoAntes: await url(s.muebles.find((m) => m.adjuntos[0])?.adjuntos[0]?.ruta),
      fotoDespues: await url(p.fotos[0]?.ruta),
      // «Repetir trabajo» (CU-H05 · decisiones AW): lo que se precarga en una solicitud nueva. Las telas son las que se
      // usaron (las de la cotización; por partes, las que eligió); los precios no viajan: se cotiza con los de hoy.
      repetir: {
        muebles: s.muebles.map((m) => {
          const cm = cot?.muebles.find((x) => x.solicitudMuebleId === m.id);
          const usadas = m.modoTela === 'partes' ? m.telas.map((t) => ({ materialId: t.materialId, parteId: t.parteId }))
            : (cm?.telas ?? []).map((t) => ({ materialId: t.materialId, parteId: null as number | null }));
          return { tipoMuebleId: m.tipoMuebleId, servicio: m.servicio, acabado: m.acabado, cantidad: m.cantidad, medidas: m.medidas, modoTela: m.modoTela, telas: usadas.length ? usadas : m.telas.map((t) => ({ materialId: t.materialId, parteId: t.parteId })) };
        }),
        tela: s.telaOpcion, mismaTela: s.mismaTela, telaDescripcion: s.telaDescripcion, telaConocida: s.telaConocida,
        traslado: s.traslado, direccionId: s.direccionId,
      },
    };
  }));
}
