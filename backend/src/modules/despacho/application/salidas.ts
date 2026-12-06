// A13 Salidas (CU-D01 y D02 · decisiones AC): el Administrador junta pedidos terminados con delivery en un recorrido del
// camión de un solo día y lo programa; le aparece al repartidor ese día y a cada cliente le llega el aviso.
//  - «Por entregar»: pedidos «Terminado» con delivery que no están en una salida activa. Los que ya estuvieron en una y no
//    se entregaron vuelven con la marca de prioridad (no es un estado: el pedido sigue «Terminado»).
//  - Programar: día (desde mañana, nunca domingo), horario de referencia (mañana o tarde, del horario del taller) y
//    conductor. El rango no limita cuántos pedidos van: es solo una referencia para el cliente.
//  - Antes de salir se puede quitar un pedido o cancelar la salida (vuelven a «Por entregar» como prioridad y se avisa).
//    Desde que el repartidor inicia el recorrido («En ruta»), ya no.
// Toda escritura queda en la bitácora (RG-02); nada se borra (RG-03).
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { registrarBitacora } from '../../../shared/infrastructure/bitacora.js';
import { avisoAlCliente, avisosAlConductor, avisosAlTaller, enlaceDiaConductor, enviarCorreos, guardarAvisos, type Aviso } from '../../../shared/infrastructure/avisos.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { parametroNumero, parametroTexto } from '../../../shared/infrastructure/parametros.js';
import { firmaValida, formatoDe, LIMITE_BYTES, type AlmacenArchivos, type ArchivoSubido } from '../../../shared/infrastructure/archivos.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { hoyNegocio, leerFecha } from '../../comercial/domain/calendario.js';
import { tipoDePedido } from '../../comercial/domain/pedido.js';
import { instanteNY } from '../../comercial/domain/agenda.js';
import { cambiarEstadoPedido } from '../../comercial/application/estadoPedido.js';
import { cerrarSiPagado, cuenta } from '../../comercial/application/pagos.js';
import { limpiarPiezas, piezasRegistradas, totalPiezas, type Pieza } from '../../comercial/application/piezasMueble.js';

export interface Quien { usuarioId: number; ip?: string }
export const HORARIOS_SALIDA = ['manana', 'tarde'] as const;
export type HorarioSalida = (typeof HORARIOS_SALIDA)[number];
export const MOTIVOS_PRIORIDAD = ['Pidió otra fecha', 'No se pudo entregar', 'Salida cancelada', 'Quitado de una salida'] as const;
/** Salidas que todavía se ven: se pueden corregir mientras están «Programada»; «En ruta» solo se mira. */
export const SALIDA_ACTIVA = ['Programada', 'En ruta'];

const error = (m: string, status = 400, errores?: Record<string, string>) => new ReglaNegocioError(m, status, errores);
const nombreCliente = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();
const num = (v: unknown) => (v == null ? 0 : Number(v));
const DIA_MS = 86_400_000;
const comoTexto = (d: Date) => d.toISOString().slice(0, 10);
const esDomingo = (fecha: string) => leerFecha(fecha)!.getUTCDay() === 0;
const ES_ESTADO = /^(nueva jersey|new jersey|nj)\b/i;
/**
 * El pueblo para agrupar «Por entregar». Google a veces guarda en `ciudad` el estado y el código postal («Nueva Jersey
 * 07114»); en ese caso el pueblo es la parte de la dirección justo antes del estado («Newark, Nueva Jersey 07114»).
 */
export function puebloDe(direccion: string, ciudad: string | null) {
  if (ciudad && !ES_ESTADO.test(ciudad.trim())) return ciudad.trim();
  const partes = direccion.split(',').map((x) => x.trim()).filter(Boolean);
  const i = partes.findIndex((x) => ES_ESTADO.test(x));
  if (i > 0) return partes[i - 1]!;
  return partes.length > 1 ? partes[partes.length - 2]! : 'Sin ciudad';
}

/** «9:00–12:00» del parámetro del taller, para el aviso al cliente y la ruta del repartidor. */
export async function rangoDe(db: Db, horario: HorarioSalida) {
  return parametroTexto(db, horario === 'manana' ? 'taller.franja_manana' : 'taller.franja_tarde');
}
const fechaLarga = (f: string) => leerFecha(f)!.toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

const INCLUIR_PEDIDO = {
  cliente: { select: { tipoPersona: true, razonSocial: true, nombres: true, apellidos: true, telefono: true } },
  solicitud: { select: { traslado: true, muebles: { select: { servicio: true } }, direccion: true } },
  recojo: { select: { direccion: true } },
  cotizacion: { select: { total: true, adelanto: true } },
  pagos: { select: { monto: true, estado: true } },
  historial: { where: { estadoNuevo: 'Terminado' }, orderBy: { fecha: 'desc' as const }, take: 1, select: { fecha: true } },
} as const;
type PedidoConTodo = NonNullable<Awaited<ReturnType<typeof prisma.pedido.findFirst<{ include: typeof INCLUIR_PEDIDO }>>>>;

/** Un pedido como fila para planificar (o parada de la salida): dónde, qué lleva, cuánto cobrar y cuánto lleva esperando. */
async function filaDe(db: Db, p: PedidoConTodo, ahora: Date) {
  const dir = p.solicitud.direccion ?? p.recojo?.direccion ?? null;
  const recepcion = await piezasRegistradas(db, p.id, 'recepcion');
  const c = cuenta(num(p.cotizacion?.total), num(p.cotizacion?.adelanto), p.pagos);
  const terminado = p.historial[0]?.fecha ?? p.fechaCreacion;
  return {
    codigo: p.codigo,
    cliente: nombreCliente(p.cliente),
    telefono: p.cliente.telefono,
    mueble: p.descripcion,
    direccion: dir?.direccion ?? 'Dirección no registrada: llame al cliente',
    ciudad: dir ? puebloDe(dir.direccion, dir.ciudad) : 'Sin ciudad',
    ubicacion: dir?.latitud != null && dir.longitud != null ? { lat: Number(dir.latitud), lng: Number(dir.longitud) } : null,
    // Las que confirmó el taller al recibir (A18); si no hay lista, el número guardado.
    piezas: recepcion ? totalPiezas(recepcion) : p.piezas ?? null,
    lista: recepcion,
    saldo: c.saldo,
    dias: Math.max(0, Math.floor((leerFecha(hoyNegocio(ahora))!.getTime() - leerFecha(hoyNegocio(terminado))!.getTime()) / DIA_MS)),
    prioridad: p.prioridadEntrega,
  };
}

