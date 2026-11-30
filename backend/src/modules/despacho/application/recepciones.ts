// A18 Taller: recepciones (CU-D05 en el taller · decisiones U). Lista de los muebles que esperan entrar al taller y lo que
// se sabe de cada uno (recogido por el conductor con piezas y fotos, se lo llevó el Administrador en la visita, lo trae el
// cliente, recojo agendado o fallido) y los recibidos con una observación, que esperan hablar con el cliente.
// Recibir y continuar están en comercial/application/pedidosAdmin.ts (mueven el pedido con la máquina de estados).
import { prisma } from '../../../shared/infrastructure/prisma.js';
import { parametroNumero } from '../../../shared/infrastructure/parametros.js';
import type { AlmacenArchivos } from '../../../shared/infrastructure/archivos.js';
import { hoyNegocio } from '../../comercial/domain/calendario.js';
import { enNY } from '../../comercial/domain/agenda.js';
import { tipoDePedido } from '../../comercial/domain/pedido.js';
import { SERVICIOS } from '../../comercial/domain/solicitud.js';
import { materialesDelPedido } from '../../comercial/application/materialesPedido.js';
import { piezasRegistradas, piezasSugeridas } from '../../comercial/application/piezasMueble.js';

const SEGUNDOS_ENLACE = 15 * 60;
const nombreCliente = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();
const quienEs = (u: { nombre: string | null; nombreUsuario: string } | null | undefined) => (u ? u.nombre ?? u.nombreUsuario : null);
const nombreServicio = (codigo: string) => SERVICIOS.find((x) => x.codigo === codigo)?.nombre.replace(' (desde una foto)', '') ?? codigo;
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
/** «sáb 28 nov» (las fechas del recojo son días sin hora). */
const dia = (d: Date | string) => new Date(typeof d === 'string' ? `${d}T12:00:00Z` : d).toLocaleDateString('es-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Cómo está cada mueble respecto del taller. Los tres primeros se pueden recibir ya. */
export type Situacion = 'recogido' | 'en_visita' | 'lo_trae' | 'detenido' | 'agendado' | 'fallido' | 'sin_recojo';
const ORDEN: Situacion[] = ['recogido', 'en_visita', 'lo_trae', 'detenido', 'fallido', 'agendado', 'sin_recojo'];

export async function listarRecepciones(almacen: AlmacenArchivos) {
  const hoy = hoyNegocio();
  const [pedidos, fotosMinimas] = await Promise.all([
    prisma.pedido.findMany({
      where: { estado: 'Esperando mueble' },
      orderBy: { id: 'asc' },
      include: {
        cliente: { select: { tipoPersona: true, razonSocial: true, nombres: true, apellidos: true, telefono: true } },
        solicitud: { select: { traslado: true, muebles: { orderBy: { orden: 'asc' }, select: { servicio: true, cantidad: true, tipoMueble: { select: { nombre: true } } } } } },
        cotizacion: { select: { codigo: true } },
        recojo: { include: { conductor: { select: { nombre: true, nombreUsuario: true } }, registrador: { select: { nombre: true, nombreUsuario: true } } } },
        fotos: { where: { tipo: 'recojo' }, orderBy: { id: 'asc' }, select: { ruta: true } },
      },
    }),
    parametroNumero(prisma, 'recepcion.fotos_minimas'),
  ]);

  const filas = await Promise.all(pedidos
    .filter((p) => tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado).conMueble)
    .map(async (p) => {
      const tipo = tipoDePedido(p.solicitud.muebles.map((m) => m.servicio), p.solicitud.traslado);
      const r = p.recojo && p.recojo.estado !== 'Cancelado' ? p.recojo : null;
      let situacion: Situacion;
      let texto: string;
      if (p.fechaRecepcion) { situacion = 'detenido'; texto = `Recibido el ${dia(enNY(p.fechaRecepcion).fecha)} con una observación: hable con el cliente.`; }
      else if (r?.tipo === 'en_visita') { situacion = 'en_visita'; texto = `Se lo llevó ${quienEs(r.registrador) ?? 'el Administrador'} en la visita.`; }
      else if (r?.estado === 'Realizado') {
        situacion = 'recogido';
        texto = r.realizadoEn ? `Lo recogió ${quienEs(r.conductor) ?? 'el conductor'} ${iso(r.fecha) === hoy ? 'hoy' : `el ${dia(r.fecha!)}`} a las ${enNY(r.realizadoEn).hora}.` : 'El recojo figura como hecho.';
      } else if (r?.estado === 'Fallido') { situacion = 'fallido'; texto = `Recojo no realizado: ${(r.incidencia ?? '').toLowerCase()}${r.detalle ? ` (${r.detalle})` : ''}. Hay que acordar otra fecha.`; }
      else if (r) { situacion = 'agendado'; texto = `Recojo agendado ${iso(r.fecha) === hoy ? 'para hoy' : `el ${r.fecha ? dia(r.fecha) : ''}`} a las ${r.hora}.`; }
      else if (!tipo.delivery) { situacion = 'lo_trae'; texto = 'El cliente lo trae al taller (sin hora fija).'; }
      else { situacion = 'sin_recojo'; texto = 'Falta agendar el recojo.'; }
      return {
        codigo: p.codigo, descripcion: p.descripcion, cliente: nombreCliente(p.cliente), telefono: p.cliente.telefono,
        cotizacion: p.cotizacion?.codigo ?? null,
        trabajo: p.solicitud.muebles.map((m) => `${m.cantidad > 1 ? `${m.cantidad} × ` : ''}${m.tipoMueble.nombre} · ${nombreServicio(m.servicio)}`),
        situacion, texto,
        sePuedeRecibir: ['recogido', 'en_visita', 'lo_trae'].includes(situacion),
        // Lo que contó el conductor al recoger: se sugiere como número de piezas.
        recojo: r && r.tipo === 'agendado' && r.estado === 'Realizado' ? {
          piezas: r.piezas, quien: quienEs(r.conductor),
          fotos: (await Promise.all(p.fotos.map((f) => almacen.urlTemporal(f.ruta, SEGUNDOS_ENLACE).catch(() => null)))).filter((x): x is string => Boolean(x)),
        } : null,
        detenido: p.fechaRecepcion ? { piezas: p.piezas, observacion: p.observacionRecepcion ?? '', lista: await piezasRegistradas(prisma, p.id, 'recepcion') } : null,
        // Lista para marcar al recibir (decisiones V): la que registró el conductor al recoger o, si no, la sugerida.
        // Con la lista del repartidor, en el taller solo se mira (decisiones AB): no se marca, ni se cambia, ni se agrega.
        ...await (async () => {
          const delRecojo = await piezasRegistradas(prisma, p.id, 'recojo');
          return { lista: delRecojo ?? (await piezasSugeridas(prisma, p.id)), listaDelRecojo: delRecojo != null };
        })(),
        // Qué pasará al recibirlo: con materiales completos, «Listo para producir»; si no, «Esperando material».
        materiales: ['recogido', 'en_visita', 'lo_trae', 'detenido'].includes(situacion) ? await (async () => {
          const m = await materialesDelPedido(prisma, p.id);
          return { completo: m.completo, faltan: m.lineas.filter((l) => !l.ok).map((l) => l.nombre) };
        })() : null,
      };
    }));
  filas.sort((a, b) => ORDEN.indexOf(a.situacion) - ORDEN.indexOf(b.situacion));
  return { fotosMinimas, pedidos: filas };
}
