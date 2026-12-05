// App del taller · rol Producción (T1–T3 · CU-A06, A07 · decisiones R, 23/11). Todo el taller ve todas las órdenes (sin
// responsable). Mueve el pedido con la máquina de estados: Listo para producir → En producción ⇄ En pausa → Terminado.
//  - Solo ve las órdenes listas, en producción o en pausa (las que esperan mueble o material todavía no se trabajan).
//  - Marcar una actividad exige sus horas reales (cotizado vs ejecutado) y haber registrado sus materiales de stock (R.13):
//    lo planificado se confirma, o se anota otra cantidad (0 con motivo). Registrar retira del estante lo que falte.
//  - Los materiales de stock se registran en su actividad (R.13, R.14): subir retira del estante, bajar devuelve. Más de lo
//    planificado se permite y se avisa al Administrador (consumo adicional). Lo perdido es parte de lo retirado (S.8).
//  - La tela del pedido no se registra en el taller (S.8): se mide y se compra al cotizar, y es del cliente. Solo se ve.
//    Si no alcanza, se pausa la orden por «Espera de tela» y el Administrador la encarga.
//  - Terminar exige todas las actividades y al menos 1 foto final. Por defecto se usó todo el material; solo se indica lo
//    que sobró (vuelve al estante) o la merma (S.8). Lo reservado que no se retiró se libera.
// Toda escritura queda en la bitácora (RG-02); nada se borra (RG-03).
import { Prisma } from '@prisma/client';
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { registrarBitacora } from '../../../shared/infrastructure/bitacora.js';
import { avisoAlCliente, avisosAlTaller, enviarCorreos, guardarAvisos, type Aviso } from '../../../shared/infrastructure/avisos.js';
import { parametroNumero } from '../../../shared/infrastructure/parametros.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { firmaValida, formatoDe, LIMITE_BYTES, type AlmacenArchivos, type ArchivoSubido } from '../../../shared/infrastructure/archivos.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { hoyNegocio } from '../../comercial/domain/calendario.js';
import { etapaDe } from '../../comercial/domain/etapa.js';
import { tipoDePedido, type TipoPedido } from '../../comercial/domain/pedido.js';
import { SERVICIOS } from '../../comercial/domain/solicitud.js';
import { cambiarEstadoPedido } from '../../comercial/application/estadoPedido.js';
import { tallerParaCliente } from '../../comercial/application/retiro.js';
import { corregirStockEn } from '../../almacen/application/movimientos.js';
import { aplicarMovimiento, r2 } from '../../almacen/domain/inventario.js';

export interface Quien { usuarioId: number; ip?: string }
const error = (m: string, status = 400, errores?: Record<string, string>) => new ReglaNegocioError(m, status, errores);
const num = (d: { toString(): string } | null | undefined) => (d == null ? 0 : Number(d.toString()));
const nombreCliente = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();
const nombreServicio = (codigo: string) => SERVICIOS.find((x) => x.codigo === codigo)?.nombre.replace(' (desde una foto)', '') ?? codigo;
const quienEs = (u: { nombre: string | null; nombreUsuario: string } | null | undefined) => (u ? u.nombre ?? u.nombreUsuario : null);
const SEGUNDOS_ENLACE = 15 * 60;

/** Lo que ve el taller (decisiones R.1). */
export const ESTADOS_TALLER = ['Listo para producir', 'En producción', 'En pausa'];
export const MOTIVOS_PAUSA = ['Falta material', 'Espera de tela', 'Otro pedido urgente', 'Otro'] as const;
/** Por qué se arruinó material del almacén. */
export const CAUSAS_MATERIAL = ['Corte errado', 'Defecto de fábrica', 'Se dañó en el trabajo', 'Otra'] as const;
export const MOTIVOS_SIN_USO = ['No hizo falta', 'Se reutilizó', 'Otro'] as const;
export const RETIRO = 'Retiro para un pedido';
export const DEVOLUCION = 'Sobró de un pedido';

// ---------------------------------------------------------------- T1 · Órdenes del taller

const incluirHistorial = { orderBy: [{ fecha: 'asc' as const }, { id: 'asc' as const }], select: { estadoNuevo: true, fecha: true } };

