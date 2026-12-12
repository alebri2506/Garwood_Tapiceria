// A6 Pedidos y A6b Ficha del pedido (CU-C16 · decisiones P, 22/11): los pedidos activos por fase, con su avance, cuánto
// llevan en su etapa y lo que necesita atención; la ficha con cliente, cotización, pagos, recojo y actividad; y los primeros
// cambios de estado que registra el Administrador (llegó el mueble: provisional hasta A18). Con la etapa 2 (decisiones Q)
// el avance sale de la orden de trabajo y «Listo para producir» es automático (materialesPedido.ts). Todo cambio pasa por
// la máquina de estados (domain/pedido.ts), queda en el historial y en la bitácora (RG-02). Nada se borra (RG-03).
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { registrarBitacora } from '../../../shared/infrastructure/bitacora.js';
import { parametroNumero } from '../../../shared/infrastructure/parametros.js';
import { avisoAlCliente, enviarCorreos, guardarAvisos, type Aviso } from '../../../shared/infrastructure/avisos.js';
import { firmaValida, formatoDe, LIMITE_BYTES, type AlmacenArchivos, type ArchivoSubido } from '../../../shared/infrastructure/archivos.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { hoyNegocio } from '../domain/calendario.js';
import { enNY } from '../domain/agenda.js';
import { SERVICIOS } from '../domain/solicitud.js';
import {
  ESTADOS_FINALES, cicloDe, esEstadoPedido, faseDe, pasoDe, siguientes, tipoDePedido, type EstadoPedido, type TipoPedido,
} from '../domain/pedido.js';
import { etapaDe } from '../domain/etapa.js';
import { cuenta } from './pagos.js';
import { cambiarEstadoPedido } from './estadoPedido.js';
import { materialesDelPedido, stockUsado, type LineaMaterial } from './materialesPedido.js';
import { limpiarPiezas, piezasRegistradas, totalPiezas, type Pieza } from './piezasMueble.js';

export { cambiarEstadoPedido };

interface Quien { usuarioId: number; ip?: string }
const error = (m: string, status = 400, errores?: Record<string, string>) => new ReglaNegocioError(m, status, errores);
const num = (d: { toString(): string } | null | undefined) => (d == null ? 0 : Number(d.toString()));
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** «mar 17 nov» desde «2026-11-17» (para los avisos de A6). */
const diaTexto = (f: string) => { const [y, m, d] = f.split('-').map(Number) as [number, number, number]; const x = new Date(Date.UTC(y, m - 1, d)); return `${DIAS[x.getUTCDay()]} ${d} ${MESES[m - 1]}`; };
const nombreCliente = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();
const nombreServicio = (codigo: string) => SERVICIOS.find((x) => x.codigo === codigo)?.nombre.replace(' (desde una foto)', '') ?? codigo;
const dinero = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

const tipoDe = (s: { traslado: string | null; muebles: { servicio: string }[] }): TipoPedido => tipoDePedido(s.muebles.map((m) => m.servicio), s.traslado);
const estadoDe = (e: string): EstadoPedido => {
  if (!esEstadoPedido(e)) throw error(`Estado de pedido desconocido: ${e}.`, 500);
  return e;
};

// ---------------------------------------------------------------- Cambiar de estado (un solo lugar)

/** Avance por la orden de trabajo (decisiones P: sin etapas fijas): hechas / total y la primera actividad pendiente. */
function avanceDe(ot: { actividades: { nombre: string; hecha: boolean }[] } | null, enTaller: boolean) {
  const acts = ot?.actividades ?? [];
  return { hechas: acts.filter((a) => a.hecha).length, total: acts.length, actual: enTaller ? acts.find((a) => !a.hecha)?.nombre ?? null : null };
}

// ---------------------------------------------------------------- A6 · lista

const incluirLista = {
  cliente: true,
  recojo: true,
  pagos: { select: { monto: true, estado: true } },
  cotizacion: { select: { total: true, adelanto: true, muebles: { select: { _count: { select: { actividades: true } } } } } },
  solicitud: { select: { codigo: true, traslado: true, muebles: { select: { servicio: true } } } },
  historial: { orderBy: [{ fecha: 'asc' as const }, { id: 'asc' as const }], select: { estadoNuevo: true, fecha: true } },
  ordenTrabajo: { select: { fechaInicio: true, actividades: { orderBy: { orden: 'asc' as const }, select: { nombre: true, hecha: true } } } },
};