/** Pedidos terminados con delivery que no están en una salida activa. */
async function porEntregar(ahora: Date) {
  const pedidos = await prisma.pedido.findMany({
    where: {
      estado: 'Terminado',
      solicitud: { traslado: 'delivery' },
      salidas: { none: { estado: 'Asignado', salida: { estado: { in: SALIDA_ACTIVA } } } },
    },
    include: INCLUIR_PEDIDO,
    orderBy: { id: 'asc' },
  });
  return Promise.all(pedidos.map((p) => filaDe(prisma, p, ahora)));
}

/** A13: lo que se planifica (por entregar), las salidas que todavía se ven y los conductores activos. */
export async function vistaSalidas(ahora = new Date()) {
  const [lista, salidas, conductores, rangos] = await Promise.all([
    porEntregar(ahora),
    prisma.salida.findMany({
      where: { estado: { in: SALIDA_ACTIVA } },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
      include: {
        conductor: { select: { id: true, nombre: true, nombreUsuario: true } },
        pedidos: { where: { estado: 'Asignado' }, orderBy: { orden: 'asc' }, include: { pedido: { include: INCLUIR_PEDIDO } } },
      },
    }),
    prisma.usuario.findMany({ where: { activo: true, rol: { nombre: 'Conductor' } }, select: { id: true, nombre: true, nombreUsuario: true }, orderBy: { id: 'asc' } }),
    Promise.all(HORARIOS_SALIDA.map((h) => rangoDe(prisma, h))),
  ]);
  return {
    hoy: hoyNegocio(ahora),
    horarios: HORARIOS_SALIDA.map((h, i) => ({ id: h, rango: rangos[i]! })),
    porEntregar: lista,
    programadas: await Promise.all(salidas.map(async (s) => ({
      codigo: s.codigo, fecha: comoTexto(s.fecha), horario: s.horario as HorarioSalida, estado: s.estado,
      conductor: s.conductor.nombre ?? s.conductor.nombreUsuario,
      pedidos: await Promise.all(s.pedidos.map((x) => filaDe(prisma, x.pedido, ahora))),
    }))),
    conductores: conductores.map((u) => ({ id: u.id, nombre: u.nombre ?? u.nombreUsuario })),
  };
}

export interface DatosSalida { fecha: string; horario: HorarioSalida; conductorId: number; pedidos: string[] }

/** Bloquea los pedidos hasta el final de la transacción: dos salidas a la vez no pueden llevar el mismo pedido. */
const bloquear = (tx: Db, ids: number[]) => tx.$queryRawUnsafe(`SELECT id FROM pedido WHERE id IN (${ids.map(Number).join(',')}) FOR UPDATE`);

/** D02: programar la salida y avisar a cada cliente (correo + plataforma, con el día y el rango de referencia). */
export async function programarSalida(d: DatosSalida, q: Quien, correo: Correo, ahora = new Date()) {
  const fecha = leerFecha(d.fecha);
  if (!fecha) throw error('Elija un día válido.', 400, { fecha: 'Elija un día válido.' });
  if (d.fecha <= hoyNegocio(ahora)) throw error('La salida se programa desde mañana.', 400, { fecha: 'Elija un día desde mañana.' });
  if (esDomingo(d.fecha)) throw error('Los domingos no hay salidas: elija otro día.', 400, { fecha: 'Los domingos no hay salidas.' });
  const codigos = [...new Set(d.pedidos)];
  if (!codigos.length) throw error('Marque al menos un pedido.', 400, { pedidos: 'Marque al menos un pedido.' });
  const conductor = await prisma.usuario.findFirst({ where: { id: d.conductorId, activo: true, rol: { nombre: 'Conductor' } } });
  if (!conductor) throw error('Elija un conductor activo.', 400, { conductorId: 'Elija un conductor.' });
  const rango = await rangoDe(prisma, d.horario);

  const { salida, avisos } = await prisma.$transaction(async (tx) => {
    const pedidos = await tx.pedido.findMany({ where: { codigo: { in: codigos } }, include: { solicitud: { select: { traslado: true, muebles: { select: { servicio: true } } } } } });
    if (pedidos.length !== codigos.length) throw error('Algún pedido no existe.', 404);
    await bloquear(tx, pedidos.map((p) => p.id));
    for (const p of pedidos) {
      const tipo = tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado);
      if (p.estado !== 'Terminado') throw error(`${p.codigo} no está terminado: solo los pedidos terminados salen a reparto.`, 409);
      if (!tipo.delivery) throw error(`${p.codigo} se retira en el taller: no va en una salida.`, 409);
    }
    const ocupado = await tx.salidaPedido.findFirst({ where: { pedidoId: { in: pedidos.map((p) => p.id) }, estado: 'Asignado', salida: { estado: { in: SALIDA_ACTIVA } } }, include: { pedido: true, salida: true } });
    if (ocupado) throw error(`${ocupado.pedido.codigo} ya está en la salida del ${fechaLarga(comoTexto(ocupado.salida.fecha))}.`, 409);

    const ultimo = await tx.salida.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
    const s = await tx.salida.create({
      data: {
        codigo: `SAL-${String((ultimo?.id ?? 0) + 1).padStart(4, '0')}`, fecha, horario: d.horario, conductorId: conductor.id, creadoPor: q.usuarioId,
        pedidos: { create: codigos.map((c, i) => ({ pedidoId: pedidos.find((p) => p.codigo === c)!.id, orden: i + 1 })) },
      },
    });
    // Entra en una salida: deja de ser prioridad.
    await tx.pedido.updateMany({ where: { id: { in: pedidos.map((p) => p.id) } }, data: { prioridadEntrega: null } });
    await registrarBitacora(tx, {
      usuarioId: q.usuarioId, modulo: 'despacho', accion: 'salida_programada', entidad: 'salida', entidadId: s.id, ip: q.ip,
      valorNuevo: { salida: s.codigo, fecha: d.fecha, horario: d.horario, conductor: conductor.nombre ?? conductor.nombreUsuario, pedidos: codigos },
    });
    const momento = `${fechaLarga(d.fecha)}, en la ${d.horario === 'manana' ? 'mañana' : 'tarde'} (${rango.replace('–', ' a ')})`;
    const lista: Aviso[] = [];
    for (const p of pedidos) {
      const texto = `Su pedido ${p.codigo} está listo. Lo entregamos el ${momento}. El horario es de referencia; si no estará, avísenos.`;
      lista.push(...await avisoAlCliente(tx, p.clienteId, { tipo: 'entrega_programada', titulo: `Entrega programada · pedido ${p.codigo}`, mensaje: texto, enlace: `/cliente/pedidos?pedido=${p.codigo}` }, `Entrega programada · pedido ${p.codigo}`, texto));
    }
    // Al repartidor (decisiones AM): se entera de su salida sin revisar la semana.
    lista.push(...await avisosAlConductor(tx, conductor.id, {
      tipo: 'conductor_salida_nueva', titulo: `Nueva salida · ${fechaLarga(d.fecha)}`,
      mensaje: `Le asignaron ${codigos.length} ${codigos.length === 1 ? 'entrega' : 'entregas'} el ${momento}.`, enlace: enlaceDiaConductor(d.fecha),
    }));
    await guardarAvisos(tx, lista);
    return { salida: s, avisos: lista };
  });
  await enviarCorreos(correo, avisos);
  return { codigo: salida.codigo };
}