export async function ordenesTaller() {
  const hoy = hoyNegocio();
  const limite = await parametroNumero(prisma, 'pedido.plazo_dias');
  const pedidos = await prisma.pedido.findMany({
    where: { estado: { in: ESTADOS_TALLER }, ordenTrabajo: { isNot: null } },
    include: {
      cliente: true, historial: incluirHistorial,
      solicitud: { select: { traslado: true, telaOpcion: true, muebles: { select: { servicio: true } } } },
      cotizacion: { select: { muebles: { select: { telas: { select: { material: { select: { nombre: true } } } } } } } },
      ordenTrabajo: { include: { actividades: { select: { hecha: true } }, pausas: { where: { hasta: null }, orderBy: { desde: 'desc' }, take: 1 } } },
    },
  });
  const PRIORIDAD: Record<string, number> = { 'En producción': 0, 'En pausa': 1, 'Listo para producir': 2 };
  return pedidos.map((p) => {
    const ot = p.ordenTrabajo!;
    const telas = [...new Set((p.cotizacion?.muebles ?? []).flatMap((m) => m.telas.map((t) => t.material.nombre)))];
    const pausa = ot.pausas[0];
    return {
      codigo: p.codigo, ot: ot.codigo, estado: p.estado, descripcion: p.descripcion, cliente: nombreCliente(p.cliente),
      tela: telas.length ? (telas.length > 1 ? `${telas[0]} y ${telas.length - 1} más` : telas[0]!) : p.solicitud.telaOpcion === 'trae' ? 'Tela del cliente' : 'Sin tela del taller',
      fabricacion: !tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado).conMueble,
      etapa: etapaDe(p, hoy, limite),
      avance: { hechas: ot.actividades.filter((a) => a.hecha).length, total: ot.actividades.length },
      pausa: pausa ? { motivo: pausa.motivo, detalle: pausa.detalle, desde: pausa.desde.toISOString() } : null,
    };
    // En cada grupo, primero la que lleva más tiempo.
  }).sort((a, b) => PRIORIDAD[a.estado]! - PRIORIDAD[b.estado]! || a.etapa.desde.localeCompare(b.etapa.desde) || a.codigo.localeCompare(b.codigo));
}

// ---------------------------------------------------------------- T2 · La orden

async function cargar(db: Db, codigo: string) {
  const p = await db.pedido.findUnique({
    where: { codigo },
    include: {
      cliente: true, historial: incluirHistorial,
      solicitud: { include: { muebles: { orderBy: { orden: 'asc' }, include: { tipoMueble: true, adjuntos: { where: { tipo: 'foto' }, orderBy: { id: 'asc' } } } } } },
      cotizacion: { select: { observaciones: true, muebles: { select: { telas: { include: { material: true } } } } } },
      ordenTrabajo: {
        include: {
          actividades: { orderBy: { orden: 'asc' }, include: { usuario: { select: { nombre: true, nombreUsuario: true } }, materiales: { orderBy: { id: 'asc' }, include: { material: true, usuario: { select: { nombre: true, nombreUsuario: true } } } } } },
          pausas: { orderBy: { desde: 'desc' }, include: { pausador: { select: { nombre: true, nombreUsuario: true } } } },
        },
      },
      reservas: { include: { material: true }, orderBy: { id: 'asc' } },
      encargos: { include: { material: true }, orderBy: { id: 'asc' } },
      mermas: true,
      fotos: { where: { tipo: 'final' }, orderBy: { id: 'asc' } },
    },
  });
  if (!p || !p.ordenTrabajo) throw error('No encontramos esa orden de trabajo.', 404);
  return p;
}
type PedidoTaller = Awaited<ReturnType<typeof cargar>>;
const tipoDe = (p: PedidoTaller): TipoPedido => tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado);

/** Retirado y devuelto de cada material del pedido, sacado de los movimientos (una sola fuente de verdad). */
async function movimientosDe(db: Db, pedidoId: number) {
  const movs = await db.movimientoInventario.findMany({ where: { pedidoId, motivo: { in: [RETIRO, DEVOLUCION] } }, select: { materialId: true, motivo: true, cantidad: true } });
  const r = new Map<number, { retirado: number; devuelto: number }>();
  for (const m of movs) {
    const x = r.get(m.materialId) ?? { retirado: 0, devuelto: 0 };
    if (m.motivo === RETIRO) x.retirado = r2(x.retirado - num(m.cantidad)); else x.devuelto = r2(x.devuelto + num(m.cantidad));
    r.set(m.materialId, x);
  }
  return r;
}