interface AvisoPedido { texto: string; tono: 'danger' | 'warn' | 'info' }

/** A6: los pedidos activos (sin los cerrados ni cancelados: están en el Historial), con lo que necesita atención. */
export async function listarPedidos() {
  const hoy = hoyNegocio();
  const [pedidos, diasAviso, limite] = await Promise.all([
    prisma.pedido.findMany({ where: { estado: { notIn: ESTADOS_FINALES } }, include: incluirLista, orderBy: { id: 'asc' } }),
    parametroNumero(prisma, 'despacho.dias_aviso_terminado'),
    parametroNumero(prisma, 'pedido.plazo_dias'),
  ]);

  // Qué le falta a cada pedido que espera material (para el aviso de A6).
  const faltas = new Map<number, LineaMaterial[]>();
  for (const p of pedidos.filter((x) => x.estado === 'Esperando material')) faltas.set(p.id, (await materialesDelPedido(prisma, p.id)).lineas.filter((l) => !l.ok));

  const filas = pedidos.map((p) => {
    const estado = estadoDe(p.estado);
    const tipo = tipoDe(p.solicitud);
    const fase = faseDe(estado)!;
    const c = cuenta(num(p.cotizacion?.total), num(p.cotizacion?.adelanto), p.pagos);
    const etapa = etapaDe(p, hoy, limite);
    const r = p.recojo && p.recojo.estado !== 'Cancelado' ? p.recojo : null;
    const avisos: AvisoPedido[] = [];
    if (etapa.largo) avisos.push({ texto: estado === 'En producción' ? `Lleva ${etapa.dias} días en producción` : `Lleva ${etapa.dias} días listo sin empezar`, tono: 'warn' });
    if (estado === 'Esperando mueble' && p.fechaRecepcion) {
      avisos.push({ texto: 'Recibido con una observación: hable con el cliente', tono: 'danger' });
    } else if (estado === 'Esperando mueble') {
      if (r?.tipo === 'agendado' && r.estado === 'Realizado') avisos.push({ texto: 'Recogido: regístrelo en Recepciones', tono: 'warn' });
      else if (r?.estado === 'Fallido') avisos.push({ texto: `Recojo no realizado (${(r.incidencia ?? '').toLowerCase()}): acuerde otra fecha`, tono: 'danger' });
      else if (!tipo.delivery) avisos.push({ texto: 'El cliente trae el mueble al taller', tono: 'info' });
      else if (!r) avisos.push({ texto: 'Falta agendar el recojo', tono: 'warn' });
      else if (r.tipo === 'en_visita') avisos.push({ texto: 'Se llevó en la visita: registre que llegó', tono: 'info' });
      else if (iso(r.fecha)! < hoy) avisos.push({ texto: `El recojo era el ${diaTexto(iso(r.fecha)!)}: ¿llegó el mueble?`, tono: 'warn' });
      else avisos.push({ texto: `Recojo ${diaTexto(iso(r.fecha)!)} · ${r.hora}`, tono: 'info' });
    }
    if (estado === 'Esperando material') {
      const f = faltas.get(p.id) ?? [];
      const telaSinEncargar = f.some((l) => l.estado === 'Por encargar');
      avisos.push(telaSinEncargar
        ? { texto: 'Falta encargar la tela (Inventario › Reponer)', tono: 'warn' }
        : { texto: f.length ? `Falta: ${f.map((l) => l.nombre).slice(0, 2).join(', ')}${f.length > 2 ? ` y ${f.length - 2} más` : ''}` : 'Falta material para empezar', tono: 'info' });
    }
    if (estado === 'Listo para producir' && !etapa.largo) avisos.push({ texto: 'Listo para empezar en el taller', tono: 'info' });
    if (estado === 'En pausa') avisos.push({ texto: 'En pausa', tono: 'warn' });
    if (estado === 'Terminado' && etapa.dias > diasAviso) avisos.push({ texto: `Terminado hace ${etapa.dias} días sin salida`, tono: 'warn' });
    // Lo que cobró el repartidor al entregar queda «Por confirmar»: no es deuda, falta que el Administrador lo confirme.
    if (fase === 3) {
      const debe = Math.max(0, c.saldo - c.porConfirmar);
      avisos.push(debe > 0 ? { texto: `Debe ${dinero(debe)}`, tono: 'warn' }
        : c.porConfirmar > 0 ? { texto: `Pago por confirmar · ${dinero(c.porConfirmar)}`, tono: 'info' }
          : { texto: 'Pagado · listo para cerrar', tono: 'info' });
    }

    return {
      codigo: p.codigo, descripcion: p.descripcion, cliente: nombreCliente(p.cliente), solicitud: p.solicitud.codigo,
      estado, fase, tipo, traslado: tipo.delivery ? 'Entrega' as const : 'Retiro' as const,
      // Avance por la orden de trabajo (sin etapas fijas). Lo marcará el taller.
      avance: avanceDe(p.ordenTrabajo, fase === 1),
      etapa, saldo: c.saldo, total: c.total,
      recojo: r ? { tipo: r.tipo, fecha: iso(r.fecha), hora: r.hora, estado: r.estado } : null,
      avisos,
    };
  });

  // En cada fase, primero lo que lleva más tiempo en su etapa.
  filas.sort((a, b) => a.etapa.desde.localeCompare(b.etapa.desde));

  return {
    hoy, limite,
    resumen: {
      activos: filas.filter((f) => f.fase < 3).length,
      enTaller: filas.filter((f) => f.fase === 1).length,
      paraDespacho: filas.filter((f) => f.fase === 2).length,
      largos: filas.filter((f) => f.etapa.largo).length,
      saldoPorCobrar: filas.filter((f) => f.fase === 3).reduce((a, f) => a + f.saldo, 0),
    },
    pedidos: filas,
  };
}

