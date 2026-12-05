// App del conductor · Despacho (D1 y D3 · CU-D03, D05 · decisiones T). Primer paso: los RECOJOS del día.
//  - La ruta de recojos del día ES la agenda del camión: el cliente (o el Administrador con él) eligió día y hora, y hay
//    un solo recojo por hora (decisiones L.2.6/L.2.9). No hace falta planificar una salida para recoger.
//  - El conductor registra el recojo: cuántas piezas recogió (solo el número · T.3) y al menos 1 foto. O, si no se pudo,
//    la incidencia (Cliente ausente · Dirección incorrecta): el recojo queda «Fallido» y el Administrador lo reprograma.
//  - El pedido NO cambia de estado al recoger: sigue «Esperando mueble» hasta que el taller lo recibe (A18 · como L.3).
// Toda escritura queda en la bitácora (RG-02); nada se borra (RG-03).
import type { Prisma } from '@prisma/client';
import { prisma } from '../../../shared/infrastructure/prisma.js';
import { registrarBitacora } from '../../../shared/infrastructure/bitacora.js';
import { avisoAlCliente, avisosAlTaller, enviarCorreos, guardarAvisos, type Aviso } from '../../../shared/infrastructure/avisos.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { firmaValida, formatoDe, LIMITE_BYTES, type AlmacenArchivos, type ArchivoSubido } from '../../../shared/infrastructure/archivos.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { hoyNegocio, leerFecha } from '../../comercial/domain/calendario.js';
import { parametroNumero, parametroTexto } from '../../../shared/infrastructure/parametros.js';
import { limpiarPiezas, piezasRegistradas, piezasSugeridas, totalPiezas, type Pieza } from '../../comercial/application/piezasMueble.js';
import { entregasEntre, fotosDeParada, SALIDA_VISIBLE } from './salidas.js';

export interface Quien { usuarioId: number; ip?: string }
const error = (m: string, status = 400, errores?: Record<string, string>) => new ReglaNegocioError(m, status, errores);
const nombreCliente = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();
const quienEs = (u: { nombre: string | null; nombreUsuario: string } | null | undefined) => (u ? u.nombre ?? u.nombreUsuario : null);

export const INCIDENCIAS_RECOJO = ['Cliente ausente', 'Dirección incorrecta'] as const;
export type IncidenciaRecojo = (typeof INCIDENCIAS_RECOJO)[number];

/** «09:00» + 60 min → «09:00–10:00». */
function franja(hora: string | null, min: number) {
  if (!hora) return '';
  const [h, m] = hora.split(':').map(Number);
  const fin = h! * 60 + m! + min;
  return `${hora}–${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`;
}

const INCLUIR = {
  pedido: { select: { id: true, codigo: true, descripcion: true, cliente: { select: { tipoPersona: true, razonSocial: true, nombres: true, apellidos: true, telefono: true } }, _count: { select: { fotos: { where: { tipo: 'recojo' } } } } } },
  direccion: true,
  conductor: { select: { nombre: true, nombreUsuario: true } },
} satisfies Prisma.RecojoInclude;

/** Los recojos agendados entre dos fechas (ambas incluidas), por día y hora. */
function recojosEntre(desde: Date, hasta: Date) {
  return prisma.recojo.findMany({
    where: { tipo: 'agendado', fecha: { gte: desde, lte: hasta }, estado: { in: ['Programado', 'Realizado', 'Fallido'] } },
    orderBy: [{ fecha: 'asc' }, { hora: 'asc' }, { id: 'asc' }],
    include: INCLUIR,
  });
}
type RecojoConTodo = Awaited<ReturnType<typeof recojosEntre>>[number];

