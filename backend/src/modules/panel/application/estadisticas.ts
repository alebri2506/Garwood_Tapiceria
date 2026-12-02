// A21 Estadísticas del mes (decisiones C.7): cobros, ventas y margen del mes en curso comparados con los mismos días del
// mes anterior y del mismo mes del año pasado (si aún no hay datos de ese periodo, va null y la pantalla lo indica);
// formas de pago en porcentaje y lo que más se vende. Solo lectura: nada de esto se guarda.
//  - Cobrado: pagos confirmados con fecha en el periodo (adelantos y saldos).
//  - Ventas cerradas: cotizaciones aceptadas = pedidos creados en el periodo.
//  - Margen bruto: de los pedidos que llegaron a «Entregado» en el periodo (ya cobrados y con el material gastado):
//    lo cobrado − el material retirado del inventario para el pedido (al precio de la ficha) − el transporte cotizado.
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { hoyNegocio, leerFecha } from '../../comercial/domain/calendario.js';
import { enNY, instanteNY } from '../../comercial/domain/agenda.js';
import { SERVICIOS } from '../../comercial/domain/solicitud.js';
import { diasDelRango, margenDe, porcentaje, r2, rangosDeComparacion, ultimos12Meses, type Rango } from '../domain/periodos.js';

const num = (v: unknown) => (v == null ? 0 : Number(v));
const DIA_MS = 86_400_000;
const siguiente = (f: string) => new Date(leerFecha(f)!.getTime() + DIA_MS).toISOString().slice(0, 10);
/** Instantes del rango de Nueva Jersey (`hasta` inclusive). */
const instantes = (r: Rango) => ({ gte: instanteNY(r.desde), lt: instanteNY(siguiente(r.hasta)) });
const dentro = (f: string, r: Rango) => f >= r.desde && f <= r.hasta;
const nombreServicio = (c: string) => SERVICIOS.find((s) => s.codigo === c)?.nombre.replace(' (desde una foto)', '') ?? c;

/** Forma de pago tal como la ve el taller: lo que entra por la pasarela se separa de lo que se registra a mano. */
function formaDePago(metodo: string, origen: string) {
  if (origen === 'pasarela') return metodo === 'tarjeta' ? 'tarjeta_pasarela' : 'ach_pasarela';
  return metodo;
}
export const FORMAS_PAGO: Record<string, string> = {
  tarjeta_pasarela: 'Tarjeta (pasarela)', ach_pasarela: 'Cuenta bancaria · ACH (pasarela)',
  zelle: 'Zelle', cheque: 'Cheque', efectivo: 'Efectivo', tarjeta: 'Tarjeta en persona', transferencia: 'Transferencia',
};

interface PedidoCerrado { fecha: string; cobrado: number; materiales: number; transporte: number; cotizadoMateriales: number }

/** Pedidos que llegaron a «Entregado» dentro de la ventana, con lo que costaron. */
async function pedidosEntregados(db: Db, ventana: Rango): Promise<PedidoCerrado[]> {
  const entregas = await db.historialEstadoPedido.findMany({
    where: { estadoNuevo: 'Entregado', fecha: instantes(ventana) },
    select: { pedidoId: true, fecha: true }, orderBy: { fecha: 'asc' },
  });
  // Si un pedido volvió a entregarse, cuenta la primera vez.
  const primera = new Map<number, Date>();
  for (const e of entregas) if (!primera.has(e.pedidoId)) primera.set(e.pedidoId, e.fecha);
  const ids = [...primera.keys()];
  if (!ids.length) return [];

  const [pedidos, pagos, movimientos] = await Promise.all([
    db.pedido.findMany({ where: { id: { in: ids } }, select: { id: true, cotizacion: { select: { transporte: true, muebles: { select: { materiales: true } } } } } }),
    db.pago.groupBy({ by: ['pedidoId'], where: { pedidoId: { in: ids }, estado: 'Confirmado' }, _sum: { monto: true } }),
    // Retiros (−) y devoluciones (+) del inventario para cada pedido.
    db.movimientoInventario.findMany({ where: { pedidoId: { in: ids } }, select: { pedidoId: true, cantidad: true, material: { select: { precio: true } } } }),
  ]);
  return pedidos.map((p) => ({
    fecha: enNY(primera.get(p.id)!).fecha,
    cobrado: num(pagos.find((x) => x.pedidoId === p.id)?._sum.monto),
    materiales: r2(Math.max(0, -movimientos.filter((m) => m.pedidoId === p.id).reduce((t, m) => t + num(m.cantidad) * num(m.material.precio), 0))),
    transporte: num(p.cotizacion?.transporte),
    cotizadoMateriales: r2((p.cotizacion?.muebles ?? []).reduce((t, m) => t + num(m.materiales), 0)),
  }));
}