// ---------------------------------------------------------------- A6b · ficha

async function cargarPedido(codigo: string) {
  const p = await prisma.pedido.findUnique({
    where: { codigo },
    include: {
      cliente: { include: { usuario: { select: { id: true } } } },
      recojo: { include: { direccion: true, registrador: { select: { nombre: true, nombreUsuario: true, rol: { select: { nombre: true } } } } } },
      pagos: { orderBy: [{ fecha: 'asc' }, { id: 'asc' }] },
      cotizacion: { include: { muebles: { include: { mueble: { include: { tipoMueble: true } }, actividades: { orderBy: { orden: 'asc' } }, telas: { include: { material: true } } } } } },
      solicitud: { include: { direccion: true, muebles: { orderBy: { orden: 'asc' }, include: { tipoMueble: true } } } },
      historial: { orderBy: [{ fecha: 'asc' }, { id: 'asc' }], include: { usuario: { select: { nombre: true, nombreUsuario: true, rol: { select: { nombre: true } } } } } },
      ordenTrabajo: { include: { actividades: { orderBy: { orden: 'asc' } } } },
    },
  });
  if (!p) throw error('No encontramos ese pedido.', 404);
  return p;
}

const METODO: Record<string, string> = { efectivo: 'efectivo', cheque: 'cheque', zelle: 'Zelle', transferencia: 'transferencia', tarjeta: 'tarjeta' };

/** Qué puede registrar el Administrador ahora (las demás transiciones llegan con el taller y el despacho). */
function accionesDe(estado: EstadoPedido, tipo: TipoPedido, detenido = false) {
  const a: { id: 'recibir_mueble' | 'entregar_taller'; texto: string; detalle: string }[] = [];
  // Retiro en el taller (decisiones AP): el cliente se lo lleva; si paga el saldo en ese momento, se registra en Pagos.
  if (estado === 'Listo para retiro') a.push({ id: 'entregar_taller', texto: 'Entregado en el taller', detalle: 'El cliente se llevó su pedido.' });
  // La llegada del mueble se registra en A18 Taller: recepciones (con piezas y fotos). «Listo para producir» es automático.
  if (estado === 'Esperando mueble' && tipo.conMueble) {
    a.push({ id: 'recibir_mueble', texto: detenido ? 'Revisar la recepción' : 'Recibir el mueble', detalle: detenido ? 'Se recibió con una observación: cuando hable con el cliente, continúe desde Recepciones.' : 'Se registra en Taller: recepciones, con las piezas y las fotos.' });
  }
  return a;
}

/**
 * «Para entrar a producción» (decisiones Q, integrado en la ficha el 22/11: ya no hay pantalla A7 aparte):
 * materiales completos y, si hay mueble del cliente, que esté en el taller. «No aplica» (null) en fabricación.
 */
