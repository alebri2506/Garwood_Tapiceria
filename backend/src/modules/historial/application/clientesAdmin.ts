// A17 Clientes del Administrador (CU-H01 Registrar · H02 Actualizar o desactivar · decisiones AZ).
// La vista POR PERSONA: se arma sola con lo que ya registraron los otros módulos (solicitudes, pedidos, pagos).
// RG-08: aquí no hay costos internos, solo lo que el cliente pagó y debe.
import { Prisma } from '@prisma/client';
import { env } from '../../../config/env.js';
import { prisma } from '../../../shared/infrastructure/prisma.js';
import { parametroNumero } from '../../../shared/infrastructure/parametros.js';
import { registrarBitacora } from '../../../shared/infrastructure/bitacora.js';
import { enviarCorreos } from '../../../shared/infrastructure/avisos.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { cuenta } from '../../comercial/application/pagos.js';
import { esDuplicado, registrarClienteNuevo } from '../../comercial/application/solicitudesAdmin.js';
import { adelantoSugeridoPct } from '../../comercial/domain/cotizacion.js';
import { ciudadDe } from './direccionesPerfil.js';

/** Un pedido está «en curso» hasta que se cierra o se cancela. */
const TERMINADO = ['Cerrado', 'Cancelado'];
/** Solicitudes que todavía esperan algo (sin pedido): las vencidas o descartadas ya no se muestran. */
const SOLICITUD_ABIERTA = ['Nueva', 'En espera de cita', 'En atención', 'Atendida', 'Cotizada'];

const num = (d: Prisma.Decimal | null | undefined) => (d == null ? 0 : Number(d));
const r2 = (n: number) => Math.round(n * 100) / 100;
const nombreDe = (c: { tipoPersona: string; razonSocial: string | null; nombres: string; apellidos: string }) =>
  c.tipoPersona === 'empresa' && c.razonSocial ? c.razonSocial : `${c.nombres} ${c.apellidos}`.trim();

const incluirPedidos = {
  pedidos: {
    orderBy: { fechaCreacion: 'desc' },
    include: {
      cotizacion: { select: { total: true, adelanto: true } },
      pagos: { where: { estado: { in: ['Confirmado', 'Por confirmar'] } }, orderBy: { fecha: 'desc' } },
      historial: { where: { estadoNuevo: { in: TERMINADO } }, orderBy: { fecha: 'desc' }, take: 1 },
    },
  },
} satisfies Prisma.ClienteInclude;
type PedidoConCuenta = Prisma.PedidoGetPayload<{ include: (typeof incluirPedidos)['pedidos']['include'] }>;

/** Total, pagado (confirmado), por confirmar y saldo de todos sus pedidos no cancelados. */
function cuentaCliente(pedidos: PedidoConCuenta[]) {
  const vivos = pedidos.filter((p) => p.estado !== 'Cancelado');
  const cs = vivos.map((p) => cuenta(num(p.cotizacion?.total), num(p.cotizacion?.adelanto), p.pagos));
  const suma = (k: 'total' | 'pagado' | 'porConfirmar' | 'saldo') => r2(cs.reduce((a, c) => a + c[k], 0));
  return { total: suma('total'), pagado: suma('pagado'), porConfirmar: suma('porConfirmar'), saldo: suma('saldo') };
}

const ultimoTerminado = (pedidos: PedidoConCuenta[]) => {
  const p = pedidos.find((x) => x.estado === 'Cerrado');
  return p ? { codigo: p.codigo, mueble: p.descripcion, fecha: (p.historial[0]?.fecha ?? p.fechaCreacion).toISOString() } : null;
};