/** Lo perdido de un material de stock: en las actividades (S.8) más lo anotado antes en merma_pedido. */
function perdidoDe(p: PedidoTaller, materialId: number) {
  const antes = p.mermas.filter((x) => x.materialId === materialId && x.tipo === 'perdida').reduce((a, x) => a + num(x.cantidad), 0);
  const enActividades = p.ordenTrabajo!.actividades.flatMap((a) => a.materiales).filter((m) => m.materialId === materialId).reduce((a, m) => a + num(m.perdida), 0);
  return r2(antes + enActividades);
}
/** Lo que tiene el taller en la mano de un material: retirado − devuelto − perdido. */
function enMano(p: PedidoTaller, materialId: number, mov: Map<number, { retirado: number; devuelto: number }>) {
  const m = mov.get(materialId) ?? { retirado: 0, devuelto: 0 };
  const retazos = p.mermas.filter((x) => x.materialId === materialId && x.tipo === 'retazo').reduce((a, x) => a + num(x.cantidad), 0);
  return r2(m.retirado - m.devuelto - perdidoDe(p, materialId) - retazos);
}

/** Lo registrado en las actividades, por material. */
function registradoPorMaterial(p: PedidoTaller) {
  const r = new Map<number, number>();
  for (const a of p.ordenTrabajo!.actividades) for (const m of a.materiales) if (m.cantidad != null) r.set(m.materialId, r2((r.get(m.materialId) ?? 0) + num(m.cantidad)));
  return r;
}

export async function ordenTaller(codigo: string, almacen: AlmacenArchivos) {
  const p = await cargar(prisma, codigo);
  const ot = p.ordenTrabajo!;
  const mov = await movimientosDe(prisma, p.id);
  const hoy = hoyNegocio();
  const limite = await parametroNumero(prisma, 'pedido.plazo_dias');
  const pausa = ot.pausas.find((x) => !x.hasta);
  const sumaMerma = (materialId: number, tipo: 'retazo' | 'perdida') => r2(p.mermas.filter((x) => x.materialId === materialId && x.tipo === tipo).reduce((a, x) => a + num(x.cantidad), 0));
  const fotos = await Promise.all(p.solicitud.muebles.flatMap((m) => m.adjuntos.slice(0, 2)).slice(0, 6).map((a) => almacen.urlTemporal(a.ruta, SEGUNDOS_ENLACE).catch(() => null)));
  const telas = new Map<number, { materialId: number; nombre: string; color: string | null; colorHex: string | null; yardas: number }>();
  for (const m of p.cotizacion?.muebles ?? []) for (const t of m.telas) {
    const ya = telas.get(t.materialId);
    telas.set(t.materialId, { materialId: t.materialId, nombre: t.material.nombre, color: t.material.numeroColor, colorHex: t.material.colorHex, yardas: r2((ya?.yardas ?? 0) + num(t.yardas)) });
  }
  const actividades = ot.actividades;
  const todas = actividades.length > 0 && actividades.every((a) => a.hecha && a.materiales.every((m) => m.cantidad != null));
  const registrado = registradoPorMaterial(p);
  return {
    codigo: p.codigo, ot: { codigo: ot.codigo, estado: ot.estado, inicio: ot.fechaInicio?.toISOString() ?? null },
    estado: p.estado, descripcion: p.descripcion, cliente: nombreCliente(p.cliente), tipo: tipoDe(p),
    etapa: etapaDe(p, hoy, limite),
    trabajo: p.solicitud.muebles.map((m) => ({
      mueble: `${m.cantidad > 1 ? `${m.cantidad} × ` : ''}${m.tipoMueble.nombre}`, servicio: nombreServicio(m.servicio), medidas: m.medidas, acabado: m.acabado,
    })),
    notas: (p.cotizacion?.observaciones ?? '').split('\n').map((x) => x.trim()).filter(Boolean),
    fotos: fotos.filter((x): x is string => Boolean(x)),
    actividades: actividades.map((a) => ({
      n: a.orden, mueble: a.mueble, nombre: a.nombre, horasPlan: num(a.horasPlan), hecha: a.hecha,
      horasReales: a.horasReales == null ? null : num(a.horasReales), quien: quienEs(a.usuario), fecha: a.fechaHecha?.toISOString() ?? null,
      materiales: a.materiales.map((m) => {
        const x = mov.get(m.materialId) ?? { retirado: 0, devuelto: 0 };
        // Lo ya retirado que ninguna otra actividad tomó (p. ej. una salida que anotó el Administrador) se usa antes que el estante.
        const libre = Math.max(0, r2(x.retirado - x.devuelto - ((registrado.get(m.materialId) ?? 0) - num(m.cantidad))));
        return {
          materialId: m.materialId, nombre: m.material.nombre, unidad: m.material.unidadMedida, plan: num(m.plan),
          cantidad: m.cantidad == null ? null : num(m.cantidad), motivo: m.motivo, perdida: num(m.perdida), causa: m.causa, quien: quienEs(m.usuario), maximo: r2(num(m.material.stockFisico) + libre),
        };
      }),
    })),
    horas: { plan: r2(actividades.reduce((s, a) => s + num(a.horasPlan), 0)), reales: r2(actividades.reduce((s, a) => s + num(a.horasReales), 0)) },
    materiales: p.reservas.map((r) => {
      const m = mov.get(r.materialId) ?? { retirado: 0, devuelto: 0 };
      const neto = r2(m.retirado - m.devuelto);
      return {
        materialId: r.materialId, nombre: r.material.nombre, unidad: r.material.unidadMedida, plan: r2(num(r.cantidad)),
        retirado: m.retirado, devuelto: m.devuelto, perdidas: perdidoDe(p, r.materialId), enMano: enMano(p, r.materialId, mov),
        enEstante: r2(num(r.material.stockFisico)), adicional: neto > num(r.cantidad),
      };
    }),
    // La tela del pedido no se retira del estante: se ve con su estado, sus retazos y sus pérdidas.
    telas: [...telas.values()].map((t) => {
      const enc = p.encargos.filter((e) => e.materialId === t.materialId);
      return { ...t, llego: enc.length === 0 || enc.every((e) => e.estado === 'llego'), retazos: sumaMerma(t.materialId, 'retazo'), perdidas: sumaMerma(t.materialId, 'perdida'),
      };
    }),
    pausa: pausa ? { motivo: pausa.motivo, detalle: pausa.detalle, desde: pausa.desde.toISOString(), quien: quienEs(pausa.pausador) } : null,
    fotosFinales: p.fotos.length,
    puede: {
      iniciar: p.estado === 'Listo para producir',
      trabajar: p.estado === 'En producción',
      reanudar: p.estado === 'En pausa',
      terminar: p.estado === 'En producción' && todas,
    },
    motivosPausa: MOTIVOS_PAUSA, causasMaterial: CAUSAS_MATERIAL, motivosSinUso: MOTIVOS_SIN_USO,
  };
}