function requisitosDe(tipo: TipoPedido, m: { lineas: LineaMaterial[]; completo: boolean }, recibido: boolean, conRecojo: boolean, observacion: string | null = null) {
  const faltan = m.lineas.filter((l) => !l.ok);
  return [
    {
      id: 'materiales' as const, texto: 'Materiales completos', ok: m.completo as boolean | null,
      detalle: m.completo
        ? (m.lineas.length ? 'Todo el stock está reservado y la tela llegó.' : 'No lleva materiales de stock ni tela del taller.')
        : faltan.map((l) => `${l.nombre}: ${l.estado.toLowerCase()}${l.origen === 'Stock' ? ` (faltan ${l.falta} ${l.unidad})` : ''}`).join(' · '),
    },
    tipo.conMueble
      ? { id: 'mueble' as const, texto: 'Mueble en el taller', ok: (recibido && !observacion) as boolean | null, detalle: observacion ? `Llegó, pero no coincide con lo cotizado: ${observacion}` : recibido ? 'Ya llegó al taller.' : tipo.delivery ? (conRecojo ? 'Falta el recojo.' : 'Falta agendar el recojo.') : 'El cliente todavía no lo trae.' }
      : { id: 'mueble' as const, texto: 'Mueble en el taller', ok: null as boolean | null, detalle: 'No aplica: es una fabricación a medida.' },
  ];
}

