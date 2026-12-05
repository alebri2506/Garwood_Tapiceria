// Pedidos · etapa 2 (CU-A02, A05 · decisiones Q, 22/11): lo que se prepara al nacer el pedido y cuándo puede producirse.
//  - Al nacer: se emite la ORDEN DE TRABAJO (las actividades de la cotización congelada), se RESERVA el stock (baja el
//    disponible, no el físico) y la tela que pone el taller se ENCARGA al proveedor «lo antes posible».
//  - Materiales completos = cada reserva tiene en el estante lo que le toca (por orden de llegada de las reservas) y toda
//    la tela encargada ya llegó.
//  - «Listo para producir» es AUTOMÁTICO: con el mueble en el taller (si lo hay) y los materiales completos. Se revisa al
//    recibir el mueble y cada vez que entra material (compra recibida, corrección o conteo).
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { avisoAlCliente, guardarAvisos, type Aviso } from '../../../shared/infrastructure/avisos.js';
import { logger } from '../../../shared/infrastructure/logger.js';
import { MOTIVOS_CON_PEDIDO } from '../../almacen/domain/inventario.js';
import { hoyNegocio, leerFecha } from '../domain/calendario.js';
import { tipoDePedido } from '../domain/pedido.js';
import { cambiarEstadoPedido } from './estadoPedido.js';

const num = (d: { toString(): string } | null | undefined) => (d == null ? 0 : Number(d.toString()));
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Materiales de stock de una actividad (la tela va aparte) × la cantidad del mueble; el taller los registra al hacerla. */
function materialesDeActividad(materiales: { materialId: number; cantidad: { toString(): string }; material: { categoria: string } }[], muebles: number) {
  const suma = new Map<number, number>();
  for (const x of materiales) if (x.material.categoria !== 'tela') suma.set(x.materialId, (suma.get(x.materialId) ?? 0) + num(x.cantidad) * muebles);
  return [...suma].map(([materialId, plan]) => ({ materialId, plan: r2(plan) })).filter((x) => x.plan > 0);
}

/** Al nacer el pedido: emite su OT, reserva el stock y encarga la tela. Se llama dentro de la transacción que lo crea. */
export async function prepararPedido(tx: Db, pedidoId: number) {
  const p = await tx.pedido.findUniqueOrThrow({
    where: { id: pedidoId },
    include: {
      cotizacion: {
        include: {
          muebles: {
            include: {
              mueble: { include: { tipoMueble: true } },
              actividades: { orderBy: { orden: 'asc' }, include: { materiales: { include: { material: true } } } },
              telas: true,
            },
          },
        },
      },
    },
  });
  const muebles = [...(p.cotizacion?.muebles ?? [])].sort((a, b) => a.mueble.orden - b.mueble.orden);

  // 1) Orden de trabajo: mismo número que el pedido (PED-0003 → OT-0003). Horas por la cantidad del mueble.
  let orden = 0;
  await tx.ordenTrabajo.create({
    data: {
      pedidoId: p.id, codigo: `OT-${p.codigo.slice(4)}`,
      actividades: {
        create: muebles.flatMap((m) => m.actividades.map((a) => ({
          orden: ++orden,
          mueble: `${m.mueble.cantidad > 1 ? `${m.mueble.cantidad} × ` : ''}${m.mueble.tipoMueble.nombre}`,
          nombre: a.nombre, horasPlan: r2(num(a.horasPersona) * m.mueble.cantidad),
          materiales: { create: materialesDeActividad(a.materiales, m.mueble.cantidad) },
        }))),
      },
    },
  });

  // 2) Reservas de stock (todo lo que no es tela, incluidos los insumos de proceso): actividad × cantidad del mueble.
  const reservas = new Map<number, number>();
  for (const m of muebles) for (const a of m.actividades) for (const x of a.materiales) {
    if (x.material.categoria === 'tela') continue;
    reservas.set(x.materialId, r2((reservas.get(x.materialId) ?? 0) + num(x.cantidad) * m.mueble.cantidad));
  }
  const filas = [...reservas].filter(([, c]) => c > 0);
  if (filas.length) await tx.reservaMaterial.createMany({ data: filas.map(([materialId, cantidad]) => ({ pedidoId: p.id, materialId, cantidad })) });

  // 3) Tela que pone el taller: se encarga al proveedor lo antes posible (aparece en Inventario › Reponer).
  const telas = new Map<number, { yardas: number; precio: number }>();
  for (const m of muebles) for (const t of m.telas) {
    const ya = telas.get(t.materialId);
    telas.set(t.materialId, { yardas: r2((ya?.yardas ?? 0) + num(t.yardas)), precio: Math.max(ya?.precio ?? 0, num(t.precio)) });
  }
  const encargos = [...telas].filter(([, t]) => t.yardas > 0);
  if (encargos.length) {
    await tx.encargoTela.createMany({
      data: encargos.map(([materialId, t]) => ({ pedidoId: p.id, materialId, cantidad: t.yardas, precio: t.precio, estado: 'por_encargar', fechaNecesaria: leerFecha(hoyNegocio()) })),
    });
  }
  return { ot: `OT-${p.codigo.slice(4)}`, reservas: filas.length, telas: encargos.length };
}

