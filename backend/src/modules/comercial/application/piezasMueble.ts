// Piezas de los muebles (decisiones V):
//  - El Administrador define en Plantillas las piezas típicas de cada TIPO de mueble (no por plantilla: las piezas son del
//    mueble, no del servicio). Cambiar la lista deja inactivas las anteriores (RG-03) y queda en la bitácora (RG-02).
//  - De ahí sale la lista sugerida de cada pedido (piezas del tipo × cantidad de muebles), que el conductor marca al
//    recoger y el taller confirma al recibir. Se compara al cargar y al entregar.
import { prisma, type Db } from '../../../shared/infrastructure/prisma.js';
import { registrarBitacora } from '../../../shared/infrastructure/bitacora.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';

export interface Pieza { nombre: string; cantidad: number; agregada?: boolean }
interface Quien { usuarioId: number; ip?: string }

/** Lista de piezas por tipo de mueble (pestaña «Piezas por tipo de mueble» de Plantillas). */
export async function piezasPorTipo() {
  const tipos = await prisma.tipoMueble.findMany({
    where: { activo: true }, orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    include: { piezasTipicas: { where: { activo: true }, orderBy: { orden: 'asc' } } },
  });
  return { tipos: tipos.map((t) => ({ id: t.id, nombre: t.nombre, piezas: t.piezasTipicas.map((p) => ({ nombre: p.nombre, cantidad: p.cantidad })) })) };
}

/** Normaliza una lista: sin vacías, sin repetidas (suma las cantidades de nombres iguales). */
export function limpiarPiezas(piezas: Pieza[]): Pieza[] {
  const m = new Map<string, Pieza>();
  for (const p of piezas) {
    const nombre = p.nombre.trim().replace(/\s+/g, ' ');
    if (!nombre || p.cantidad <= 0) continue;
    const k = nombre.toLocaleLowerCase('es');
    const ya = m.get(k);
    m.set(k, ya ? { ...ya, cantidad: ya.cantidad + p.cantidad } : { nombre, cantidad: p.cantidad, agregada: p.agregada });
  }
  return [...m.values()];
}

/** Guarda las piezas típicas de un tipo de mueble (reemplaza la lista activa). */
export async function guardarPiezasTipo(tipoMuebleId: number, piezas: Pieza[], q: Quien) {
  const tipo = await prisma.tipoMueble.findUnique({ where: { id: tipoMuebleId }, include: { piezasTipicas: { where: { activo: true }, orderBy: { orden: 'asc' } } } });
  if (!tipo || !tipo.activo) throw new ReglaNegocioError('No encontramos ese tipo de mueble.', 404);
  const nuevas = limpiarPiezas(piezas);
  const antes = tipo.piezasTipicas.map((p) => ({ nombre: p.nombre, cantidad: p.cantidad }));
  if (JSON.stringify(antes) === JSON.stringify(nuevas.map(({ nombre, cantidad }) => ({ nombre, cantidad })))) return { sinCambios: true, ...(await piezasPorTipo()) };
  await prisma.$transaction(async (tx) => {
    await tx.tipoMueblePieza.updateMany({ where: { tipoMuebleId, activo: true }, data: { activo: false } });
    if (nuevas.length) await tx.tipoMueblePieza.createMany({ data: nuevas.map((p, i) => ({ tipoMuebleId, nombre: p.nombre, cantidad: p.cantidad, orden: i + 1 })) });
    await registrarBitacora(tx, {
      usuarioId: q.usuarioId, modulo: 'comercial', accion: 'piezas_tipo_mueble', entidad: 'tipo_mueble', entidadId: tipoMuebleId, ip: q.ip,
      valorAnterior: { piezas: antes }, valorNuevo: { tipo: tipo.nombre, piezas: nuevas.map(({ nombre, cantidad }) => ({ nombre, cantidad })) },
    });
  });
  return { sinCambios: false, ...(await piezasPorTipo()) };
}

/**
 * Lista sugerida de un pedido: las piezas típicas de cada mueble × su cantidad. Con varios tipos de mueble, el nombre lleva
 * el tipo delante («Sillón · Cojín»). Un tipo sin piezas definidas aparece como una sola pieza: el mueble mismo.
 */
export async function piezasSugeridas(db: Db, pedidoId: number): Promise<Pieza[]> {
  const p = await db.pedido.findUniqueOrThrow({
    where: { id: pedidoId },
    select: { solicitud: { select: { muebles: { orderBy: { orden: 'asc' }, select: { cantidad: true, tipoMueble: { select: { nombre: true, piezasTipicas: { where: { activo: true }, orderBy: { orden: 'asc' }, select: { nombre: true, cantidad: true } } } } } } } } },
  });
  const muebles = p.solicitud.muebles;
  const variosTipos = new Set(muebles.map((m) => m.tipoMueble.nombre)).size > 1;
  return limpiarPiezas(muebles.flatMap((m) => {
    const lista = m.tipoMueble.piezasTipicas.length ? m.tipoMueble.piezasTipicas : [{ nombre: m.tipoMueble.nombre, cantidad: 1 }];
    return lista.map((x) => ({ nombre: variosTipos && x.nombre !== m.tipoMueble.nombre ? `${m.tipoMueble.nombre} · ${x.nombre}` : x.nombre, cantidad: x.cantidad * m.cantidad }));
  }));
}

/** Las piezas registradas de un pedido en un momento (recojo o recepción), o null si no hay. */
export async function piezasRegistradas(db: Db, pedidoId: number, momento: 'recojo' | 'recepcion' | 'entrega'): Promise<Pieza[] | null> {
  const filas = await db.pedidoPieza.findMany({ where: { pedidoId, momento }, orderBy: { id: 'asc' }, select: { nombre: true, cantidad: true, agregada: true } });
  return filas.length ? filas : null;
}

export const totalPiezas = (piezas: Pieza[]) => piezas.reduce((s, p) => s + p.cantidad, 0);