/** A6b: todo lo del pedido para el Administrador (puede ver el precio sugerido: el cliente no, RG-08). */
export async function fichaPedido(codigo: string) {
  const p = await cargarPedido(codigo);
  const hoy = hoyNegocio();
  const estado = estadoDe(p.estado);
  const tipo = tipoDe(p.solicitud);
  const cot = p.cotizacion;
  const c = cuenta(num(cot?.total), num(cot?.adelanto), p.pagos);
  const fase = faseDe(estado);
  const limite = await parametroNumero(prisma, 'pedido.plazo_dias');

  // Saldo total del cliente en sus pedidos abiertos (A6b: «saldo total del cliente»).
  const abiertos = await prisma.pedido.findMany({
    where: { clienteId: p.clienteId, estado: { notIn: ESTADOS_FINALES } },
    select: { pagos: { select: { monto: true, estado: true } }, cotizacion: { select: { total: true, adelanto: true } } },
  });
  const saldoCliente = abiertos.reduce((a, x) => a + cuenta(num(x.cotizacion?.total), num(x.cotizacion?.adelanto), x.pagos).saldo, 0);

  // Línea de tiempo: el paso actual y la primera fecha en que llegó a cada paso.
  const pasos = cicloDe(tipo);
  const fechas: (string | null)[] = pasos.map(() => null);
  fechas[0] = enNY(p.fechaCreacion).fecha;
  for (const h of p.historial) {
    if (!esEstadoPedido(h.estadoNuevo) || h.estadoNuevo === 'Cancelado') continue;
    const i = pasoDe(h.estadoNuevo);
    if (i > 0 && !fechas[i]) fechas[i] = enNY(h.fecha).fecha;
  }
  // El recojo (o «Mueble en el taller») se cumple cuando el mueble llega, no cuando el pedido empezó a esperarlo.
  if (tipo.conMueble) fechas[1] = p.fechaRecepcion ? enNY(p.fechaRecepcion).fecha : null;

  const quien = (u: { nombre: string | null; nombreUsuario: string; rol: { nombre: string } } | null) =>
    !u ? 'Sistema' : u.rol.nombre === 'Cliente' ? `${nombreCliente(p.cliente)} (cliente)` : u.nombre ?? u.nombreUsuario;

  // Actividad: cambios de estado, pagos, recojo, cambio de fecha y la aceptación de la cotización (lo más reciente arriba).
  const fechasCambiadas = await prisma.bitacora.findMany({
    where: { entidad: 'pedido', entidadId: p.id, accion: 'pedido_fecha' }, include: { usuario: { select: { nombre: true, nombreUsuario: true } } }, orderBy: { fecha: 'asc' },
  });
  const actividad: { fecha: string; texto: string; quien: string; tipo: 'estado' | 'pago' | 'recojo' | 'fecha' | 'cotizacion' }[] = [
    ...p.historial.map((h) => ({
      fecha: h.fecha.toISOString(), tipo: 'estado' as const, quien: quien(h.usuario),
      texto: h.estadoAnterior ? `Estado: ${h.estadoAnterior} → ${h.estadoNuevo}${h.motivo ? ` · ${h.motivo}` : ''}` : `Se generó el pedido en «${h.estadoNuevo}»`,
    })),
    ...p.pagos.filter((x) => x.estado !== 'Por confirmar').map((x) => ({
      fecha: (x.fechaRevision ?? x.fecha).toISOString(), tipo: 'pago' as const, quien: x.origen === 'pasarela' ? 'Pasarela' : 'Administrador',
      texto: `Pago ${x.estado.toLowerCase()} · ${x.concepto} ${dinero(num(x.monto))} · ${x.origen === 'pasarela' ? 'tarjeta en línea' : METODO[x.metodo] ?? x.metodo}${x.recibo ? ` · ${x.recibo}` : ''}`,
    })),
    ...(p.recojo ? [{
      fecha: p.recojo.fechaRegistro.toISOString(), tipo: 'recojo' as const, quien: quien(p.recojo.registrador),
      texto: p.recojo.tipo === 'en_visita' ? 'Recojo: el mueble se llevó en la visita' : `Recojo agendado para el ${p.recojo.fecha ? diaTexto(iso(p.recojo.fecha)!) : "—"} a las ${p.recojo.hora}`,
    }] : []),
    ...fechasCambiadas.map((b) => {
      const v = (b.valorNuevo ?? {}) as { fecha?: string; motivo?: string };
      return { fecha: b.fecha.toISOString(), tipo: 'fecha' as const, quien: b.usuario?.nombre ?? b.usuario?.nombreUsuario ?? 'Sistema', texto: `Fecha para terminar → ${v.fecha ? diaTexto(v.fecha) : '—'}${v.motivo ? ` · ${v.motivo}` : ''}` };
    }),
    ...(cot?.fechaRespuesta ? [{ fecha: cot.fechaRespuesta.toISOString(), tipo: 'cotizacion' as const, quien: cot.medioRespuesta === 'Plataforma' ? `${nombreCliente(p.cliente)} (cliente)` : 'Administrador', texto: `Aceptó la cotización ${cot.codigo}${cot.medioRespuesta ? ` · ${cot.medioRespuesta.toLowerCase()}` : ''}` }] : []),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));

  const r = p.recojo && p.recojo.estado !== 'Cancelado' ? p.recojo : null;
  // La entrega (A13 · D4): su última salida, para que la ficha diga si está programada, en ruta, entregada o no se pudo.
  const fila = await prisma.salidaPedido.findFirst({ where: { pedidoId: p.id }, orderBy: { id: 'desc' }, include: { salida: { select: { codigo: true, fecha: true, horario: true, estado: true } } } });
  const registrador = fila?.registradoPor ? await prisma.usuario.findUnique({ where: { id: fila.registradoPor }, select: { nombre: true, nombreUsuario: true } }) : null;
  const entrega = fila ? {
    salida: fila.salida.codigo, fecha: iso(fila.salida.fecha), horario: fila.salida.horario, estadoSalida: fila.salida.estado,
    estado: fila.estado, motivo: fila.motivo, incidencia: fila.incidencia,
    registradoEn: fila.registradoEn ? enNY(fila.registradoEn).fecha : null, quien: registrador ? registrador.nombre ?? registrador.nombreUsuario : null,
  } : null;
  const materiales = await materialesDelPedido(prisma, p.id);
  // Terminado el trabajo, las reservas ya se liberaron: se muestra lo que se usó.
  if (p.ordenTrabajo && ['Terminada', 'Cerrada'].includes(p.ordenTrabajo.estado)) materiales.lineas.unshift(...await stockUsado(prisma, p.id));
  const porProducir = ['Generado', 'Esperando mueble', 'Esperando material', 'Listo para producir'].includes(estado);
  // Las actividades de la OT van en el orden de la cotización, mueble por mueble (materialesPedido.ts).
  const otActs = p.ordenTrabajo?.actividades ?? [];
  let i = 0;
  const muebles = [...(cot?.muebles ?? [])].sort((a, b) => a.mueble.orden - b.mueble.orden)
    .map((m) => ({ ...m, acts: m.actividades.map((a) => ({ nombre: a.nombre, hecha: Boolean(otActs[i++]?.hecha) })) }));
  return {
    codigo: p.codigo, descripcion: p.descripcion, estado, fase, tipo, fabricacion: !tipo.conMueble,
    cliente: {
      nombre: nombreCliente(p.cliente), telefono: p.cliente.telefono, email: p.cliente.email,
      direccion: p.solicitud.direccion?.direccion ?? null, saldoTotal: saldoCliente, pedidosAbiertos: abiertos.length,
    },
    ciclo: { pasos, actual: estado === 'Cancelado' ? -1 : pasoDe(estado), pausado: estado === 'En pausa', cancelado: estado === 'Cancelado', fechas },
    etapa: fase != null ? etapaDe(p, hoy, limite) : null, limite,
    fechaRecepcion: p.fechaRecepcion ? enNY(p.fechaRecepcion).fecha : null,
    solicitud: p.solicitud.codigo,
    cotizacion: cot ? {
      codigo: cot.codigo, version: cot.version, total: num(cot.total), transporte: num(cot.transporte), impuestoPct: num(cot.impuestoPct), impuesto: num(cot.impuesto), adelanto: num(cot.adelanto),
      sugerido: cot.muebles.reduce((a, m) => a + num(m.precioSugerido), 0), propuesto: cot.muebles.reduce((a, m) => a + num(m.precioPropuesto), 0),
      aceptada: cot.fechaRespuesta?.toISOString() ?? null, medio: cot.medioRespuesta,
    } : null,
    muebles: muebles.map((m) => ({
      tipo: m.mueble.tipoMueble.nombre, cantidad: m.mueble.cantidad, servicio: nombreServicio(m.mueble.servicio),
      telas: m.telas.map((t) => ({ nombre: t.material.nombre, color: t.material.numeroColor, colorHex: t.material.colorHex, yardas: num(t.yardas) })),
      actividades: m.acts,
    })),
    avance: avanceDe(p.ordenTrabajo, fase === 1),
    ot: p.ordenTrabajo ? {
      codigo: p.ordenTrabajo.codigo, estado: p.ordenTrabajo.estado, emitida: enNY(p.ordenTrabajo.fechaEmision).fecha,
      inicio: p.ordenTrabajo.fechaInicio ? enNY(p.ordenTrabajo.fechaInicio).fecha : null, fin: p.ordenTrabajo.fechaFin ? enNY(p.ordenTrabajo.fechaFin).fecha : null,
      actividades: p.ordenTrabajo.actividades.map((a) => ({ mueble: a.mueble, nombre: a.nombre, horas: num(a.horasPlan), hecha: a.hecha })),
    } : null,
    materiales,
    // «Para entrar a producción»: solo mientras no haya entrado.
    requisitos: porProducir ? requisitosDe(tipo, materiales, Boolean(p.fechaRecepcion), Boolean(r), estado === 'Esperando mueble' ? p.observacionRecepcion : null) : [],
    pagos: {
      ...c,
      lista: p.pagos.map((x) => ({ id: x.id, concepto: x.concepto, monto: num(x.monto), metodo: x.metodo, origen: x.origen, estado: x.estado, fecha: (x.fechaRevision ?? x.fecha).toISOString(), recibo: x.recibo })),
    },
    recojo: r ? { tipo: r.tipo, fecha: iso(r.fecha), hora: r.hora, estado: r.estado, direccion: r.direccion?.direccion ?? null } : null,
    entrega,
    actividad,
    siguientes: siguientes(estado, tipo),
    acciones: accionesDe(estado, tipo, Boolean(p.fechaRecepcion) && estado === 'Esperando mueble'),
    piezas: p.piezas, observacionRecepcion: p.observacionRecepcion,
  };
}