/** Cobros, ventas y margen de un periodo. */
async function resumen(db: Db, r: Rango, entregados: PedidoCerrado[]) {
  const [pagos, pedidos, publicadas, aceptadas] = await Promise.all([
    db.pago.findMany({ where: { estado: 'Confirmado', fecha: instantes(r) }, select: { monto: true, concepto: true } }),
    db.pedido.findMany({ where: { fechaCreacion: instantes(r), estado: { not: 'Cancelado' } }, select: { cotizacion: { select: { total: true } } } }),
    db.cotizacion.count({ where: { fechaPublicacion: instantes(r) } }),
    db.cotizacion.count({ where: { fechaPublicacion: instantes(r), estado: 'Aceptada' } }),
  ]);
  const cerrados = entregados.filter((p) => dentro(p.fecha, r));
  const ventasMonto = r2(pedidos.reduce((t, p) => t + num(p.cotizacion?.total), 0));
  return {
    cobrado: r2(pagos.reduce((t, p) => t + num(p.monto), 0)),
    adelantos: r2(pagos.filter((p) => p.concepto === 'adelanto').reduce((t, p) => t + num(p.monto), 0)),
    saldos: r2(pagos.filter((p) => p.concepto !== 'adelanto').reduce((t, p) => t + num(p.monto), 0)),
    ventas: pedidos.length,
    ventaPromedio: pedidos.length ? r2(ventasMonto / pedidos.length) : 0,
    aceptacion: publicadas ? porcentaje(aceptadas, publicadas) : null,
    margen: r2(cerrados.reduce((t, p) => t + margenDe(p), 0)),
    entregados: cerrados.length,
    materialUsado: r2(cerrados.reduce((t, p) => t + p.materiales, 0)),
    materialCotizado: r2(cerrados.reduce((t, p) => t + p.cotizadoMateriales, 0)),
  };
}

async function formasDePago(db: Db, r: Rango) {
  const pagos = await db.pago.findMany({ where: { estado: 'Confirmado', fecha: instantes(r) }, select: { monto: true, metodo: true, origen: true } });
  const total = pagos.reduce((t, p) => t + num(p.monto), 0);
  const porForma = new Map<string, number>();
  for (const p of pagos) { const k = formaDePago(p.metodo, p.origen); porForma.set(k, (porForma.get(k) ?? 0) + num(p.monto)); }
  return { total: r2(total), porForma };
}