/** El motivo de la última desactivación (queda en la bitácora: la tabla cliente no tiene ese campo). */
async function motivosInactivos(ids: number[]) {
  if (!ids.length) return new Map<number, string>();
  const filas = await prisma.bitacora.findMany({
    where: { accion: 'cliente_desactivado', entidad: 'cliente', entidadId: { in: ids } }, orderBy: { fecha: 'desc' },
  });
  const m = new Map<number, string>();
  for (const f of filas) {
    if (f.entidadId != null && !m.has(f.entidadId)) m.set(f.entidadId, String((f.valorNuevo as { motivo?: string } | null)?.motivo ?? ''));
  }
  return m;
}

/** A17 · la tabla: todos los clientes (activos e inactivos) con lo que se compara de un vistazo. */
export async function listaClientes() {
  const clientes = await prisma.cliente.findMany({ include: incluirPedidos, orderBy: { fechaRegistro: 'desc' } });
  const motivos = await motivosInactivos(clientes.filter((c) => !c.activo).map((c) => c.id));
  return clientes.map((c) => ({
    id: c.id, nombre: nombreDe(c), email: c.email, telefono: c.telefono, activo: c.activo,
    motivoInactivo: c.activo ? null : motivos.get(c.id) || null,
    desde: c.fechaRegistro.toISOString(),
    enCurso: c.pedidos.filter((p) => !TERMINADO.includes(p.estado)).length,
    ultimo: ultimoTerminado(c.pedidos),
    ...cuentaCliente(c.pedidos),
  }));
}

/** A17 · el expediente de un cliente (panel lateral). */
export async function expedienteCliente(id: number) {
  const c = await prisma.cliente.findUnique({
    where: { id },
    include: {
      ...incluirPedidos,
      usuario: { select: { id: true } },
      direcciones: { where: { activo: true, guardada: true }, orderBy: [{ esPrincipal: 'desc' }, { fechaCreacion: 'asc' }] },
      solicitudes: { where: { estado: { in: SOLICITUD_ABIERTA }, pedidos: { none: {} } }, orderBy: { fechaSolicitud: 'desc' } },
    },
  });
  if (!c) throw new ReglaNegocioError('Ese cliente no existe.', 404);
  const [motivos, sinHistorial, conHistorial] = await Promise.all([
    motivosInactivos(c.activo ? [] : [c.id]),
    parametroNumero(prisma, 'pago.adelanto_sin_historial_pct'),
    parametroNumero(prisma, 'pago.adelanto_con_historial_pct'),
  ]);
  const cerrados = c.pedidos.filter((p) => p.estado === 'Cerrado');
  return {
    id: c.id, nombre: nombreDe(c), tipoPersona: c.tipoPersona as 'persona' | 'empresa',
    nombres: c.nombres, apellidos: c.apellidos, razonSocial: c.razonSocial,
    email: c.email, telefono: c.telefono, tieneCuenta: Boolean(c.usuario),
    canal: c.canalRegistro as 'web' | 'local' | 'telefono', desde: c.fechaRegistro.toISOString(),
    activo: c.activo, motivoInactivo: c.activo ? null : motivos.get(c.id) || null,
    direcciones: c.direcciones.map((d) => ({ id: d.id, texto: d.direccion, etiqueta: d.etiqueta, principal: d.esPrincipal })),
    solicitudes: c.solicitudes.map((s) => ({ codigo: s.codigo ?? `#${s.id}`, estado: s.estado })),
    enCurso: c.pedidos.filter((p) => !TERMINADO.includes(p.estado)).map((p) => ({ codigo: p.codigo, mueble: p.descripcion, estado: p.estado })),
    terminados: cerrados.map((p) => ({ codigo: p.codigo, mueble: p.descripcion, fecha: (p.historial[0]?.fecha ?? p.fechaCreacion).toISOString() })),
    cuenta: cuentaCliente(c.pedidos),
    movimientos: c.pedidos.flatMap((p) => p.pagos.map((x) => ({
      id: x.id, pedido: p.codigo, concepto: x.concepto, metodo: x.metodo, origen: x.origen,
      monto: num(x.monto), estado: x.estado as 'Confirmado' | 'Por confirmar', fecha: (x.fechaRevision ?? x.fecha).toISOString(),
    }))).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    // CU-C11: lo que sugerirá su próxima cotización (se lee de Parámetros, RG-04).
    adelantoSugeridoPct: adelantoSugeridoPct(cerrados.length, { sinHistorial, conHistorial }),
    pedidosCerrados: cerrados.length,
  };
}