// ---------------------------------------------------------------- Acciones del Administrador

async function avisoAvance(tx: Db, clienteId: number, solicitudId: number, codigo: string, titulo: string, mensaje: string) {
  return avisoAlCliente(tx, clienteId, { solicitudId, tipo: 'pedido_avance', titulo, mensaje, enlace: `/cliente/pedidos?pedido=${codigo}` }, titulo, mensaje);
}

/** Lo que se anota al recibir el mueble en el taller (A18 · decisiones U). */
/** La misma lista de piezas (nombre y cantidad), sin importar el orden. */
const mismasPiezas = (a: Pieza[], b: Pieza[]) => {
  const clave = (l: Pieza[]) => l.map((x) => `${x.nombre.toLowerCase()}|${x.cantidad}`).sort().join(';');
  return clave(a) === clave(b);
};

export interface DatosRecepcion { piezas?: Pieza[]; coincide: boolean; observacion?: string }

/** Pasa a producción (o a esperar material, si falta algo) el pedido cuyo mueble ya está en el taller. */
async function aProduccion(tx: Db, p: Awaited<ReturnType<typeof cargarPedido>>, tipo: TipoPedido, motivo: string, q: Quien, extra: { fechaRecepcion?: Date } = {}) {
  const materialesCompletos = (await materialesDelPedido(tx, p.id)).completo;
  const nuevo: EstadoPedido = materialesCompletos ? 'Listo para producir' : 'Esperando material';
  await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo }, nuevo, `${motivo} · ${materialesCompletos ? 'materiales completos' : 'falta material'}`, q, extra);
  return avisoAvance(tx, p.clienteId, p.solicitudId, p.codigo, `Recibimos su mueble · pedido ${p.codigo}`,
    materialesCompletos ? 'Su mueble ya está en el taller y tenemos todo el material: pronto empezamos el trabajo.' : 'Su mueble ya está en el taller. Estamos completando el material para empezar.');
}