function exigirEstado(p: { estado: string; codigo: string }, estado: string, que: string) {
  if (p.estado !== estado) throw error(`La orden ${p.codigo} está «${p.estado}»: no se puede ${que}.`, 409);
}

async function avisoCliente(tx: Db, p: PedidoTaller, titulo: string, mensaje: string, tipo: 'pedido_avance' | 'pedido_terminado' = 'pedido_avance') {
  const a = await avisoAlCliente(tx, p.clienteId, { solicitudId: p.solicitudId, tipo, titulo, mensaje, enlace: `/cliente/pedidos?pedido=${p.codigo}` }, titulo, mensaje);
  await guardarAvisos(tx, a);
  return a;
}
async function avisoAdmin(tx: Db, codigo: string, tipo: string, titulo: string, mensaje: string, seccion = '') {
  await guardarAvisos(tx, await avisosAlTaller(tx, { tipo, titulo, mensaje, enlace: `/admin/pedidos/${codigo}${seccion}` }));
}

/** «Iniciar trabajo»: el pedido pasa a «En producción» y la OT guarda la hora. */
export async function iniciarTrabajo(codigo: string, q: Quien, correo: Correo) {
  const p = await cargar(prisma, codigo);
  exigirEstado(p, 'Listo para producir', 'iniciar');
  const avisos = await prisma.$transaction(async (tx) => {
    await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo: tipoDe(p) }, 'En producción', 'El taller empezó el trabajo', q);
    await tx.ordenTrabajo.update({ where: { id: p.ordenTrabajo!.id }, data: { estado: 'En proceso', fechaInicio: p.ordenTrabajo!.fechaInicio ?? new Date() } });
    return avisoCliente(tx, p, `Empezamos a trabajar en su pedido ${p.codigo}`, 'El taller ya empezó con su mueble. Puede ver el avance en Mis pedidos.');
  });
  await enviarCorreos(correo, avisos);
}

/** «Pausar» con motivo («Otro» exige escribirlo): el pedido queda «En pausa» y se avisa al Administrador. */
export async function pausarTrabajo(codigo: string, motivo: (typeof MOTIVOS_PAUSA)[number], detalle: string | undefined, q: Quien) {
  const p = await cargar(prisma, codigo);
  exigirEstado(p, 'En producción', 'pausar');
  const texto = detalle?.trim() || null;
  if (motivo === 'Otro' && !texto) throw error('Escriba por qué se pausa.', 400, { detalle: 'Escriba por qué se pausa.' });
  await prisma.$transaction(async (tx) => {
    await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo: tipoDe(p) }, 'En pausa', `Pausa del taller: ${motivo}${texto ? ` · ${texto}` : ''}`, q);
    await tx.ordenTrabajo.update({ where: { id: p.ordenTrabajo!.id }, data: { estado: 'Pausada' } });
    await tx.pausaOt.create({ data: { otId: p.ordenTrabajo!.id, motivo, detalle: texto, pausadaPor: q.usuarioId } });
    await avisoAdmin(tx, p.codigo, 'taller_pausa', `${p.codigo} en pausa`, `El taller pausó la orden: ${motivo}${texto ? ` · ${texto}` : ''}.`);
  });
}

