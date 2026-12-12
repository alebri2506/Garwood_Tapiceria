// A1 Panel de hoy (decisiones C.7): panel OPERACIONAL, solo lo que pasa hoy para decidir ahora. No guarda nada: lee
// lo que ya registran la agenda, el conductor, el taller, el inventario y los pagos (una sola fuente de verdad).
// Los textos los arma la pantalla; aquí van los datos.
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { hoyNegocio, leerFecha } from '../../comercial/domain/calendario.js';
import { enNY, instanteNY } from '../../comercial/domain/agenda.js';
import { etapaDe } from '../../comercial/domain/etapa.js';
import { parametroNumero } from '../../../shared/infrastructure/parametros.js';
import { situacionMateriales } from '../../almacen/application/situacion.js';
import { disponible } from '../../almacen/domain/inventario.js';
import { r2 } from '../domain/periodos.js';

const num = (v: unknown) => (v == null ? 0 : Number(v));
const DIA_MS = 86_400_000;
const nombreCliente = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();
const CLIENTE = { select: { tipoPersona: true, razonSocial: true, nombres: true, apellidos: true } } as const;
const suma = (h: string, min: number) => { const [a, b] = h.split(':').map(Number); const t = a! * 60 + b! + min; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

const EN_TRABAJO = ['Listo para producir', 'En producción', 'En pausa'];
/**
 * Decisiones S: no hay fecha para terminar ni «atrasado». Solo se resalta el pedido que lleva más de `pedido.plazo_dias`
 * listo sin empezar o en producción (la misma señal de A6, con `etapaDe`). No avisa al cliente.
 */
const CON_SENAL = ['Listo para producir', 'En producción'];

export async function panelHoy(ahora = new Date(), db: Db = prisma) {
  const hoy = hoyNegocio(ahora);
  const hora = enNY(ahora).hora;
  const fechaHoy = leerFecha(hoy)!;
  // De la medianoche de hoy a la de mañana en Nueva Jersey (con el cambio de horario, el día puede tener 23 o 25 horas).
  const enHoy = { gte: instanteNY(hoy), lt: instanteNY(new Date(fechaHoy.getTime() + DIA_MS).toISOString().slice(0, 10)) };

  const [citas, recojos, salidas, pagosHoy, solicitudesHoy, sinResponder, enTrabajo, terminadosHoy, enSuEtapa, esperandoMaterial, terminados, porConfirmar, materiales, plazoDias] = await Promise.all([
    db.cita.findMany({
      where: { fechaHora: enHoy, estado: { notIn: ['Cancelada', 'Reprogramada'] } },
      include: { solicitud: { select: { codigo: true, cliente: CLIENTE, muebles: { select: { cantidad: true, tipoMueble: { select: { nombre: true } } }, orderBy: { orden: 'asc' } } } }, direccion: { select: { direccion: true } } },
      orderBy: { fechaHora: 'asc' },
    }),
    db.recojo.findMany({
      where: { fecha: fechaHoy, estado: { not: 'Cancelado' } },
      include: { pedido: { select: { codigo: true, descripcion: true, cliente: CLIENTE } } },
      orderBy: { hora: 'asc' },
    }),
    db.salida.findMany({
      where: { fecha: fechaHoy, estado: { not: 'Cancelada' } },
      include: {
        conductor: { select: { nombre: true } },
        pedidos: { where: { estado: { not: 'Quitado' } }, orderBy: { orden: 'asc' }, include: { pedido: { select: { codigo: true, descripcion: true, cliente: CLIENTE } } } },
      },
      orderBy: { horario: 'asc' },
    }),
    db.pago.findMany({ where: { fecha: enHoy, estado: 'Confirmado' }, select: { monto: true, origen: true } }),
    db.solicitud.count({ where: { fechaSolicitud: enHoy } }),
    db.solicitud.findMany({ where: { estado: 'Nueva' }, select: { fechaSolicitud: true }, orderBy: { fechaSolicitud: 'asc' } }),
    db.pedido.count({ where: { estado: { in: EN_TRABAJO } } }),
    db.historialEstadoPedido.findMany({ where: { estadoNuevo: 'Terminado', fecha: enHoy }, select: { pedidoId: true }, distinct: ['pedidoId'] }),
    db.pedido.findMany({
      where: { estado: { in: CON_SENAL } },
      select: {
        codigo: true, descripcion: true, estado: true, fechaCreacion: true, cliente: CLIENTE,
        historial: { orderBy: [{ fecha: 'asc' }, { id: 'asc' }], select: { estadoNuevo: true, fecha: true } },
        ordenTrabajo: { select: { fechaInicio: true } },
      },
    }),
    db.pedido.findMany({
      where: { estado: 'Esperando material' },
      select: { codigo: true, descripcion: true, reservas: { where: { activa: true }, select: { material: { select: { nombre: true } } } }, encargos: { where: { estado: { not: 'llego' } }, select: { material: { select: { nombre: true } } } } },
      orderBy: { fechaCreacion: 'asc' },
    }),
    // Terminados con delivery que todavía no están en una salida activa: hay que asignarles una.
    db.pedido.findMany({
      where: { estado: 'Terminado', solicitud: { traslado: 'delivery' }, salidas: { none: { estado: 'Asignado', salida: { estado: { in: ['Programada', 'En ruta'] } } } } },
      select: { codigo: true, descripcion: true, historial: { where: { estadoNuevo: 'Terminado' }, select: { fecha: true }, orderBy: { fecha: 'desc' }, take: 1 } },
    }),
    db.pago.findMany({
      where: { estado: 'Por confirmar' },
      include: { pedido: { select: { codigo: true, cliente: CLIENTE } }, cotizacion: { select: { solicitud: { select: { codigo: true, cliente: CLIENTE } } } } },
      orderBy: { fecha: 'asc' },
    }),
    situacionMateriales(db),
    parametroNumero(db, 'pedido.plazo_dias'),
  ]);

  const largos = enSuEtapa
    .map((p) => ({ p, etapa: etapaDe(p, hoy, plazoDias) }))
    .filter(({ etapa }) => etapa.largo)
    .sort((a, b) => b.etapa.dias - a.etapa.dias)
    .map(({ p, etapa }) => ({ pedido: p.codigo, mueble: p.descripcion, estado: p.estado, cliente: nombreCliente(p.cliente), dias: etapa.dias }));

  // Recojos: «sin hacer» si su franja ya terminó y sigue programado.
  const recojosVista = recojos.map((r) => {
    const fin = r.hora ? suma(r.hora, r.duracionMin) : null;
    return {
      pedido: r.pedido.codigo, cliente: nombreCliente(r.pedido.cliente), mueble: r.pedido.descripcion,
      hora: r.hora, fin, estado: r.estado,
      vencido: r.estado === 'Programado' && fin != null && fin <= hora,
    };
  });

  const paradas = salidas.flatMap((s) => s.pedidos);
  const terminadosSinSalida = terminados
    .map((p) => ({ pedido: p.codigo, mueble: p.descripcion, dias: p.historial[0] ? Math.max(0, Math.floor((ahora.getTime() - p.historial[0].fecha.getTime()) / DIA_MS)) : 0 }))
    .sort((a, b) => b.dias - a.dias);

  const material = materiales
    .map((m) => ({ m, libre: disponible(m) }))
    .filter(({ m, libre }) => libre < m.minimo)
    .map(({ m, libre }) => ({
      nombre: m.material.nombre, unidad: m.material.unidadMedida,
      hay: m.fisico, reservado: m.reservado, libre,
      pedidos: m.reservas.map((r) => r.pedido),
      llegaEl: m.llegaEl, porLlegar: m.porLlegar,
      falta: libre < 0,
    }))
    .sort((a, b) => Number(b.falta) - Number(a.falta) || a.libre - b.libre);

  const cobrado = r2(pagosHoy.reduce((t, p) => t + num(p.monto), 0));
  const proxima = citas.find((c) => c.estado === 'Programada' && enNY(c.fechaHora).hora >= hora);

  return {
    ahora: { fecha: hoy, hora },
    dia: {
      citas: { total: citas.length, atendidas: citas.filter((c) => c.estado === 'Atendida').length, proxima: proxima ? enNY(proxima.fechaHora).hora : null },
      recojos: { total: recojosVista.length, hechos: recojosVista.filter((r) => r.estado === 'Realizado').length, vencidos: recojosVista.filter((r) => r.vencido).length },
      entregas: { total: paradas.length, hechas: paradas.filter((p) => p.estado === 'Entregado').length, fallidas: paradas.filter((p) => p.estado === 'No entregado').length },
      cobrado: { monto: cobrado, pagos: pagosHoy.length, pasarela: r2(pagosHoy.filter((p) => p.origen === 'pasarela').reduce((t, p) => t + num(p.monto), 0)) },
      solicitudes: { nuevasHoy: solicitudesHoy, sinResponder: sinResponder.length, masAntigua: sinResponder[0]?.fechaSolicitud.toISOString() ?? null },
    },
    agenda: citas.map((c) => ({
      hora: enNY(c.fechaHora).hora, tipo: c.tipo, estado: c.estado, solicitud: c.solicitud.codigo,
      cliente: nombreCliente(c.solicitud.cliente),
      muebles: c.solicitud.muebles.map((m) => (m.cantidad > 1 ? `${m.cantidad} × ${m.tipoMueble.nombre}` : m.tipoMueble.nombre)),
      direccion: c.tipo === 'domicilio' ? c.direccion?.direccion ?? null : null,
      reprogramaciones: c.reprogramaciones,
    })),
    salidas: salidas.map((s) => ({
      codigo: s.codigo, horario: s.horario, estado: s.estado, conductor: s.conductor.nombre, iniciadaEn: s.iniciadaEn?.toISOString() ?? null,
      paradas: s.pedidos.map((p) => ({
        pedido: p.pedido.codigo, cliente: nombreCliente(p.pedido.cliente), mueble: p.pedido.descripcion,
        estado: p.estado, hora: p.registradoEn ? enNY(p.registradoEn).hora : null, incidencia: p.incidencia,
      })),
    })),
    recojos: recojosVista,
    taller: {
      enTrabajo, terminadosHoy: terminadosHoy.length,
      // Llevan más de `pedido.plazo_dias` listos sin empezar o en producción (de más a menos días).
      largos, plazoDias,
      esperandoMaterial: esperandoMaterial.map((p) => ({
        pedido: p.codigo, mueble: p.descripcion,
        materiales: [...new Set([...p.encargos, ...p.reservas].map((x) => x.material.nombre))],
      })),
      sinSalida: terminadosSinSalida,
    },
    material,
    porConfirmar: porConfirmar.map((p) => ({
      pedido: p.pedido?.codigo ?? p.cotizacion.solicitud.codigo ?? '',
      cliente: nombreCliente(p.pedido?.cliente ?? p.cotizacion.solicitud.cliente),
      monto: num(p.monto), concepto: p.concepto, metodo: p.metodo, fecha: p.fecha.toISOString(),
    })),
  };
}
export type PanelHoy = Awaited<ReturnType<typeof panelHoy>>;