/** Una salida que todavía se puede corregir (antes de que el repartidor salga). */
async function salidaProgramada(tx: Db, codigo: string) {
  const s = await tx.salida.findUnique({ where: { codigo }, include: { pedidos: { where: { estado: 'Asignado' }, include: { pedido: true } } } });
  if (!s) throw error('No encontramos esa salida.', 404);
  if (s.estado === 'En ruta') throw error('El repartidor ya salió con estos pedidos: no se pueden quitar ni cancelar.', 409);
  if (s.estado !== 'Programada') throw error(`Esta salida ya está ${s.estado.toLowerCase()}.`, 409);
  return s;
}

/** Saca pedidos de la salida: vuelven a «Por entregar» como prioridad y se avisa a cada cliente. */
async function sacar(tx: Db, s: { id: number; codigo: string; fecha: Date }, filas: { id: number; pedido: { id: number; codigo: string; clienteId: number } }[], motivo: (typeof MOTIVOS_PRIORIDAD)[number]) {
  await tx.salidaPedido.updateMany({ where: { id: { in: filas.map((f) => f.id) } }, data: { estado: 'Quitado', motivo } });
  await tx.pedido.updateMany({ where: { id: { in: filas.map((f) => f.pedido.id) } }, data: { prioridadEntrega: motivo } });
  const lista: Aviso[] = [];
  for (const f of filas) {
    const texto = `La entrega de su pedido ${f.pedido.codigo} del ${fechaLarga(comoTexto(s.fecha))} se reprograma. Le avisaremos la nueva fecha.`;
    lista.push(...await avisoAlCliente(tx, f.pedido.clienteId, { tipo: 'entrega_reprogramada', titulo: `Entrega reprogramada · pedido ${f.pedido.codigo}`, mensaje: texto, enlace: `/cliente/pedidos?pedido=${f.pedido.codigo}` }, `Entrega reprogramada · pedido ${f.pedido.codigo}`, texto));
  }
  return lista;
}

/** Quitar un pedido de una salida programada (p. ej., el cliente llamó). Si era el último, la salida se cancela. */
export async function quitarDeSalida(codigo: string, pedido: string, q: Quien, correo: Correo) {
  const avisos = await prisma.$transaction(async (tx) => {
    const s = await salidaProgramada(tx, codigo);
    const fila = s.pedidos.find((x) => x.pedido.codigo === pedido);
    if (!fila) throw error(`${pedido} no está en esta salida.`, 404);
    const lista = await sacar(tx, s, [fila], 'Quitado de una salida');
    const quedan = s.pedidos.length - 1;
    if (!quedan) await tx.salida.update({ where: { id: s.id }, data: { estado: 'Cancelada' } });
    const dia = comoTexto(s.fecha);
    lista.push(...await avisosAlConductor(tx, s.conductorId, {
      tipo: 'conductor_salida_cambio', titulo: quedan ? `Cambió su salida · ${fechaLarga(dia)}` : `Se canceló su salida · ${fechaLarga(dia)}`,
      mensaje: quedan ? `Se quitó ${pedido} de su salida: le quedan ${quedan} ${quedan === 1 ? 'entrega' : 'entregas'}.` : `Se quitó ${pedido}, la única entrega: ya no tiene esa salida.`,
      enlace: enlaceDiaConductor(dia),
    }));
    await registrarBitacora(tx, {
      usuarioId: q.usuarioId, modulo: 'despacho', accion: 'salida_pedido_quitado', entidad: 'salida', entidadId: s.id, ip: q.ip,
      valorAnterior: { salida: s.codigo, pedidos: s.pedidos.length }, valorNuevo: { pedido, quedan, estado: quedan ? 'Programada' : 'Cancelada' },
    });
    await guardarAvisos(tx, lista);
    return lista;
  });
  await enviarCorreos(correo, avisos);
}