/** «Reanudar»: vuelve a «En producción» y cierra la pausa. */
export async function reanudarTrabajo(codigo: string, q: Quien) {
  const p = await cargar(prisma, codigo);
  exigirEstado(p, 'En pausa', 'reanudar');
  await prisma.$transaction(async (tx) => {
    await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo: tipoDe(p) }, 'En producción', 'El taller reanudó el trabajo', q);
    await tx.ordenTrabajo.update({ where: { id: p.ordenTrabajo!.id }, data: { estado: 'En proceso' } });
    await tx.pausaOt.updateMany({ where: { otId: p.ordenTrabajo!.id, hasta: null }, data: { hasta: new Date(), reanudadaPor: q.usuarioId } });
  });
}

export interface UsoMaterial {
  materialId: number;
  /** Lo que se retira del estante para la actividad. */
  cantidad: number;
  motivo?: (typeof MOTIVOS_SIN_USO)[number];
  detalle?: string;
}

/**
 * Registra los materiales de una actividad, todos o ninguno. Del estante sale solo lo que falta: lo que ya estaba retirado y
 * ninguna actividad tomó se usa primero (así no se descuenta dos veces). Bajar una cantidad devuelve la diferencia al estante
 * (R.14), sin pasar de lo que de verdad tiene en la mano. La merma se anota al terminar (S.8); una pérdida anotada aquí antes
 * de S.8 se respeta: no se puede bajar la cantidad por debajo de ella.
 */
async function registrarUsos(tx: Prisma.TransactionClient, p: PedidoTaller, orden: number, usos: UsoMaterial[], q: Quien) {
  // Dos personas a la vez sobre la misma orden: de una en una.
  await tx.$queryRaw`SELECT id FROM orden_trabajo WHERE id = ${p.ordenTrabajo!.id} FOR UPDATE`;
  const { estado } = await tx.pedido.findUniqueOrThrow({ where: { id: p.id }, select: { estado: true } });
  exigirEstado({ estado, codigo: p.codigo }, 'En producción', 'registrar materiales');
  const act = await tx.otActividad.findUnique({ where: { otId_orden: { otId: p.ordenTrabajo!.id, orden } }, include: { materiales: { include: { material: true } } } });
  if (!act) throw error('No encontramos esa actividad.', 404);
  const adicionales: string[] = [];
  for (const u of usos) {
    const fila = act.materiales.find((x) => x.materialId === u.materialId);
    if (!fila) throw error('Ese material no es de esta actividad.', 409);
    const campo = `material.${u.materialId}`;
    const cantidad = r2(u.cantidad);
    const antes = fila.cantidad == null ? null : num(fila.cantidad);
    let motivo: string | null = null;
    if (cantidad === 0) {
      const detalle = u.detalle?.trim();
      if (!u.motivo || (u.motivo === 'Otro' && !detalle)) throw error(`Diga por qué no se usó ${fila.material.nombre}.`, 400, { [campo]: `Diga por qué no se usó ${fila.material.nombre}.` });
      motivo = u.motivo === 'Otro' ? `Otro: ${detalle}` : u.motivo;
    }
    // Pérdida anotada antes de la versión final (S.8): es parte de lo retirado, así que no se puede bajar de ella.
    const perdidaAntes = num(fila.perdida);
    const perdida = cantidad === 0 ? 0 : perdidaAntes;
    const causa = perdida > 0 ? fila.causa : null;
    if (perdida > cantidad) throw error(`De ${fila.material.nombre} ya se anotó que se perdió ${perdida}: no puede haber sacado menos.`, 400, { [campo]: `Mínimo ${perdida}.` });
    if (antes === cantidad && fila.motivo === motivo && perdida === perdidaAntes) continue;

    const otras = await tx.otActividadMaterial.aggregate({ _sum: { cantidad: true, perdida: true }, where: { materialId: u.materialId, id: { not: fila.id }, actividad: { otId: p.ordenTrabajo!.id } } });
    const mov = (await movimientosDe(tx, p.id)).get(u.materialId) ?? { retirado: 0, devuelto: 0 };
    const libre = Math.max(0, r2(mov.retirado - mov.devuelto - num(otras._sum.cantidad)));
    const retiro = r2(Math.max(0, cantidad - libre));
    if (retiro > 0) {
      const enEstante = r2(num((await tx.material.findUniqueOrThrow({ where: { id: u.materialId } })).stockFisico));
      if (retiro > enEstante) {
        const m = `De ${fila.material.nombre} solo quedan ${enEstante} ${fila.material.unidadMedida} en el estante. Si no alcanza, pause la orden por «Falta material».`;
        throw error(m, 409, { [campo]: m });
      }
      await corregirStockEn(tx, { materialId: u.materialId, sentido: 'sale', cantidad: retiro, motivo: RETIRO, pedidoId: p.id }, q);
    }
    const perdidoTotal = p.mermas.filter((x) => x.materialId === u.materialId && x.tipo === 'perdida').reduce((s, x) => s + num(x.cantidad), 0) + num(otras._sum.perdida) + perdida;
    const devuelve = antes == null ? 0 : r2(Math.max(0, Math.min(antes - cantidad, libre - cantidad, mov.retirado - mov.devuelto - perdidoTotal)));
    if (devuelve > 0) await corregirStockEn(tx, { materialId: u.materialId, sentido: 'entra', cantidad: devuelve, motivo: DEVOLUCION, pedidoId: p.id }, q);
    await tx.otActividadMaterial.update({ where: { id: fila.id }, data: { cantidad: new Prisma.Decimal(cantidad), motivo, perdida: new Prisma.Decimal(perdida), causa, registradoPor: q.usuarioId, fecha: new Date() } });
    await registrarBitacora(tx, {
      usuarioId: q.usuarioId, modulo: 'produccion', accion: 'material_actividad', entidad: 'ot_actividad_material', entidadId: fila.id, ip: q.ip,
      valorAnterior: { cantidad: antes, motivo: fila.motivo, perdida: perdidaAntes, causa: fila.causa }, valorNuevo: { pedido: p.codigo, actividad: act.nombre, material: fila.material.nombre, plan: num(fila.plan), cantidad, motivo, perdida, causa, retirado: retiro, devuelto: devuelve },
    });
    if (cantidad > num(fila.plan) && cantidad > (antes ?? 0)) adicionales.push(`${fila.material.nombre}: ${cantidad} ${fila.material.unidadMedida} (planificado ${num(fila.plan)})`);
  }
  if (adicionales.length) await avisoAdmin(tx, p.codigo, 'taller_consumo_adicional', `Consumo adicional en ${p.codigo}`, `En «${act.nombre}»: ${adicionales.join('; ')}.`);
  return adicionales.length > 0;
}