/** Un recojo como parada de la app (n = su orden en el día). Nunca montos ni costos (RG-08). */
async function paradaDe(r: RecojoConTodo, n: number, almacen: AlmacenArchivos | null = null) {
  return {
    n,
    id: r.id,
    tipo: 'Recojo' as const,
    codigo: r.pedido.codigo,
    cliente: nombreCliente(r.pedido.cliente),
    telefono: r.pedido.cliente.telefono,
    direccion: r.direccion?.direccion ?? 'Dirección no registrada: llame al cliente',
    ciudad: r.direccion?.ciudad ?? '',
    referencia: r.direccion?.referencia ?? null,
    ubicacion: r.direccion?.latitud != null && r.direccion.longitud != null ? { lat: Number(r.direccion.latitud), lng: Number(r.direccion.longitud) } : null,
    franja: franja(r.hora, r.duracionMin),
    mueble: r.pedido.descripcion,
    // Lista para marcar al recoger (decisiones V): las piezas típicas del tipo de mueble × cantidad.
    lista: await piezasSugeridas(prisma, r.pedido.id),
    estado: r.estado as 'Programado' | 'Realizado' | 'Fallido',
    resultado: r.estado === 'Programado' ? null : {
      hora: r.realizadoEn ? r.realizadoEn.toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York' }) : '',
      piezas: r.piezas ?? 0,
      fotos: r.pedido._count.fotos,
      incidencia: r.incidencia,
      detalle: r.detalle ?? '',
      quien: quienEs(r.conductor),
      // Lo marcó el Administrador («Llegó el mueble» en la ficha), no el conductor: no hay piezas ni fotos del recojo.
      enTaller: r.estado === 'Realizado' && r.realizadoPor == null,
      lista: await piezasRegistradas(prisma, r.pedido.id, 'recojo'),
      // Para ver en el detalle lo que registró (solo lectura · decisiones AH).
      fotosUrls: await fotosDeParada(r.pedido.id, 'recojo', almacen),
    },
  };
}

/**
 * D1 Hoja de ruta: primero las entregas de las salidas de hoy del conductor (A13 · decisiones AC), en el orden que planificó
 * el Administrador, con el saldo a cobrar y las piezas que confirmó el taller; luego los recojos agendados para hoy, por
 * hora, con su resultado si ya se hicieron. Nunca costos internos (RG-08): solo el saldo que cobra al entregar.
 */
export async function rutaDelDia(ahora = new Date(), conductorId: number | null = null, almacen: AlmacenArchivos | null = null) {
  const hoy = leerFecha(hoyNegocio(ahora))!;
  // También la salida ya cerrada: después del cierre el día se sigue viendo, terminado (no queda la hoja vacía).
  const [entregas, recojos] = await Promise.all([entregasEntre(conductorId, hoy, hoy, SALIDA_VISIBLE, ahora, almacen), recojosEntre(hoy, hoy)]);
  const paradasEntrega = entregas.map((e, i) => paradaEntrega(e, i + 1));
  return {
    fecha: hoyNegocio(ahora),
    // De aquí sale la camioneta (parámetro `taller.direccion`): la app dibuja la ruta desde el taller.
    taller: { direccion: await parametroTexto(prisma, 'taller.direccion') },
    // «En ruta» si el conductor ya inició el recorrido de su salida de hoy (A13 deja de poder corregirla).
    enRuta: entregas.some((e) => e.estadoSalida === 'En ruta'),
    // «Cerrada» si ya cerró el día (D5): sirve aunque lo haya cerrado desde otro celular.
    cerrada: entregas.length > 0 && entregas.every((e) => e.estadoSalida === 'Cerrada'),
    paradas: [...paradasEntrega, ...await Promise.all(recojos.map((r, i) => paradaDe(r, paradasEntrega.length + i + 1, almacen)))],
  };
}

type EntregaConTodo = Awaited<ReturnType<typeof entregasEntre>>[number];

/** Una entrega de una salida como parada de la app: con el saldo a cobrar y las piezas que confirmó el taller. */
function paradaEntrega(e: EntregaConTodo, n: number) {
  return {
    n,
    id: e.paradaId,
    tipo: 'Entrega' as const,
    codigo: e.codigo,
    cliente: e.cliente,
    telefono: e.telefono,
    direccion: e.direccion,
    ciudad: e.ciudad,
    referencia: null,
    ubicacion: e.ubicacion,
    franja: e.rango,
    mueble: e.mueble,
    piezas: e.piezas,
    lista: e.lista ?? [],
    saldo: e.saldo,
    salida: e.salida,
    // Ya registrada (D4): Realizado o Fallido, con su resultado.
    estado: (e.estadoParada === 'Entregado' ? 'Realizado' : e.estadoParada === 'No entregado' ? 'Fallido' : 'Programado') as 'Programado' | 'Realizado' | 'Fallido',
    resultado: e.resultado ? { ...e.resultado, enTaller: false } : null,
  };
}

/** Días que abarca como máximo una consulta: una semana (lunes a domingo) o una fecha suelta. */
export const DIAS_MAXIMOS_CONSULTA = 7;
const DIA_MS = 86_400_000;
const comoTexto = (d: Date) => d.toISOString().slice(0, 10);