/** Cancelar una salida programada: todos sus pedidos vuelven a «Por entregar» como prioridad y se avisa. */
export async function cancelarSalida(codigo: string, q: Quien, correo: Correo) {
  const avisos = await prisma.$transaction(async (tx) => {
    const s = await salidaProgramada(tx, codigo);
    const lista = await sacar(tx, s, s.pedidos, 'Salida cancelada');
    await tx.salida.update({ where: { id: s.id }, data: { estado: 'Cancelada' } });
    const dia = comoTexto(s.fecha);
    lista.push(...await avisosAlConductor(tx, s.conductorId, {
      tipo: 'conductor_salida_cambio', titulo: `Se canceló su salida · ${fechaLarga(dia)}`,
      mensaje: `Ya no tiene ${s.pedidos.length === 1 ? 'la entrega' : `las ${s.pedidos.length} entregas`} de ese día.`, enlace: enlaceDiaConductor(dia),
    }));
    await registrarBitacora(tx, {
      usuarioId: q.usuarioId, modulo: 'despacho', accion: 'salida_cancelada', entidad: 'salida', entidadId: s.id, ip: q.ip,
      valorAnterior: { estado: 'Programada' }, valorNuevo: { salida: s.codigo, estado: 'Cancelada', pedidos: s.pedidos.map((x) => x.pedido.codigo) },
    });
    await guardarAvisos(tx, lista);
    return lista;
  });
  await enviarCorreos(correo, avisos);
}

// ---------------------------------------------------------------- lo que ve el repartidor (D1)

/** Las fotos que tomó el repartidor en una parada (recojo o entrega), con enlace temporal: para verlas en el detalle. */
export async function fotosDeParada(pedidoId: number, tipo: 'recojo' | 'entrega', almacen: AlmacenArchivos | null) {
  if (!almacen) return [];
  const fotos = await prisma.fotoPedido.findMany({ where: { pedidoId, tipo }, orderBy: { id: 'asc' }, select: { ruta: true } });
  return (await Promise.all(fotos.map((f) => almacen.urlTemporal(f.ruta, 15 * 60).catch(() => null)))).filter((x): x is string => Boolean(x));
}

/** Salidas que el repartidor ve al consultar otros días (decisiones AJ): las que vienen, la de hoy y las ya cerradas. */
export const SALIDA_VISIBLE = [...SALIDA_ACTIVA, 'Cerrada'];

/** Las entregas de las salidas del conductor entre dos fechas (por fecha, horario y el orden planificado). */
export async function entregasEntre(conductorId: number | null, desde: Date, hasta: Date, estados: string[], ahora = new Date(), almacen: AlmacenArchivos | null = null) {
  const salidas = await prisma.salida.findMany({
    where: { fecha: { gte: desde, lte: hasta }, estado: { in: estados }, ...(conductorId ? { conductorId } : {}) },
    orderBy: [{ fecha: 'asc' }, { horario: 'asc' }, { id: 'asc' }],
    include: {
      pedidos: {
        where: { estado: { in: ['Asignado', 'Entregado', 'No entregado'] } }, orderBy: { orden: 'asc' },
        include: { pedido: { include: { ...INCLUIR_PEDIDO, _count: { select: { fotos: { where: { tipo: 'entrega' } } } } } } },
      },
    },
  });
  const ids = [...new Set(salidas.flatMap((s) => s.pedidos.map((x) => x.registradoPor)).filter((x): x is number => x != null))];
  const quienes = new Map((await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, nombreUsuario: true } })).map((u) => [u.id, u.nombre ?? u.nombreUsuario]));
  const salida = [];
  for (const s of salidas) {
    const rango = await rangoDe(prisma, s.horario as HorarioSalida);
    for (const x of s.pedidos) {
      // Ya registrada (D4): con su resultado, para que la hoja de ruta la muestre hecha.
      const entregadas = x.estado === 'Asignado' ? null : await piezasRegistradas(prisma, x.pedido.id, 'entrega');
      // Lo que cobró al entregar (queda «Por confirmar» hasta que el Administrador lo confirma en A5).
      const cobro = x.estado === 'Entregado' && x.registradoPor
        ? await prisma.pago.findFirst({ where: { pedidoId: x.pedido.id, origen: 'conductor', registradoPor: x.registradoPor }, orderBy: { id: 'desc' }, select: { metodo: true, monto: true, estado: true } })
        : null;
      const resultado = x.estado === 'Asignado' ? null : {
        hora: x.registradoEn ? x.registradoEn.toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York' }) : '',
        piezas: totalPiezas(entregadas ?? []),
        fotos: x.pedido._count.fotos, incidencia: x.incidencia, detalle: x.detalle ?? '',
        quien: x.registradoPor ? quienes.get(x.registradoPor) ?? null : null,
        lista: entregadas,
        fotosUrls: await fotosDeParada(x.pedido.id, 'entrega', almacen),
        cobro: cobro ? { metodo: cobro.metodo, monto: num(cobro.monto), estado: cobro.estado } : null,
      };
      salida.push({ fecha: comoTexto(s.fecha), salida: s.codigo, estadoSalida: s.estado, rango, paradaId: x.id, estadoParada: x.estado, resultado, ...(await filaDe(prisma, x.pedido, ahora)) });
    }
  }
  return salida;
}

/**
 * Una salida pasa a «En ruta»: ya no se corrige en A13 y sus pedidos pasan a «En reparto» (máquina de estados del pedido:
 * Terminado → En reparto → Entregado; si no se entrega, vuelve a Terminado).
 */
/** Lo que el repartidor marcó al validar la carga (decisiones AT): piezas subidas por pedido. */
export interface Carga { codigo: string; piezas: number }