const digitos = (t: string) => t.replace(/\D/g, '').slice(-10);

/** ¿Otro cliente ya usa este teléfono? (se comparan los 10 dígitos). */
async function telefonoOcupado(telefono: string, salvoId?: number) {
  return prisma.cliente.findFirst({ where: { telefono: { endsWith: digitos(telefono) }, ...(salvoId ? { id: { not: salvoId } } : {}) } });
}

export interface ClienteAdminNuevo {
  tipoPersona: 'persona' | 'empresa'; nombres: string; apellidos: string; razonSocial?: string; documento?: string;
  telefono: string; email?: string; direccion: string; latitud?: number; longitud?: number;
}

/**
 * H01 por el Administrador (alguien llama o viene al taller). Mismo registro que A3: con correo se le crea la cuenta y le
 * llega la invitación para crear su contraseña. No se registra dos veces el mismo teléfono ni el mismo correo.
 */
export async function registrarClienteAdmin(e: ClienteAdminNuevo, usuarioId: number, correo: Correo, ip?: string) {
  const otro = await telefonoOcupado(e.telefono);
  if (otro) throw new ReglaNegocioError(`Ya existe: ${nombreDe(otro)}. Ese teléfono ya es de un cliente.`, 409, { telefono: 'Ese teléfono ya es de un cliente.' });
  try {
    const { cliente, invitacion } = await prisma.$transaction(async (tx) => {
      const r = await registrarClienteNuevo(tx, {
        tipoPersona: e.tipoPersona, nombres: e.nombres, apellidos: e.apellidos, razonSocial: e.razonSocial, documento: e.documento,
        telefono: e.telefono, email: e.email,
      }, 'local', usuarioId, ip); // Decisiones BD: sin «¿Cómo nos contactó?»; queda «se registró en el taller».
      const conPunto = e.latitud != null && e.longitud != null;
      await tx.direccion.create({
        data: {
          clienteId: r.cliente.id, etiqueta: 'Principal', direccion: e.direccion, ciudad: ciudadDe(e.direccion), esPrincipal: true, guardada: true,
          latitud: conPunto ? e.latitud : null, longitud: conPunto ? e.longitud : null,
        },
      });
      return r;
    });
    if (invitacion) {
      await enviarCorreos(correo, [{
        usuarioId: 0, tipo: 'invitacion', titulo: '', mensaje: '',
        correo: {
          para: invitacion.email,
          asunto: 'GARWEB · Cree su contraseña',
          texto: `Lo registramos como cliente de Tapicería Garwood.\n\nCree su contraseña para seguir sus pedidos en la web:\n${env.APP_URL}/restablecer?token=${invitacion.token}\n\nSi no nos contactó, ignore este correo.`,
        },
      }]);
    }
    return expedienteCliente(cliente.id);
  } catch (err) {
    if (err instanceof ReglaNegocioError && err.message.includes('EIN')) {
      throw new ReglaNegocioError('Ya existe un cliente con ese EIN.', 409, { documento: 'Ese EIN ya es de un cliente.' });
    }
    if (esDuplicado(err)) throw new ReglaNegocioError('Ya existe un cliente con ese correo.', 409, { email: 'Ese correo ya es de un cliente.' });
    if (err instanceof ReglaNegocioError && err.message.includes('correo')) {
      throw new ReglaNegocioError('Ya existe un cliente con ese correo.', 409, { email: 'Ese correo ya es de un cliente.' });
    }
    throw err;
  }
}

export interface DatosClienteAdmin { nombres?: string; apellidos?: string; telefono?: string }