/** «Retirar los materiales» de una actividad antes de marcarla (o corregir lo registrado). */
export async function registrarMateriales(codigo: string, orden: number, usos: UsoMaterial[], q: Quien) {
  const p = await cargar(prisma, codigo);
  exigirEstado(p, 'En producción', 'registrar materiales');
  return { adicional: await prisma.$transaction((tx) => registrarUsos(tx, p, orden, usos, q), { timeout: 15_000 }) };
}

/**
 * Marcar una actividad hecha: con sus horas reales y todos sus materiales registrados (antes o en este mismo paso). También
 * desmarcarla para corregir: los materiales quedan como estaban, porque ya salieron del estante. Queda quién y cuándo.
 */
export async function marcarActividad(codigo: string, orden: number, m: { hecha: boolean; horas?: number; materiales?: UsoMaterial[] }, q: Quien) {
  const p = await cargar(prisma, codigo);
  exigirEstado(p, 'En producción', 'marcar actividades');
  const a = p.ordenTrabajo!.actividades.find((x) => x.orden === orden);
  if (!a) throw error('No encontramos esa actividad.', 404);
  if (m.hecha && !(m.horas != null && m.horas > 0)) throw error('Anote las horas reales de la actividad.', 400, { horas: 'Anote las horas reales.' });
  return prisma.$transaction(async (tx) => {
    const adicional = m.hecha && m.materiales?.length ? await registrarUsos(tx, p, orden, m.materiales, q) : false;
    if (m.hecha) {
      const faltan = await tx.otActividadMaterial.count({ where: { actividadId: a.id, cantidad: null } });
      if (faltan) throw error(`Falta registrar ${faltan} ${faltan === 1 ? 'material' : 'materiales'} de esta actividad.`, 409, { materiales: 'Registre los materiales de la actividad.' });
    }
    await tx.otActividad.update({
      where: { id: a.id },
      data: m.hecha ? { hecha: true, horasReales: new Prisma.Decimal(r2(m.horas!)), fechaHecha: new Date(), hechaPor: q.usuarioId } : { hecha: false, horasReales: null, fechaHecha: null, hechaPor: null },
    });
    await registrarBitacora(tx, {
      usuarioId: q.usuarioId, modulo: 'produccion', accion: m.hecha ? 'actividad_hecha' : 'actividad_desmarcada', entidad: 'ot_actividad', entidadId: a.id, ip: q.ip,
      valorAnterior: { hecha: a.hecha, horas: a.horasReales == null ? null : num(a.horasReales) }, valorNuevo: { pedido: p.codigo, actividad: a.nombre, hecha: m.hecha, horas: m.hecha ? r2(m.horas!) : null },
    });
    return { adicional };
  }, { timeout: 15_000 });
}