export interface LineaMaterial {
  materialId: number;
  nombre: string;
  unidad: string;
  /** Stock (reservado del estante) o Bajo pedido (tela encargada al proveedor). */
  origen: 'Stock' | 'Bajo pedido';
  necesario: number;
  /** Stock: lo que queda en el estante para este pedido (descontando las reservas anteriores). Tela: lo que llegó. */
  disponible: number;
  estado: 'Reservado' | 'Retirado' | 'Faltante' | 'Por encargar' | 'Encargada' | 'Llegó' | 'Usado' | 'Perdido' | 'No se usó';
  ok: boolean;
  falta: number;
}

/**
 * Lo que usó un pedido que el taller ya terminó: sus reservas se liberaron, así que sale de los movimientos
 * (retirado − devuelto − perdido). Solo para mostrarlo en la ficha (A6b); la tela sale de materialesDelPedido.
 */
export async function stockUsado(db: Db, pedidoId: number): Promise<LineaMaterial[]> {
  const [reservas, movs, perdidasAct, perdidas] = await Promise.all([
    db.reservaMaterial.findMany({ where: { pedidoId, activa: false }, include: { material: true }, orderBy: { id: 'asc' } }),
    db.movimientoInventario.groupBy({ by: ['materialId'], _sum: { cantidad: true }, where: { pedidoId, motivo: { in: MOTIVOS_CON_PEDIDO } } }),
    db.otActividadMaterial.groupBy({ by: ['materialId'], _sum: { perdida: true }, where: { actividad: { ot: { pedidoId } } } }),
    db.mermaPedido.groupBy({ by: ['materialId'], _sum: { cantidad: true }, where: { pedidoId } }), // pérdidas y retazos (S.8)
  ]);
  const neto = new Map(movs.map((m) => [m.materialId, r2(-num(m._sum.cantidad))]));
  // Lo que quedó en el mueble: lo perdido y los retazos no cuentan como usado (se ven en Producción).
  const usado = new Map(movs.map((m) => [m.materialId, r2(-num(m._sum.cantidad) - num(perdidasAct.find((x) => x.materialId === m.materialId)?._sum.perdida) - num(perdidas.find((x) => x.materialId === m.materialId)?._sum.cantidad))]));
  return reservas.map((r) => {
    const u = usado.get(r.materialId) ?? 0;
    return { materialId: r.materialId, nombre: r.material.nombre, unidad: r.material.unidadMedida, origen: 'Stock', necesario: r2(num(r.cantidad)), disponible: Math.max(0, u), estado: u > 0 ? 'Usado' : neto.has(r.materialId) && neto.get(r.materialId)! > 0 ? 'Perdido' : 'No se usó', ok: true, falta: 0 };
  });
}

/**
 * Los materiales del pedido y si están completos. El stock se reparte por orden de llegada de las reservas: si dos pedidos
 * reservan la misma espuma y no alcanza para ambos, el primero la tiene y el segundo queda «Faltante».
 */