async function ponerEnRuta(tx: Db, s: { id: number; codigo: string }, q: Quien, ahora: Date, cargas: Carga[] = []) {
  const { count } = await tx.salida.updateMany({ where: { id: s.id, estado: 'Programada' }, data: { estado: 'En ruta', iniciadaEn: ahora } });
  if (!count) return;
  const filas = await tx.salidaPedido.findMany({ where: { salidaId: s.id, estado: 'Asignado' }, include: { pedido: { include: { solicitud: { select: { traslado: true, muebles: { select: { servicio: true } } } } } } } });
  for (const f of filas) {
    if (f.pedido.estado !== 'Terminado') continue;
    await cambiarEstadoPedido(tx, { id: f.pedido.id, codigo: f.pedido.codigo, estado: f.pedido.estado, tipo: tipoDePedido(f.pedido.solicitud.muebles.map((m) => m.servicio), f.pedido.solicitud.traslado) }, 'En reparto', `Salió en la salida ${s.codigo}`, q);
  }
  await registrarBitacora(tx, { usuarioId: q.usuarioId, modulo: 'despacho', accion: 'salida_iniciada', entidad: 'salida', entidadId: s.id, ip: q.ip, valorAnterior: { estado: 'Programada' }, valorNuevo: { salida: s.codigo, estado: 'En ruta', pedidos: filas.length, carga: filas.map((f) => ({ pedido: f.pedido.codigo, piezas: cargas.find((c) => c.codigo === f.pedido.codigo)?.piezas ?? null })) } });
}

/** D2 «Iniciar el recorrido»: las salidas de hoy del conductor pasan a «En ruta» (ya no se corrigen en A13). */
export async function iniciarRecorrido(q: Quien, ahora = new Date(), cargas: Carga[] = []) {
  const salidas = await prisma.salida.findMany({ where: { fecha: leerFecha(hoyNegocio(ahora))!, estado: 'Programada', conductorId: q.usuarioId } });
  if (!salidas.length) return { salidas: [] as string[] };
  await prisma.$transaction(async (tx) => { for (const x of salidas) await ponerEnRuta(tx, x, q, ahora, cargas); });
  return { salidas: salidas.map((s) => s.codigo) };
}

// ---------------------------------------------------------------- el cliente: «No estaré» (W7 · decisiones AD)

/** Hasta cuándo el cliente puede decir «No estaré»: N horas antes del inicio del horario (parámetro `entrega.horas_confirmar`). */
async function limiteAviso(db: Db, fecha: string, horario: HorarioSalida) {
  const [rango, horas] = await Promise.all([rangoDe(db, horario), parametroNumero(db, 'entrega.horas_confirmar')]);
  const inicio = rango.split('–')[0]!.trim().padStart(5, '0');
  return { rango, limite: new Date(instanteNY(fecha, inicio).getTime() - horas * 3_600_000) };
}

/** Para «Mis pedidos»: la entrega programada del pedido (si tiene) y si todavía puede avisar que no estará. */
export async function entregaDelPedido(pedidoId: number, ahora = new Date()) {
  const f = await prisma.salidaPedido.findFirst({ where: { pedidoId, estado: 'Asignado', salida: { estado: { in: SALIDA_ACTIVA } } }, include: { salida: true } });
  if (!f) return null;
  const fecha = comoTexto(f.salida.fecha);
  const horario = f.salida.horario as HorarioSalida;
  const { rango, limite } = await limiteAviso(prisma, fecha, horario);
  return { fecha, horario, rango, enRuta: f.salida.estado === 'En ruta', puedeAvisar: f.salida.estado === 'Programada' && ahora < limite, limite: limite.toISOString() };
}

/**
 * W7 «No estaré»: el cliente avisa que no estará. El pedido sale de la salida y vuelve a «Por entregar» como prioridad
 * («Pidió otra fecha»); el Administrador recibe un aviso. Solo antes del límite y si el repartidor no salió.
 */
export async function clienteNoEstara(usuarioId: number, codigo: string, motivo: string | undefined, correo: Correo, ahora = new Date()) {
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId } });
  const pedido = u?.clienteId ? await prisma.pedido.findFirst({ where: { codigo, clienteId: u.clienteId }, include: { cliente: true } }) : null;
  if (!pedido) throw error('No encontramos ese pedido.', 404);
  const avisos = await prisma.$transaction(async (tx) => {
    const f = await tx.salidaPedido.findFirst({ where: { pedidoId: pedido.id, estado: 'Asignado', salida: { estado: { in: SALIDA_ACTIVA } } }, include: { salida: true } });
    if (!f) throw error('Su pedido no tiene una entrega programada.', 409);
    if (f.salida.estado === 'En ruta') throw error('El camión ya salió con su pedido: ya no se puede cambiar.', 409);
    const { limite } = await limiteAviso(tx, comoTexto(f.salida.fecha), f.salida.horario as HorarioSalida);
    if (ahora >= limite) throw error('Ya pasó el plazo para cambiar la entrega.', 409);
    const detalle = motivo?.trim() || null;
    await tx.salidaPedido.update({ where: { id: f.id }, data: { estado: 'Quitado', motivo: 'Pidió otra fecha', detalle } });
    await tx.pedido.update({ where: { id: pedido.id }, data: { prioridadEntrega: 'Pidió otra fecha' } });
    const quedan = await tx.salidaPedido.count({ where: { salidaId: f.salidaId, estado: 'Asignado' } });
    if (!quedan) await tx.salida.update({ where: { id: f.salidaId }, data: { estado: 'Cancelada' } });
    await registrarBitacora(tx, {
      usuarioId, modulo: 'despacho', accion: 'entrega_no_estara', entidad: 'salida', entidadId: f.salidaId,
      valorAnterior: { salida: f.salida.codigo, pedido: codigo }, valorNuevo: { estado: 'Quitado', motivo: 'Pidió otra fecha', detalle, salidaCancelada: !quedan },
    });
    const lista = await avisosAlTaller(tx, {
      tipo: 'despacho_no_estara', titulo: `No estará · ${codigo}`,
      mensaje: `${nombreCliente(pedido.cliente)} no estará el ${fechaLarga(comoTexto(f.salida.fecha))}${detalle ? ` («${detalle}»)` : ''}. El pedido volvió a «Por entregar» como prioridad.`,
      enlace: '/admin/salidas',
    });
    const dia = comoTexto(f.salida.fecha);
    lista.push(...await avisosAlConductor(tx, f.salida.conductorId, {
      tipo: 'conductor_salida_cambio', titulo: `No estará · ${codigo}`,
      mensaje: `${nombreCliente(pedido.cliente)} no estará el ${fechaLarga(dia)}: ${codigo} sale de su ruta.${quedan ? '' : ' Era la única entrega: ya no tiene esa salida.'}`,
      enlace: enlaceDiaConductor(dia),
    }));
    await guardarAvisos(tx, lista);
    return lista;
  });
  await enviarCorreos(correo, avisos);
}