export async function estadisticas(ahora = new Date(), db: Db = prisma) {
  const hoy = hoyNegocio(ahora);
  const rangos = rangosDeComparacion(hoy);
  const meses = ultimos12Meses(hoy);

  // ¿Desde cuándo hay datos? Antes de eso, la comparación no existe (se indica en la pantalla).
  const [primerPedido, primerPago] = await Promise.all([
    db.pedido.findFirst({ orderBy: { fechaCreacion: 'asc' }, select: { fechaCreacion: true } }),
    db.pago.findFirst({ orderBy: { fecha: 'asc' }, select: { fecha: true } }),
  ]);
  const primeros = [primerPedido?.fechaCreacion, primerPago?.fecha].filter((d): d is Date => !!d).map((d) => enNY(d).fecha).sort();
  const hayDatos = (r: Rango) => primeros.length > 0 && primeros[0]! <= r.hasta;

  // Una sola lectura de los entregados: desde el año pasado (comparación) o hace 12 meses (gráfico), lo que sea antes.
  const inicioVentana = [rangos.anioPasado.desde, `${meses[0]}-01`].sort()[0]!;
  const entregados = await pedidosEntregados(db, { desde: inicioVentana, hasta: rangos.actual.hasta });

  const [actual, mesAnterior, anioPasado, pagosActual, pagosAntes, sinRespuesta, muebles, telas] = await Promise.all([
    resumen(db, rangos.actual, entregados),
    hayDatos(rangos.mesAnterior) ? resumen(db, rangos.mesAnterior, entregados) : null,
    hayDatos(rangos.anioPasado) ? resumen(db, rangos.anioPasado, entregados) : null,
    formasDePago(db, rangos.actual),
    formasDePago(db, rangos.mesAnterior),
    db.cotizacion.findMany({
      where: { estado: 'Pendiente de respuesta', OR: [{ vigenciaHasta: null }, { vigenciaHasta: { gte: leerFecha(hoy)! } }] },
      select: { total: true, vigenciaHasta: true },
    }),
    db.solicitudMueble.findMany({
      where: { solicitud: { pedidos: { some: { fechaCreacion: instantes(rangos.actual), estado: { not: 'Cancelado' } } } } },
      select: { servicio: true, tipoMueble: { select: { nombre: true } } },
    }),
    db.movimientoInventario.findMany({
      where: { pedidoId: { not: null }, fecha: instantes(rangos.actual), material: { categoria: 'tela' } },
      select: { cantidad: true, material: { select: { nombre: true } } },
    }),
  ]);

  const contar = (claves: string[]) => {
    const m = new Map<string, number>();
    for (const k of claves) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m].map(([nombre, n]) => ({ nombre, n })).sort((a, b) => b.n - a.n);
  };
  const yardas = new Map<string, number>();
  for (const t of telas) yardas.set(t.material.nombre, (yardas.get(t.material.nombre) ?? 0) - num(t.cantidad));
  const vence = sinRespuesta.map((c) => c.vigenciaHasta).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0];

  const formas = [...pagosActual.porForma].map(([clave, monto]) => ({
    clave, nombre: FORMAS_PAGO[clave] ?? clave, monto: r2(monto),
    pct: porcentaje(monto, pagosActual.total),
    pctAntes: pagosAntes.total ? porcentaje(pagosAntes.porForma.get(clave) ?? 0, pagosAntes.total) : null,
  })).sort((a, b) => b.monto - a.monto);

  const porDia = (fecha: string) => entregados.filter((p) => p.fecha === fecha);
  const porMes = (mes: string) => entregados.filter((p) => p.fecha.startsWith(mes));

  return {
    hoy,
    periodos: { actual: rangos.actual, mesAnterior: rangos.mesAnterior, anioPasado: rangos.anioPasado },
    resumen: { actual, mesAnterior, anioPasado },
    sinRespuesta: {
      cantidad: sinRespuesta.length,
      monto: r2(sinRespuesta.reduce((t, c) => t + num(c.total), 0)),
      venceEnDias: vence ? Math.round((vence.getTime() - leerFecha(hoy)!.getTime()) / DIA_MS) : null,
    },
    formasPago: { total: pagosActual.total, formas },
    porMueble: contar(muebles.map((m) => m.tipoMueble.nombre)),
    porServicio: contar(muebles.map((m) => nombreServicio(m.servicio))),
    telas: [...yardas].map(([nombre, yd]) => ({ nombre, yardas: r2(yd) })).filter((t) => t.yardas > 0).sort((a, b) => b.yardas - a.yardas).slice(0, 5),
    serieDia: diasDelRango(rangos.actual).map((fecha) => ({ fecha, margen: r2(porDia(fecha).reduce((t, p) => t + margenDe(p), 0)), entregados: porDia(fecha).length })),
    serieMeses: meses.map((mes) => ({ mes, margen: r2(porMes(mes).reduce((t, p) => t + margenDe(p), 0)), entregados: porMes(mes).length })),
  };
}
export type Estadisticas = Awaited<ReturnType<typeof estadisticas>>;