/**
 * D1 Ver otros días (decisiones X · AJ): las entregas de sus salidas y los recojos de una fecha o de una semana, agrupados
 * por día, SOLO PARA MIRAR.
 * Hacia adelante, lo que ya agendaron los clientes; hacia atrás, hasta `conductor.dias_historial` días (lo más antiguo lo
 * consulta el Administrador). Registrar sigue siendo solo de hoy (`registrarRecojo`).
 */
export async function agendaConductor(rango: { desde: string; hasta: string }, ahora = new Date(), conductorId: number | null = null) {
  const desde = leerFecha(rango.desde);
  const hasta = leerFecha(rango.hasta);
  if (!desde || !hasta) throw error('Elija una fecha válida.', 400, { fecha: 'Elija una fecha válida.' });
  if (hasta < desde) throw error('La fecha final no puede ser anterior a la inicial.', 400, { fecha: 'Revise las fechas.' });
  if ((hasta.getTime() - desde.getTime()) / DIA_MS + 1 > DIAS_MAXIMOS_CONSULTA) throw error(`Consulte como máximo ${DIAS_MAXIMOS_CONSULTA} días a la vez.`, 400, { fecha: 'Elija una semana o una fecha.' });
  const hoy = hoyNegocio(ahora);
  const historial = await parametroNumero(prisma, 'conductor.dias_historial');
  const limite = new Date(leerFecha(hoy)!.getTime() - historial * DIA_MS);
  if (hasta < limite) throw error(`Solo puede ver hasta ${historial} ${historial === 1 ? 'día' : 'días'} atrás.`, 400, { fecha: 'Fecha muy antigua.' });
  // Una semana que empieza antes del límite se recorta: solo se ve lo que cae dentro de los días permitidos.
  const inicio = desde < limite ? limite : desde;
  // Las entregas de sus salidas (decisiones AJ) van primero en cada día, en el orden que planificó el Administrador.
  const [recojos, entregas] = await Promise.all([recojosEntre(inicio, hasta), entregasEntre(conductorId, inicio, hasta, SALIDA_VISIBLE, ahora)]);
  const porDia = new Map<string, { entregas: EntregaConTodo[]; recojos: RecojoConTodo[] }>();
  const dia = (f: string) => { const d = porDia.get(f) ?? { entregas: [], recojos: [] }; porDia.set(f, d); return d; };
  for (const e of entregas) dia(e.fecha).entregas.push(e);
  for (const r of recojos) dia(comoTexto(r.fecha!)).recojos.push(r);
  const fechas = [...porDia.keys()].sort();
  return {
    hoy,
    desde: comoTexto(inicio),
    hasta: comoTexto(hasta),
    historialDias: historial,
    dias: await Promise.all(fechas.map(async (fecha) => {
      const d = porDia.get(fecha)!;
      const es = d.entregas.map((e, i) => paradaEntrega(e, i + 1));
      return { fecha, paradas: [...es, ...await Promise.all(d.recojos.map((r, i) => paradaDe(r, es.length + i + 1)))] };
    })),
  };
}

export type ResultadoRecojo =
  | { resultado: 'realizado'; piezas: Pieza[] }
  | { resultado: 'fallido'; incidencia: IncidenciaRecojo; detalle?: string };

/**
 * D3 Registrar el recojo (o por qué no se pudo). Solo un recojo «Programado» de hoy. Realizado: piezas (≥ 1) y al menos
 * 1 foto (quedan como fotos de «recojo» del pedido). Fallido: la incidencia; las fotos son opcionales (p. ej. la fachada).
 * Avisa al Administrador; al cliente, que su mueble va camino al taller.
 */