// ---------------------------------------------------------------- el repartidor: registrar la entrega (D4 · decisiones AD)

export const INCIDENCIAS_ENTREGA = ['Cliente ausente', 'Dirección incorrecta'] as const;
export const MEDIOS_COBRO = ['efectivo', 'cheque', 'zelle'] as const;
export type ResultadoEntrega =
  | { resultado: 'entregada'; piezas: Pieza[]; cobro?: { metodo: (typeof MEDIOS_COBRO)[number]; monto: number; detalle?: string }; observacion?: string }
  | { resultado: 'fallida'; incidencia: (typeof INCIDENCIAS_ENTREGA)[number]; detalle?: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const dinero = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });

async function fotosValidas(fotos: ArchivoSubido[]) {
  for (const f of fotos) {
    if (formatoDe(f.mimetype)?.tipo !== 'foto' || f.size > LIMITE_BYTES.foto || !(await firmaValida(f))) throw error(`«${f.originalname}» no es una foto válida (JPG, PNG, WEBP o HEIC).`, 400, { fotos: 'Suba fotos válidas.' });
  }
}

/**
 * D4: el repartidor registra la entrega en la casa del cliente. **Sin firma** (decisiones AD): la foto del mueble entregado
 * es la prueba. Entregada: piezas que recibió el cliente, al menos 1 foto y, si cobra, el pago (queda «Por confirmar»
 * hasta que el Administrador lo confirme en A5). Sin foto del pago (decisiones AL): el efectivo y el cheque se entregan
 * en mano y el Zelle se confirma contra el banco. El pedido pasa a «Entregado».
 * No se pudo (cliente ausente, dirección incorrecta): vuelve a «Terminado» y a «Por entregar» como prioridad.
 */