export async function materialesDelPedido(db: Db, pedidoId: number) {
  const [propias, encargos] = await Promise.all([
    db.reservaMaterial.findMany({ where: { pedidoId, activa: true }, include: { material: true }, orderBy: { id: 'asc' } }),
    db.encargoTela.findMany({ where: { pedidoId }, include: { material: true }, orderBy: { id: 'asc' } }),
  ]);
  const ids = propias.map((r) => r.materialId);
  const todas = ids.length ? await db.reservaMaterial.findMany({ where: { activa: true, materialId: { in: ids } }, orderBy: [{ fecha: 'asc' }, { id: 'asc' }] }) : [];

  const lineas: LineaMaterial[] = propias.map((r) => {
    const pendiente = r2(num(r.cantidad) - num(r.retirado));
    const antes = todas.filter((x) => x.materialId === r.materialId && x.id !== r.id && (x.fecha < r.fecha || (x.fecha.getTime() === r.fecha.getTime() && x.id < r.id)))
      .reduce((a, x) => a + Math.max(0, num(x.cantidad) - num(x.retirado)), 0);
    const paraEste = r2(Math.max(0, num(r.material.stockFisico) - antes));
    const ok = pendiente <= 0 || paraEste >= pendiente;
    return {
      materialId: r.materialId, nombre: r.material.nombre, unidad: r.material.unidadMedida, origen: 'Stock', necesario: r2(num(r.cantidad)),
      disponible: paraEste, estado: pendiente <= 0 ? 'Retirado' : ok ? 'Reservado' : 'Faltante', ok, falta: ok ? 0 : r2(pendiente - paraEste),
    };
  });
  for (const e of encargos) {
    const llego = e.estado === 'llego';
    lineas.push({
      materialId: e.materialId, nombre: e.material.nombre, unidad: 'yd', origen: 'Bajo pedido', necesario: r2(num(e.cantidad)),
      disponible: llego ? r2(num(e.cantidad)) : 0, estado: llego ? 'Llegó' : e.estado === 'encargada' ? 'Encargada' : 'Por encargar', ok: llego, falta: llego ? 0 : r2(num(e.cantidad)),
    });
  }
  return { lineas, completo: lineas.every((l) => l.ok) };
}

/**
 * Si el pedido ya puede producirse (mueble en el taller si lo hay + materiales completos), lo pasa SOLO a «Listo para
 * producir» (queda en el historial como cambio del sistema) y le avisa al cliente. Devuelve los avisos para enviar.
 */
export async function revisarListoParaProducir(tx: Db, pedidoId: number): Promise<Aviso[]> {
  const p = await tx.pedido.findUniqueOrThrow({ where: { id: pedidoId }, include: { solicitud: { select: { traslado: true, muebles: { select: { servicio: true } } } } } });
  if (p.estado !== 'Esperando material' && p.estado !== 'Generado') return [];
  const tipo = tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado);
  if (tipo.conMueble && !p.fechaRecepcion) return [];
  if (!(await materialesDelPedido(tx, p.id)).completo) return [];
  await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo }, 'Listo para producir',
    tipo.conMueble ? 'Sistema: mueble en el taller y materiales completos' : 'Sistema: materiales completos', { usuarioId: null });
  const titulo = `Su pedido ${p.codigo} está listo para el taller`;
  const mensaje = 'Ya tenemos todo lo necesario: pronto empezamos el trabajo.';
  const avisos = await avisoAlCliente(tx, p.clienteId, { solicitudId: p.solicitudId, tipo: 'pedido_avance', titulo, mensaje, enlace: `/cliente/pedidos?pedido=${p.codigo}` }, titulo, mensaje);
  await guardarAvisos(tx, avisos);
  return avisos;
}

/**
 * Después de que entra material (compra recibida, corrección o conteo): revisa los pedidos que esperaban material.
 * No falla la operación de Inventario: si algo sale mal con un pedido, queda en el log y se sigue con los demás.
 */
export async function revisarPedidosEnEspera(): Promise<Aviso[]> {
  const pendientes = await prisma.pedido.findMany({ where: { estado: 'Esperando material' }, select: { id: true, codigo: true }, orderBy: { id: 'asc' } });
  const avisos: Aviso[] = [];
  for (const p of pendientes) {
    try {
      avisos.push(...(await prisma.$transaction((tx) => revisarListoParaProducir(tx, p.id))));
    } catch (err) {
      logger.error({ err, pedido: p.codigo }, 'No se pudo revisar si el pedido está listo para producir');
    }
  }
  return avisos;
}