// ---------------------------------------------------------------- T3 · Terminar

/** Un movimiento de stock dentro de una transacción (el sobrante al terminar): nunca deja el estante negativo. */
async function devolverEnTx(tx: Db, materialId: number, cantidad: number, pedidoId: number, q: Quien) {
  const m = await tx.material.findUniqueOrThrow({ where: { id: materialId } });
  const r = aplicarMovimiento(num(m.stockFisico), cantidad);
  if ('error' in r) throw error(r.error, 400);
  await tx.material.update({ where: { id: m.id }, data: { stockFisico: new Prisma.Decimal(r.saldo) } });
  await tx.movimientoInventario.create({ data: { materialId: m.id, tipo: 'entrada', motivo: DEVOLUCION, detalle: 'Sobrante al terminar la orden', cantidad: new Prisma.Decimal(r2(cantidad)), saldo: new Prisma.Decimal(r.saldo), pedidoId, usuarioId: q.usuarioId } });
}

/** Lo que pasó al terminar con un material de stock (S.8). Lo que no se indica, se usó todo. */
export interface FinMaterial { materialId: number; entero?: number; perdida?: number; causa?: string; detalle?: string }

/**
 * «Confirmar y marcar terminado» (S.8): exige todas las actividades hechas y al menos 1 foto final. Por defecto todo se
 * usó; solo si algo sobró o se arruinó se indica (botones opcionales «Sobró» y «Se arruinó»):
 *  - **sobró** → vuelve al estante (devolución, S.8); **merma** → pérdida con causa («Otra» lleva la razón escrita).
 *    Sacó = en el mueble + sobró + merma. La tela no se registra (S.8).
 * Las reservas se liberan, la OT termina y el pedido pasa a «Terminado». Avisa al Administrador (y de las pérdidas) y al cliente.
 */