export async function registrarEntrega(paradaId: number, r: ResultadoEntrega, fotos: ArchivoSubido[], q: Quien, deps: { almacen: AlmacenArchivos; correo: Correo }, ahora = new Date()) {
  const f = await prisma.salidaPedido.findUnique({ where: { id: paradaId }, include: { salida: true, pedido: { include: { cliente: true, solicitud: { select: { traslado: true, muebles: { select: { servicio: true } } } } } } } });
  if (!f) throw error('No encontramos esa entrega.', 404);
  if (f.salida.conductorId !== q.usuarioId) throw error('Esta entrega es de otro conductor.', 403);
  if (comoTexto(f.salida.fecha) !== hoyNegocio(ahora)) throw error('Solo se registran las entregas de hoy.', 409);
  if (f.estado !== 'Asignado') throw error('Esta entrega ya se registró.', 409);
  if (!SALIDA_ACTIVA.includes(f.salida.estado)) throw error(`Esta salida está ${f.salida.estado.toLowerCase()}.`, 409);
  await fotosValidas(fotos);
  const p = f.pedido;
  const piezas = r.resultado === 'entregada' ? limpiarPiezas(r.piezas) : [];
  if (r.resultado === 'entregada') {
    if (!fotos.length) throw error('Tome al menos una foto del mueble entregado: es la prueba de la entrega.', 400, { fotos: 'Tome al menos una foto.' });
    if (!piezas.length) throw error('Marque las piezas que entregó.', 400, { piezas: 'Marque las piezas.' });
  }
  const rutas = await Promise.all(fotos.map((x) => deps.almacen.guardar(x, `pedidos/${p.codigo}/entrega`)));
  try {
    const avisos = await prisma.$transaction(async (tx) => {
      // Si el repartidor no tocó «Iniciar el recorrido», la salida sale ahora.
      if (f.salida.estado === 'Programada') await ponerEnRuta(tx, f.salida, q, ahora);
      const { count } = await tx.salidaPedido.updateMany({
        where: { id: f.id, estado: 'Asignado' },
        data: r.resultado === 'entregada'
          ? { estado: 'Entregado', registradoEn: ahora, registradoPor: q.usuarioId, detalle: r.observacion?.trim() || null }
          : { estado: 'No entregado', registradoEn: ahora, registradoPor: q.usuarioId, incidencia: r.incidencia, detalle: r.detalle?.trim() || null },
      });
      if (!count) throw error('Esta entrega ya se registró.', 409);
      const actual = await tx.pedido.findUniqueOrThrow({ where: { id: p.id } });
      const tipo = tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado);
      if (rutas.length) await tx.fotoPedido.createMany({ data: rutas.map((ruta, i) => ({ pedidoId: p.id, tipo: 'entrega', ruta, mime: fotos[i]!.mimetype, usuarioId: q.usuarioId })) });
      const lista: Aviso[] = [];
      let cobro: { monto: number; metodo: string } | null = null;
      if (r.resultado === 'entregada') {
        await tx.pedidoPieza.createMany({ data: piezas.map((x) => ({ pedidoId: p.id, momento: 'entrega', nombre: x.nombre, cantidad: x.cantidad, agregada: Boolean(x.agregada), registradoPor: q.usuarioId })) });
        if (r.cobro) {
          await tx.$queryRaw`SELECT id FROM pedido WHERE id = ${p.id} FOR UPDATE`;
          const conPagos = await tx.pedido.findUniqueOrThrow({ where: { id: p.id }, include: { pagos: true, cotizacion: true } });
          if (!conPagos.cotizacionId) throw error('Este pedido no tiene cotización: no se puede registrar el cobro.', 409);
          const c = cuenta(num(conPagos.cotizacion?.total), num(conPagos.cotizacion?.adelanto), conPagos.pagos);
          const monto = r2(r.cobro.monto);
          if (monto <= 0) throw error('Indique cuánto cobró.', 400, { monto: 'Indique el monto.' });
          if (monto > c.disponible + 0.005) throw error(`No puede ser mayor que lo que debe (${dinero(c.disponible)}).`, 400, { monto: `Máximo ${dinero(c.disponible)}.` });
          const pago = await tx.pago.create({
            data: {
              cotizacionId: conPagos.cotizacionId, pedidoId: p.id, concepto: c.faltaAdelanto ? 'adelanto' : 'saldo', monto, metodo: r.cobro.metodo, origen: 'conductor', estado: 'Por confirmar',
              detalle: r.cobro.detalle?.trim() || null, registradoPor: q.usuarioId,
            },
          });
          cobro = { monto, metodo: r.cobro.metodo };
          await registrarBitacora(tx, { usuarioId: q.usuarioId, modulo: 'comercial', accion: 'pago_informado', entidad: 'pago', entidadId: pago.id, ip: q.ip, valorNuevo: { pedido: p.codigo, monto, metodo: r.cobro.metodo, origen: 'conductor', estado: 'Por confirmar' } });
          lista.push(...await avisosAlTaller(tx, { tipo: 'pago_por_confirmar', titulo: `Pago por confirmar · ${p.codigo}`, mensaje: `El repartidor cobró ${dinero(monto)} (${r.cobro.metodo}) al entregar. Revíselo en Pagos › Por confirmar.`, enlace: '/admin/pagos' }));
        }
        await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: actual.estado, tipo }, 'Entregado', `Entregado en la salida ${f.salida.codigo}`, q);
        const texto = `Entregamos su ${p.descripcion.toLowerCase()} (pedido ${p.codigo}). ¡Gracias por confiar en Garwood!`;
        lista.push(...await avisoAlCliente(tx, p.clienteId, { tipo: 'pedido_avance', titulo: `Pedido entregado · ${p.codigo}`, mensaje: texto, enlace: `/cliente/pedidos/anteriores` }, `Pedido entregado · ${p.codigo}`, texto));
        // Ya estaba pagado (sin cobro al entregar): se cierra en el acto (decisiones AO).
        lista.push(...await cerrarSiPagado(tx, p.id, q));
      } else {
        await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: actual.estado, tipo }, 'Terminado', `No se pudo entregar: ${r.incidencia}`, q);
        await tx.pedido.update({ where: { id: p.id }, data: { prioridadEntrega: 'No se pudo entregar' } });
        const texto = `No pudimos entregar su pedido ${p.codigo} (${r.incidencia.toLowerCase()}). Le avisaremos la nueva fecha.`;
        lista.push(...await avisoAlCliente(tx, p.clienteId, { tipo: 'entrega_reprogramada', titulo: `Entrega no realizada · ${p.codigo}`, mensaje: texto, enlace: `/cliente/pedidos?pedido=${p.codigo}` }, `Entrega no realizada · ${p.codigo}`, texto));
        lista.push(...await avisosAlTaller(tx, { tipo: 'despacho_entrega_fallida', titulo: `Entrega no realizada · ${p.codigo}`, mensaje: `${r.incidencia}${r.detalle?.trim() ? `: ${r.detalle.trim()}` : ''}. Volvió a «Por entregar» como prioridad.`, enlace: '/admin/salidas' }));
      }
      await registrarBitacora(tx, {
        usuarioId: q.usuarioId, modulo: 'despacho', accion: r.resultado === 'entregada' ? 'entrega_realizada' : 'entrega_fallida', entidad: 'pedido', entidadId: p.id, ip: q.ip,
        valorNuevo: { pedido: p.codigo, salida: f.salida.codigo, ...(r.resultado === 'entregada' ? { piezas: totalPiezas(piezas), cobro, observacion: r.observacion ?? null } : { incidencia: r.incidencia, detalle: r.detalle ?? null }), fotos: rutas.length },
      });
      await guardarAvisos(tx, lista);
      return lista;
    });
    await enviarCorreos(deps.correo, avisos);
  } catch (e) {
    await Promise.all(rutas.map((x) => deps.almacen.eliminar(x).catch(() => undefined)));
    throw e;
  }
}

// ---------------------------------------------------------------- D2b sacar de la ruta y D5 cerrar el día (decisiones AE)

/** Una parada de entrega de hoy del conductor, todavía sin registrar. */
async function paradaDeHoy(tx: Db, paradaId: number, q: Quien, ahora: Date) {
  const f = await tx.salidaPedido.findUnique({ where: { id: paradaId }, include: { salida: true, pedido: { include: { cliente: true, solicitud: { select: { traslado: true, muebles: { select: { servicio: true } } } } } } } });
  if (!f) throw error('No encontramos esa entrega.', 404);
  if (f.salida.conductorId !== q.usuarioId) throw error('Esta entrega es de otro conductor.', 403);
  if (comoTexto(f.salida.fecha) !== hoyNegocio(ahora)) throw error('Solo se cambian las entregas de hoy.', 409);
  if (f.estado !== 'Asignado') throw error('Esta entrega ya se registró.', 409);
  if (!SALIDA_ACTIVA.includes(f.salida.estado)) throw error(`Esta salida está ${f.salida.estado.toLowerCase()}.`, 409);
  return f;
}

/** El pedido vuelve a «Por entregar» como prioridad: si ya iba «En reparto», regresa a «Terminado» (máquina de estados). */
async function devolverAPorEntregar(tx: Db, p: { id: number; codigo: string; estado: string; solicitud: { traslado: string | null; muebles: { servicio: string }[] } }, motivo: string, q: Quien) {
  if (p.estado === 'En reparto') {
    await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo: tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado) }, 'Terminado', motivo, q);
  }
  await tx.pedido.update({ where: { id: p.id }, data: { prioridadEntrega: 'No se pudo entregar' } });
}

/**
 * D2b «Sacar de la ruta»: al cargar falta una pieza y no hay entregas parciales. El pedido sale de la salida, vuelve a
 * «Por entregar» como prioridad y se avisa al Administrador y al cliente. Las demás paradas salen igual.
 */