/**
 * H02 por el Administrador: nombres, apellidos y teléfono. El correo no se cambia aquí: con él entra a su cuenta y lo
 * cambia el cliente desde Mi perfil, confirmándolo desde el correo nuevo (decisiones E.1.4).
 */
export async function editarClienteAdmin(id: number, e: DatosClienteAdmin, usuarioId: number, ip?: string) {
  const c = await prisma.cliente.findUnique({ where: { id } });
  if (!c) throw new ReglaNegocioError('Ese cliente no existe.', 404);
  if (!c.activo) throw new ReglaNegocioError('Reactívelo antes de editar sus datos.', 409);
  if (e.telefono && digitos(e.telefono) !== digitos(c.telefono)) {
    const otro = await telefonoOcupado(e.telefono, id);
    if (otro) throw new ReglaNegocioError(`Ese teléfono ya es de ${nombreDe(otro)}.`, 409, { telefono: 'Ese teléfono ya es de otro cliente.' });
  }
  const antes: Record<string, string> = {}, despues: Record<string, string> = {};
  for (const campo of ['nombres', 'apellidos', 'telefono'] as const) {
    const nuevo = e[campo];
    if (nuevo === undefined || nuevo === c[campo]) continue;
    antes[campo] = c[campo];
    despues[campo] = nuevo;
  }
  if (Object.keys(despues).length) {
    await prisma.$transaction([
      prisma.cliente.update({ where: { id }, data: despues }),
      registrarBitacora(prisma, { usuarioId, modulo: 'historial', accion: 'cliente_actualizado', entidad: 'cliente', entidadId: id, valorAnterior: antes, valorNuevo: despues, ip }),
    ]);
  }
  return expedienteCliente(id);
}

/**
 * H02 · desactivar (RG-03: nada se borra). Pide motivo y no se permite con pedidos en curso. Inactivo, ya no entra a su
 * cuenta (el inicio de sesión lo revisa) y su sesión abierta deja de renovarse; tampoco se le registran solicitudes.
 */
export async function desactivarCliente(id: number, motivo: string, usuarioId: number, ip?: string) {
  const c = await prisma.cliente.findUnique({ where: { id }, include: { usuario: true, pedidos: { where: { estado: { notIn: TERMINADO } }, select: { codigo: true } } } });
  if (!c) throw new ReglaNegocioError('Ese cliente no existe.', 404);
  if (!c.activo) throw new ReglaNegocioError('Ya está inactivo.', 409);
  if (c.pedidos.length) {
    throw new ReglaNegocioError(`Tiene pedidos en curso (${c.pedidos.map((p) => p.codigo).join(', ')}): termínelos o cancélelos antes de desactivarlo.`, 409);
  }
  await prisma.$transaction(async (tx) => {
    await tx.cliente.update({ where: { id }, data: { activo: false } });
    if (c.usuario) await tx.usuario.update({ where: { id: c.usuario.id }, data: { versionSesion: { increment: 1 } } });
    await registrarBitacora(tx, { usuarioId, modulo: 'historial', accion: 'cliente_desactivado', entidad: 'cliente', entidadId: id, valorAnterior: { activo: true }, valorNuevo: { activo: false, motivo }, ip });
  });
  return expedienteCliente(id);
}

/** H02 · reactivar: vuelve a «Activos» y puede entrar otra vez a su cuenta. */
export async function reactivarCliente(id: number, usuarioId: number, ip?: string) {
  const c = await prisma.cliente.findUnique({ where: { id } });
  if (!c) throw new ReglaNegocioError('Ese cliente no existe.', 404);
  if (c.activo) throw new ReglaNegocioError('Ya está activo.', 409);
  await prisma.$transaction([
    prisma.cliente.update({ where: { id }, data: { activo: true } }),
    registrarBitacora(prisma, { usuarioId, modulo: 'historial', accion: 'cliente_reactivado', entidad: 'cliente', entidadId: id, valorAnterior: { activo: false }, valorNuevo: { activo: true }, ip }),
  ]);
  return expedienteCliente(id);
}
