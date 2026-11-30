// A6b Ficha del pedido › Producción (decisiones R.15): lo que el taller registró, para el Administrador. Solo lectura.
// Mermas con su causa, consumo planificado y real, actividades con horas y materiales, pausas y fotos finales.
// Los costos (A11 Evaluar) van aparte: aquí solo cantidades y horas.
import { prisma } from '../../../shared/infrastructure/prisma.js';
import type { AlmacenArchivos } from '../../../shared/infrastructure/archivos.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import { r2 } from '../../almacen/domain/inventario.js';
import { DEVOLUCION, RETIRO } from './taller.js';

const num = (d: { toString(): string } | null | undefined) => (d == null ? 0 : Number(d.toString()));
const persona = { select: { nombre: true, nombreUsuario: true } } as const;
const quien = (u: { nombre: string | null; nombreUsuario: string } | null) => (u ? u.nombre ?? u.nombreUsuario : null);
const SEGUNDOS_ENLACE = 15 * 60;

export async function produccionPedido(codigo: string, almacen: AlmacenArchivos) {
  const p = await prisma.pedido.findUnique({
    where: { codigo },
    include: {
      ordenTrabajo: {
        include: {
          actividades: { orderBy: { orden: 'asc' }, include: { usuario: persona, materiales: { orderBy: { id: 'asc' }, include: { material: true, usuario: persona } } } },
          pausas: { orderBy: { desde: 'asc' }, include: { pausador: persona, reanudador: persona } },
        },
      },
      reservas: { orderBy: { id: 'asc' }, include: { material: true } },
      mermas: { orderBy: { fecha: 'desc' }, include: { material: true, usuario: persona } },
      fotos: { where: { tipo: 'final' }, orderBy: { id: 'asc' } },
    },
  });
  if (!p) throw new ReglaNegocioError('No encontramos ese pedido.', 404);
  const ot = p.ordenTrabajo;
  const movs = await prisma.movimientoInventario.groupBy({ by: ['materialId'], _sum: { cantidad: true }, where: { pedidoId: p.id, motivo: { in: [RETIRO, DEVOLUCION] } } });
  // Retirado neto = retirado − devuelto. Lo perdido es parte de eso: en el mueble = retirado − perdido (S.8).
  const retirado = new Map(movs.map((m) => [m.materialId, r2(-num(m._sum.cantidad))]));
  const fotos = await Promise.all(p.fotos.map((f) => almacen.urlTemporal(f.ruta, SEGUNDOS_ENLACE).catch(() => null)));
  const actividades = ot?.actividades ?? [];
  const perdidoDe = (materialId: number) => r2(
    actividades.flatMap((a) => a.materiales).filter((m) => m.materialId === materialId).reduce((s, m) => s + num(m.perdida), 0)
    + p.mermas.filter((m) => m.materialId === materialId && m.tipo === 'perdida').reduce((s, m) => s + num(m.cantidad), 0));
  const retazoDe = (materialId: number) => r2(p.mermas.filter((m) => m.materialId === materialId && m.tipo === 'retazo').reduce((s, m) => s + num(m.cantidad), 0));
  return {
    inicio: ot?.fechaInicio?.toISOString() ?? null, fin: ot?.fechaFin?.toISOString() ?? null,
    horas: { plan: r2(actividades.reduce((s, a) => s + num(a.horasPlan), 0)), reales: r2(actividades.reduce((s, a) => s + num(a.horasReales), 0)) },
    actividades: actividades.map((a) => ({
      n: a.orden, mueble: a.mueble, nombre: a.nombre, horasPlan: num(a.horasPlan), horasReales: a.horasReales == null ? null : num(a.horasReales),
      hecha: a.hecha, quien: quien(a.usuario), fecha: a.fechaHecha?.toISOString() ?? null,
      materiales: a.materiales.map((m) => ({ nombre: m.material.nombre, unidad: m.material.unidadMedida, plan: num(m.plan), cantidad: m.cantidad == null ? null : num(m.cantidad), motivo: m.motivo, perdida: num(m.perdida), causa: m.causa })),
    })),
    consumo: p.reservas.map((r) => ({ materialId: r.materialId, nombre: r.material.nombre, unidad: r.material.unidadMedida, plan: num(r.cantidad), retirado: retirado.get(r.materialId) ?? 0, perdido: perdidoDe(r.materialId), retazo: retazoDe(r.materialId), enMueble: r2((retirado.get(r.materialId) ?? 0) - perdidoDe(r.materialId) - retazoDe(r.materialId)) })),
    // Pérdidas anotadas en las actividades, y las de tela (más las de material anteriores a S.8) con los retazos.
    mermas: [
      ...actividades.flatMap((a) => a.materiales.filter((m) => num(m.perdida) > 0).map((m) => ({
        id: `a${m.id}`, tipo: 'perdida' as const, causa: m.causa, material: m.material.nombre, tela: false, cantidad: num(m.perdida), unidad: m.material.unidadMedida,
        actividad: a.nombre as string | null, quien: quien(m.usuario), fecha: (m.fecha ?? p.fechaCreacion).toISOString(),
      }))),
      ...p.mermas.map((m) => ({
        id: `m${m.id}`, tipo: m.tipo as 'retazo' | 'perdida', causa: m.causa, material: [m.material.nombre, m.material.numeroColor].filter(Boolean).join(' '),
        tela: m.material.categoria === 'tela', cantidad: num(m.cantidad), unidad: m.material.unidadMedida, actividad: null as string | null, quien: quien(m.usuario), fecha: m.fecha.toISOString(),
      })),
    ].sort((a, b) => b.fecha.localeCompare(a.fecha)),
    pausas: (ot?.pausas ?? []).map((x) => ({ id: x.id, motivo: x.motivo, detalle: x.detalle, desde: x.desde.toISOString(), hasta: x.hasta?.toISOString() ?? null, quien: quien(x.pausador), reanudo: quien(x.reanudador) })),
    fotos: fotos.filter((x): x is string => Boolean(x)),
  };
}