export async function sacarDeLaRuta(paradaId: number, motivo: string | undefined, q: Quien, correo: Correo, ahora = new Date()) {
  const avisos = await prisma.$transaction(async (tx) => {
    const f = await paradaDeHoy(tx, paradaId, q, ahora);
    const detalle = motivo?.trim() || null;
    await tx.salidaPedido.update({ where: { id: f.id }, data: { estado: 'Quitado', motivo: 'Faltan piezas', detalle, registradoEn: ahora, registradoPor: q.usuarioId } });
    await devolverAPorEntregar(tx, f.pedido, 'Faltan piezas al cargar', q);
    await registrarBitacora(tx, {
      usuarioId: q.usuarioId, modulo: 'despacho', accion: 'entrega_sacada', entidad: 'salida', entidadId: f.salidaId, ip: q.ip,
      valorAnterior: { salida: f.salida.codigo, pedido: f.pedido.codigo }, valorNuevo: { estado: 'Quitado', motivo: 'Faltan piezas', detalle },
    });
    const texto = `La entrega de su pedido ${f.pedido.codigo} de hoy se reprograma: estamos completando sus piezas. Le avisaremos la nueva fecha.`;
    const lista: Aviso[] = [
      ...await avisosAlTaller(tx, { tipo: 'despacho_sacado', titulo: `Sacado de la ruta · ${f.pedido.codigo}`, mensaje: `Faltan piezas al cargar${detalle ? ` (${detalle})` : ''}. Volvió a «Por entregar» como prioridad.`, enlace: '/admin/salidas' }),
      ...await avisoAlCliente(tx, f.pedido.clienteId, { tipo: 'entrega_reprogramada', titulo: `Entrega reprogramada · pedido ${f.pedido.codigo}`, mensaje: texto, enlace: `/cliente/pedidos?pedido=${f.pedido.codigo}` }, `Entrega reprogramada · pedido ${f.pedido.codigo}`, texto),
    ];
    await guardarAvisos(tx, lista);
    return lista;
  });
  await enviarCorreos(correo, avisos);
}

/**
 * D5 «Volví al taller: cerrar el día»: las salidas de hoy del conductor pasan a «Cerrada» y dejan de verse en A13. Todas
 * sus entregas tienen que estar registradas (o sacadas). Al Administrador le llega el resumen: entregadas, no entregadas
 * y lo cobrado por medio (efectivo y cheques los recibe él; todo queda «Por confirmar» en A5).
 */
export async function cerrarDia(q: Quien, correo: Correo, ahora = new Date()) {
  const salidas = await prisma.salida.findMany({
    where: { fecha: leerFecha(hoyNegocio(ahora))!, estado: { in: SALIDA_ACTIVA }, conductorId: q.usuarioId },
    include: { pedidos: { include: { pedido: { select: { id: true, codigo: true } } } }, conductor: { select: { nombre: true, nombreUsuario: true } } },
  });
  if (!salidas.length) return { salidas: [] as string[], entregadas: 0, noEntregadas: 0, cobros: [] as { metodo: string; monto: number }[] };
  const sinRegistrar = salidas.flatMap((s) => s.pedidos.filter((x) => x.estado === 'Asignado').map((x) => x.pedido.codigo));
  if (sinRegistrar.length) throw error(`Faltan registrar ${sinRegistrar.length === 1 ? 'la entrega' : 'las entregas'} de ${sinRegistrar.join(', ')} antes de cerrar.`, 409);

  const filas = salidas.flatMap((s) => s.pedidos);
  const entregadas = filas.filter((x) => x.estado === 'Entregado').length;
  const noEntregadas = filas.filter((x) => x.estado === 'No entregado' || (x.estado === 'Quitado' && x.motivo === 'Faltan piezas')).length;
  const inicioDia = instanteNY(hoyNegocio(ahora), '00:00');
  const pagos = await prisma.pago.findMany({ where: { origen: 'conductor', registradoPor: q.usuarioId, fecha: { gte: inicioDia }, pedidoId: { in: filas.map((x) => x.pedido.id) } }, select: { metodo: true, monto: true } });
  const cobros = MEDIOS_COBRO.map((m) => ({ metodo: m as string, monto: r2(pagos.filter((p) => p.metodo === m).reduce((t, p) => t + num(p.monto), 0)) })).filter((c) => c.monto > 0);
  const quien = salidas[0]!.conductor.nombre ?? salidas[0]!.conductor.nombreUsuario;

  const avisos = await prisma.$transaction(async (tx) => {
    await tx.salida.updateMany({ where: { id: { in: salidas.map((s) => s.id) }, estado: { in: SALIDA_ACTIVA } }, data: { estado: 'Cerrada', cerradaEn: ahora } });
    for (const s of salidas) {
      await registrarBitacora(tx, {
        usuarioId: q.usuarioId, modulo: 'despacho', accion: 'salida_cerrada', entidad: 'salida', entidadId: s.id, ip: q.ip,
        valorAnterior: { estado: s.estado }, valorNuevo: { salida: s.codigo, estado: 'Cerrada', entregadas, noEntregadas, cobros },
      });
    }
    const cobrado = cobros.length ? ` Cobró ${cobros.map((c) => `${dinero(c.monto)} en ${c.metodo}`).join(', ')} (por confirmar en Pagos).` : ' No cobró nada.';
    const lista = await avisosAlTaller(tx, {
      tipo: 'despacho_cierre', titulo: `${quien} cerró el día`,
      mensaje: `${entregadas} ${entregadas === 1 ? 'entrega hecha' : 'entregas hechas'} y ${noEntregadas} sin entregar (volvieron a «Por entregar» como prioridad).${cobrado}`,
      enlace: '/admin/pagos',
    });
    await guardarAvisos(tx, lista);
    return lista;
  });
  await enviarCorreos(correo, avisos);
  return { salidas: salidas.map((s) => s.codigo), entregadas, noEntregadas, cobros };
}