export async function terminarTrabajo(codigo: string, fin: { materiales: FinMaterial[] }, fotos: ArchivoSubido[], q: Quien, deps: { almacen: AlmacenArchivos; correo: Correo }) {
  const p = await cargar(prisma, codigo);
  exigirEstado(p, 'En producción', 'terminar');
  const pendientes = p.ordenTrabajo!.actividades.filter((a) => !a.hecha);
  if (pendientes.length) throw error(`Faltan ${pendientes.length} ${pendientes.length === 1 ? 'actividad' : 'actividades'} por marcar.`, 409);
  // Red de seguridad: las actividades marcadas antes de R.13 pueden tener materiales sin registrar.
  const sinRegistrar = p.ordenTrabajo!.actividades.filter((a) => a.materiales.some((m) => m.cantidad == null));
  if (sinRegistrar.length) throw error(`Falta registrar los materiales de: ${sinRegistrar.map((a) => a.nombre).join(', ')}.`, 409, { materiales: 'Registre los materiales de cada actividad.' });
  if (!fotos.length) throw error('Tome al menos una foto final del mueble.', 400, { fotos: 'Tome al menos una foto.' });
  for (const f of fotos) {
    if (formatoDe(f.mimetype)?.tipo !== 'foto' || f.size > LIMITE_BYTES.foto || !(await firmaValida(f))) throw error(`«${f.originalname}» no es una foto válida (JPG, PNG, WEBP o HEIC).`, 400, { fotos: 'Suba fotos válidas.' });
  }
  const mov = await movimientosDe(prisma, p.id);
  const errores: Record<string, string> = {};
  const causaOk = (c?: string) => (CAUSAS_MATERIAL as readonly string[]).includes(c ?? '');
  const materiales = fin.materiales.map((x) => ({ ...x, entero: r2(x.entero ?? 0), perdida: r2(x.perdida ?? 0) })).filter((x) => x.entero + x.perdida > 0);
  for (const x of materiales) {
    const r = p.reservas.find((y) => y.materialId === x.materialId);
    const campo = `material.${x.materialId}`;
    if (!r) { errores[campo] = 'Ese material no es de este pedido.'; continue; }
    const mano = enMano(p, x.materialId, mov);
    if (x.entero < 0 || x.perdida < 0) errores[campo] = 'No puede ser negativo.';
    else if (r2(x.entero + x.perdida) > mano + 0.005) errores[campo] = `De ${r.material.nombre} tiene ${mano} ${r.material.unidadMedida}: entre lo que sobró y lo que se arruinó no puede pasar de eso.`;
    else if (x.perdida > 0 && !causaOk(x.causa)) errores[campo] = `Elija por qué hubo merma de ${r.material.nombre}.`;
    else if (x.perdida > 0 && x.causa === 'Otra' && !x.detalle?.trim()) errores[campo] = `Escriba la razón de la merma de ${r.material.nombre}.`;
  }
  if (Object.keys(errores).length) throw error('Revise lo que sobró o se arruinó.', 400, errores);

  const rutas = await Promise.all(fotos.map((f) => deps.almacen.guardar(f, `pedidos/${p.codigo}/final`)));
  try {
    const avisos = await prisma.$transaction(async (tx) => {
      const perdidas: string[] = [];
      const merma = (materialId: number, tipo: 'perdida', cantidad: number, causa: string) =>
        tx.mermaPedido.create({ data: { pedidoId: p.id, materialId, tipo, causa, cantidad: new Prisma.Decimal(cantidad), usuarioId: q.usuarioId } });
      for (const x of materiales) {
        const r = p.reservas.find((y) => y.materialId === x.materialId)!;
        if (x.entero > 0) await devolverEnTx(tx, x.materialId, x.entero, p.id, q);
        if (x.perdida > 0) {
          // «Otra» guarda la razón escrita (S.8), como el motivo «Otro: …» de las actividades.
          const causa = x.causa === 'Otra' ? `Otra: ${x.detalle!.trim()}` : x.causa!;
          await merma(x.materialId, 'perdida', x.perdida, causa);
          perdidas.push(`${x.perdida} ${r.material.unidadMedida} de ${r.material.nombre} (${causa.replace(/^Otra: /, '').toLowerCase()})`);
        }
      }
      if (perdidas.length) await avisoAdmin(tx, p.codigo, 'taller_perdida', `Pérdida de material en ${p.codigo}`, `Al terminar se anotó que se arruinó: ${perdidas.join(', ')}.`, '#produccion');
      // Lo reservado que no se retiró se libera: vuelve a estar disponible para otros pedidos.
      await tx.reservaMaterial.updateMany({ where: { pedidoId: p.id, activa: true }, data: { activa: false } });
      await tx.fotoPedido.createMany({ data: rutas.map((ruta, i) => ({ pedidoId: p.id, tipo: 'final', ruta, mime: fotos[i]!.mimetype, usuarioId: q.usuarioId })) });
      await tx.ordenTrabajo.update({ where: { id: p.ordenTrabajo!.id }, data: { estado: 'Terminada', fechaFin: new Date() } });
      await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: p.estado, tipo: tipoDe(p) }, 'Terminado', 'El taller terminó el trabajo', q);
      const horas = r2(p.ordenTrabajo!.actividades.reduce((s, a) => s + num(a.horasReales), 0));
      await registrarBitacora(tx, {
        usuarioId: q.usuarioId, modulo: 'produccion', accion: 'orden_terminada', entidad: 'orden_trabajo', entidadId: p.ordenTrabajo!.id, ip: q.ip,
        valorNuevo: { pedido: p.codigo, horasReales: horas, materiales, fotos: rutas.length },
      });
      await avisoAdmin(tx, p.codigo, 'taller_terminado', `${p.codigo} terminado`, `El taller terminó ${p.descripcion} (${horas} h reales). Ya está para despacho.`);
      const tipo = tipoDe(p);
      if (tipo.delivery) return avisoCliente(tx, p, `Su pedido ${p.codigo} está terminado`, 'Terminamos su mueble. Le avisaremos la fecha y la hora de la entrega para que la confirme.', 'pedido_terminado');
      // Sin delivery (decisiones AP): queda listo para retirar, sin turno; el aviso dice dónde y en qué horario.
      await cambiarEstadoPedido(tx, { id: p.id, codigo: p.codigo, estado: 'Terminado', tipo }, 'Listo para retiro', 'Se retira en el taller', q);
      const t = await tallerParaCliente(tx);
      return avisoCliente(tx, p, `Su pedido ${p.codigo} está listo para retirar`, `Terminamos su mueble. Puede retirarlo en el taller (${t.direccion}) en el horario de atención: ${t.horario}.`, 'pedido_terminado');
    });
    await enviarCorreos(deps.correo, avisos as Aviso[]);
  } catch (e) {
    await Promise.all(rutas.map((r) => deps.almacen.eliminar(r).catch(() => undefined)));
    throw e;
  }
}