export async function registrarRecojo(id: number, r: ResultadoRecojo, fotos: ArchivoSubido[], q: Quien, deps: { almacen: AlmacenArchivos; correo: Correo }, ahora = new Date()) {
  const recojo = await prisma.recojo.findUnique({ where: { id }, include: { pedido: { select: { id: true, codigo: true, clienteId: true, solicitudId: true, descripcion: true } } } });
  if (!recojo || recojo.tipo !== 'agendado') throw error('No encontramos ese recojo.', 404);
  if (recojo.estado !== 'Programado') throw error(`Este recojo ya está ${recojo.estado.toLowerCase()}.`, 409);
  if (recojo.fecha?.toISOString().slice(0, 10) !== hoyNegocio(ahora)) throw error('Solo se registran los recojos de hoy.', 409);
  if (r.resultado === 'realizado' && !fotos.length) throw error('Tome al menos una foto del mueble.', 400, { fotos: 'Tome al menos una foto.' });
  for (const f of fotos) {
    if (formatoDe(f.mimetype)?.tipo !== 'foto' || f.size > LIMITE_BYTES.foto || !(await firmaValida(f))) throw error(`«${f.originalname}» no es una foto válida (JPG, PNG, WEBP o HEIC).`, 400, { fotos: 'Suba fotos válidas.' });
  }
  const p = recojo.pedido;
  const piezas = r.resultado === 'realizado' ? limpiarPiezas(r.piezas) : [];
  if (r.resultado === 'realizado' && !piezas.length) throw error('Marque al menos una pieza.', 400, { piezas: 'Marque las piezas que recoge.' });
  const total = totalPiezas(piezas);
  const rutas = await Promise.all(fotos.map((f) => deps.almacen.guardar(f, `pedidos/${p.codigo}/recojo`)));
  try {
    const avisos = await prisma.$transaction(async (tx) => {
      // Dos registros a la vez del mismo recojo: solo vale el primero.
      const { count } = await tx.recojo.updateMany({
        where: { id, estado: 'Programado' },
        data: r.resultado === 'realizado'
          ? { estado: 'Realizado', piezas: total, realizadoEn: ahora, realizadoPor: q.usuarioId }
          : { estado: 'Fallido', incidencia: r.incidencia, detalle: r.detalle?.trim() || null, realizadoEn: ahora, realizadoPor: q.usuarioId },
      });
      if (!count) throw error('Este recojo ya se registró.', 409);
      if (piezas.length) await tx.pedidoPieza.createMany({ data: piezas.map((x) => ({ pedidoId: p.id, momento: 'recojo', nombre: x.nombre, cantidad: x.cantidad, agregada: Boolean(x.agregada), registradoPor: q.usuarioId })) });
      if (rutas.length) await tx.fotoPedido.createMany({ data: rutas.map((ruta, i) => ({ pedidoId: p.id, tipo: 'recojo', ruta, mime: fotos[i]!.mimetype, usuarioId: q.usuarioId })) });
      await registrarBitacora(tx, {
        usuarioId: q.usuarioId, modulo: 'despacho', accion: r.resultado === 'realizado' ? 'recojo_realizado' : 'recojo_fallido', entidad: 'recojo', entidadId: id, ip: q.ip,
        valorAnterior: { estado: 'Programado' },
        valorNuevo: { pedido: p.codigo, estado: r.resultado === 'realizado' ? 'Realizado' : 'Fallido', ...(r.resultado === 'realizado' ? { piezas: total, lista: piezas.map((x) => ({ nombre: x.nombre, cantidad: x.cantidad, agregada: Boolean(x.agregada) })) } : { incidencia: r.incidencia, detalle: r.detalle ?? null }), fotos: rutas.length },
      });
      const u = await tx.usuario.findUnique({ where: { id: q.usuarioId }, select: { nombre: true, nombreUsuario: true } });
      const quien = quienEs(u) ?? 'El conductor';
      const lista: Aviso[] = r.resultado === 'realizado'
        ? [
          ...await avisosAlTaller(tx, { tipo: 'despacho_recojo', titulo: `Mueble recogido · ${p.codigo}`, mensaje: `${quien} recogió ${p.descripcion} (${total} ${total === 1 ? 'pieza' : 'piezas'}). Va camino al taller: regístrelo al recibirlo.`, enlace: `/admin/pedidos/${p.codigo}` }),
          ...await avisoAlCliente(tx, p.clienteId, { tipo: 'pedido_avance', titulo: `Recogimos su mueble · pedido ${p.codigo}`, mensaje: 'Su mueble va camino al taller. Le avisaremos cuando lo recibamos.', enlace: `/cliente/pedidos?pedido=${p.codigo}` },
            `Recogimos su mueble · pedido ${p.codigo}`, 'Su mueble va camino al taller. Le avisaremos cuando lo recibamos.'),
        ]
        : await avisosAlTaller(tx, { tipo: 'despacho_recojo_fallido', titulo: `Recojo no realizado · ${p.codigo}`, mensaje: `${r.incidencia}${r.detalle?.trim() ? `: ${r.detalle.trim()}` : ''}. Hay que acordar otra fecha con el cliente.`, enlace: `/admin/pedidos/${p.codigo}` });
      await guardarAvisos(tx, lista);
      return lista;
    });
    await enviarCorreos(deps.correo, avisos);
  } catch (e) {
    await Promise.all(rutas.map((x) => deps.almacen.eliminar(x).catch(() => undefined)));
    throw e;
  }
}