/**
 * A18 Recibir el mueble en el taller (recojo del conductor, se lo llevó el Administrador en la visita o lo trajo el
 * cliente · decisiones U y AB): las piezas que llegaron y si el mueble está como se cotizó.
 *  - **Piezas:** si el repartidor las registró al recoger, son esas y no se cambian en el taller (se copian tal cual);
 *    si no hubo lista del recojo (lo trajo el cliente, se lo llevó en la visita), las cuenta el Administrador.
 *  - **Está como se cotizó:** fotos opcionales; el sistema revisa los materiales → «Listo para producir» o «Esperando
 *    material».
 *  - **Tiene un daño o algo no cotizado:** fotos obligatorias (mínimo `recepcion.fotos_minimas`) y qué se encontró. El
 *    mueble queda en el taller pero el pedido NO pasa a producción: hay que recotizar (V2) con el cliente. Mientras la
 *    V2 no exista, se sigue con «Continuar» tras hablar con él.
 * El recojo agendado que todavía figuraba «Programado» queda «Realizado».
 */
export async function recibirMueble(codigo: string, d: DatosRecepcion, fotos: ArchivoSubido[], q: Quien, deps: { correo: Correo; almacen: AlmacenArchivos }) {
  const p = await cargarPedido(codigo);
  const tipo = tipoDe(p.solicitud);
  if (!tipo.conMueble) throw error('Es una fabricación a medida: no hay mueble del cliente que recibir.', 409);
  if (p.estado !== 'Esperando mueble' || p.fechaRecepcion) throw error(`El mueble del pedido ${p.codigo} ya se registró como recibido.`, 409);
  // Las fotos son la prueba del daño: solo se exigen cuando el mueble no está como se cotizó.
  const minimo = d.coincide ? 0 : await parametroNumero(prisma, 'recepcion.fotos_minimas');
  if (fotos.length < minimo) throw error(`Tome al menos ${minimo} ${minimo === 1 ? 'foto' : 'fotos'} de lo que encontró.`, 400, { fotos: `Mínimo ${minimo}.` });
  for (const f of fotos) {
    if (formatoDe(f.mimetype)?.tipo !== 'foto' || f.size > LIMITE_BYTES.foto || !(await firmaValida(f))) throw error(`«${f.originalname}» no es una foto válida (JPG, PNG, WEBP o HEIC).`, 400, { fotos: 'Suba fotos válidas.' });
  }
  const delRecojo = await piezasRegistradas(prisma, p.id, 'recojo');
  if (delRecojo && d.piezas && !mismasPiezas(limpiarPiezas(d.piezas), delRecojo)) {
    throw error('Las piezas las registró el repartidor al recoger: no se cambian en el taller. Si algo no está bien, márquelo como «No, tiene un daño o algo no cotizado».', 400, { piezas: 'Son las del recojo.' });
  }
  const piezas = delRecojo ?? limpiarPiezas(d.piezas ?? []);
  if (!piezas.length) throw error('Marque las piezas que llegaron.', 400, { piezas: 'Marque al menos una pieza.' });
  const total = totalPiezas(piezas);
  const observacion = d.observacion?.trim() ?? '';
  if (!d.coincide && observacion.length < 5) throw error('Cuente qué daño o qué cosa no cotizada encontró.', 400, { observacion: 'Describa lo que encontró.' });
  const ahora = new Date();
  const rutas = await Promise.all(fotos.map((f) => deps.almacen.guardar(f, `pedidos/${p.codigo}/recepcion`)));
  try {
    const avisos = await prisma.$transaction(async (tx) => {
      // Dos personas a la vez: solo vale la primera recepción.
      const { count } = await tx.pedido.updateMany({ where: { id: p.id, estado: 'Esperando mueble', fechaRecepcion: null }, data: { piezas: total, observacionRecepcion: d.coincide ? null : observacion } });
      await tx.pedidoPieza.createMany({ data: piezas.map((x) => ({ pedidoId: p.id, momento: 'recepcion', nombre: x.nombre, cantidad: x.cantidad, agregada: Boolean(x.agregada), registradoPor: q.usuarioId })) });
      if (!count) throw error(`El mueble del pedido ${p.codigo} ya se registró como recibido.`, 409);
      await tx.fotoPedido.createMany({ data: rutas.map((ruta, i) => ({ pedidoId: p.id, tipo: 'recepcion', ruta, mime: fotos[i]!.mimetype, usuarioId: q.usuarioId })) });
      if (p.recojo && p.recojo.estado === 'Programado') {
        await tx.recojo.update({ where: { id: p.recojo.id }, data: { estado: 'Realizado' } });
        await registrarBitacora(tx, { usuarioId: q.usuarioId, modulo: 'despacho', accion: 'recojo_realizado', entidad: 'recojo', entidadId: p.recojo.id, valorAnterior: { estado: 'Programado' }, valorNuevo: { estado: 'Realizado', pedido: p.codigo }, ip: q.ip });
      }
      await registrarBitacora(tx, {
        usuarioId: q.usuarioId, modulo: 'despacho', accion: 'mueble_recibido', entidad: 'pedido', entidadId: p.id, ip: q.ip,
        valorNuevo: { pedido: p.codigo, piezas: total, lista: piezas.map((x) => ({ nombre: x.nombre, cantidad: x.cantidad })), piezasRecojo: delRecojo ? totalPiezas(delRecojo) : null, coincide: d.coincide, observacion: d.coincide ? null : observacion, fotos: rutas.length },
      });
      let a: Aviso[];
      if (d.coincide) {
        a = await aProduccion(tx, p, tipo, 'Llegó el mueble', q, { fechaRecepcion: ahora });
      } else {
        await tx.pedido.update({ where: { id: p.id }, data: { fechaRecepcion: ahora } });
        a = await avisoAvance(tx, p.clienteId, p.solicitudId, p.codigo, `Recibimos su mueble · pedido ${p.codigo}`,
          'Su mueble ya está en el taller. Al revisarlo encontramos algo que no estaba en la cotización: lo llamaremos antes de empezar.');
      }
      await guardarAvisos(tx, a);
      return a;
    });
    await enviarCorreos(deps.correo, avisos);
  } catch (e) {
    await Promise.all(rutas.map((x) => deps.almacen.eliminar(x).catch(() => undefined)));
    throw e;
  }
  return fichaPedido(codigo);
}

/** A18 «Continuar»: el mueble se recibió con una observación y ya se habló con el cliente: pasa a producción. */
export async function continuarRecepcion(codigo: string, q: Quien, correo: Correo) {
  const p = await cargarPedido(codigo);
  const tipo = tipoDe(p.solicitud);
  if (p.estado !== 'Esperando mueble' || !p.fechaRecepcion || !p.observacionRecepcion) throw error('Este pedido no está detenido por la revisión al recibirlo.', 409);
  const avisos = await prisma.$transaction(async (tx) => {
    const a = await aProduccion(tx, p, tipo, 'Revisado con el cliente', q);
    await guardarAvisos(tx, a);
    return a;
  });
  await enviarCorreos(correo, avisos);
  return fichaPedido(codigo);
}

