// App del taller (T1–T3 · CU-A06, A07 · decisiones R): ver, iniciar, pausar/reanudar, marcar actividades con horas,
// retirar/devolver material, mermas y terminar con sobrante y fotos. Solo el rol Producción (Tapicero).
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import { ConsolaCorreo } from '../src/shared/infrastructure/correo.js';
import { rutasFijas } from '../src/shared/infrastructure/rutas.js';
import type { AlmacenArchivos } from '../src/shared/infrastructure/archivos.js';
import { fotoDelStock } from './restaurarStock.js';
import { hoyNegocio } from '../src/modules/comercial/domain/calendario.js';
import { instanteNY } from '../src/modules/comercial/domain/agenda.js';

let guardadas = 0;
const almacen: AlmacenArchivos = { async guardar() { guardadas += 1; return `final/${guardadas}.jpg`; }, async eliminar() {}, async urlTemporal(ruta) { return `/prueba/${ruta}`; } };
const app = crearApp({ correo: new ConsolaCorreo(), almacen, rutas: rutasFijas(14) });
const CLAVE = process.env.SEED_CONTRASENA!;
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]);
let admin = '';
let taller = '';
let cliente = '';
const login = async (identificador: string) => (await request(app).post('/api/auth/login').send({ identificador, contrasena: CLAVE })).body.token as string;
const adm = (metodo: 'get' | 'put' | 'post', ruta: string) => request(app)[metodo](`/api/admin${ruta}`).set('Authorization', `Bearer ${admin}`);
const tl = (metodo: 'get' | 'put' | 'post', ruta: string, token = taller) => request(app)[metodo](`/api/taller${ruta}`).set('Authorization', `Bearer ${token}`);

let restaurarStock: () => Promise<void>;
let n = 0;
let navyId = 0;
let precioNavy: unknown = null;

/** Pedido (retapizado, lo trae el cliente) que llega a «Listo para producir»: stock suficiente, tela y mueble en el taller. */
async function pedidoListo() {
  const laura = await prisma.cliente.findUniqueOrThrow({ where: { email: 'laura.mendez@correo.com' } });
  const adminId = (await prisma.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'admin' } })).id;
  const s3 = await prisma.tipoMueble.findUniqueOrThrow({ where: { codigo: 's3' } });
  const dir = await prisma.direccion.create({ data: { clienteId: laura.id, direccion: '48 Park St, Montclair, NJ 07042', ciudad: 'Montclair', guardada: true } });
  n += 1;
  const s = await prisma.solicitud.create({
    data: {
      codigo: `SOL-94${String(n).padStart(2, '0')}`, clienteId: laura.id, canal: 'web', telaOpcion: 'domicilio', estado: 'En espera de cita', registradoPor: adminId,
      muebles: { create: [{ orden: 1, tipoMuebleId: s3.id, servicio: 'retapizado_espuma', medidas: '80 × 35 in' }] },
    },
  });
  const cita = await prisma.cita.create({ data: { solicitudId: s.id, tipo: 'domicilio', fechaHora: instanteNY(hoyNegocio(), '15:00'), duracionMin: 60, direccionId: dir.id, estado: 'Programada', registradoPor: adminId } });
  expect((await request(app).post(`/api/citas/${cita.id}/resultado`).set('Authorization', `Bearer ${admin}`).send({ resultado: 'atendida' })).status).toBe(200);
  expect((await adm('put', `/atencion/${s.codigo}/traslado`).send({ traslado: 'propio' })).status).toBe(200);
  const a = (await adm('get', `/cotizaciones/armar/${s.codigo}`)).body;
  const cotizacion = {
    muebles: a.muebles.map((m: { solicitudMuebleId: number; actividades: { nombre: string; horasPersona: number; maquinaId: number | null; horasMaquina: number; materiales: { materialId: number; cantidad: number }[] }[] }) => ({
      solicitudMuebleId: m.solicitudMuebleId,
      actividades: m.actividades.map((x) => ({ nombre: x.nombre, horasPersona: x.horasPersona, maquinaId: x.maquinaId, horasMaquina: x.horasMaquina, materiales: x.materiales.map((y) => ({ materialId: y.materialId, cantidad: y.cantidad })) })),
      telas: [{ materialId: navyId, yardas: 14 }], propuesto: 1000, revisado: true,
    })),
    transporte: { manual: false }, adelanto: null, observaciones: 'Costura doble en el respaldo\nCliente pide cojines firmes',
  };
  const r = await adm('post', `/atencion/${s.codigo}/respuesta`).send({ cotizacion, respuesta: 'acepta', pagaAhora: true, metodo: 'efectivo' });
  expect(r.status).toBe(200);
  const codigo = r.body.pedido as string;
  for (const x of await prisma.reservaMaterial.findMany({ where: { pedido: { codigo } } })) {
    await prisma.material.update({ where: { id: x.materialId }, data: { stockFisico: { increment: 1000 } } });
  }
  for (const e of await prisma.encargoTela.findMany({ where: { pedido: { codigo }, estado: 'por_encargar' } })) {
    const enc = await adm('post', '/inventario/encargos').send({ materialId: e.materialId });
    const compra = await prisma.compra.findUniqueOrThrow({ where: { codigo: enc.body.codigo } });
    expect((await adm('post', `/inventario/compras/${compra.id}/llegada`)).status).toBe(200);
  }
  expect((await adm('post', `/recepciones/${codigo}`).field('datos', JSON.stringify({ piezas: [{ nombre: 'Sofá', cantidad: 4 }], coincide: true })).attach('fotos', JPG, { filename: 'llego.jpg', contentType: 'image/jpeg' })).body.estado).toBe('Listo para producir');
  return codigo;
}

interface ActT { n: number; nombre: string; horasPlan: number; materiales: { materialId: number; nombre: string; plan: number; cantidad: number | null; maximo: number; perdida: number; causa: string | null }[] }
/** Los materiales pendientes de una actividad, tal como están planificados. */
const loPlanificado = (a: ActT) => a.materiales.filter((m) => m.cantidad == null).map((m) => ({ materialId: m.materialId, cantidad: m.plan }));
const actividades = async (codigo: string) => (await tl('get', `/ordenes/${codigo}`)).body.actividades as ActT[];
const marcar = (codigo: string, a: ActT, extra: object = {}) => tl('put', `/ordenes/${codigo}/actividades/${a.n}`).send({ hecha: true, horas: a.horasPlan || 1, materiales: loPlanificado(a), ...extra });
const usar = (codigo: string, n: number, materiales: object[]) => tl('put', `/ordenes/${codigo}/actividades/${n}/materiales`).send({ materiales });
/** Una pérdida anotada en la actividad antes de la versión final (S.8) (hoy la merma se anota al terminar): se escribe directo en la base. */
const perdidaAnterior = async (codigo: string, n: number, materialId: number, perdida: number, causa: string) => {
  const { ordenTrabajo } = await prisma.pedido.findUniqueOrThrow({ where: { codigo }, include: { ordenTrabajo: true } });
  await prisma.otActividadMaterial.updateMany({ where: { materialId, actividad: { otId: ordenTrabajo!.id, orden: n } }, data: { perdida, causa } });
};
const stockDe = async (id: number) => Number((await prisma.material.findUniqueOrThrow({ where: { id } })).stockFisico);
type Fin = { materiales?: object[] };
const terminar = (codigo: string, fin: Fin = {}, fotos = 1) => {
  const r = tl('post', `/ordenes/${codigo}/terminar`).field('datos', JSON.stringify(fin));
  for (let i = 0; i < fotos; i += 1) r.attach('fotos', JPG, { filename: `final${i}.jpg`, contentType: 'image/jpeg' });
  return r;
};

beforeAll(async () => {
  restaurarStock = await fotoDelStock();
  admin = await login('admin');
  taller = await login('tapicero');
  cliente = await login('laura.mendez@correo.com');
  const navy = await prisma.material.findUniqueOrThrow({ where: { codigo: 'TP-204-4' } });
  navyId = navy.id;
  precioNavy = navy.precio;
  await prisma.material.update({ where: { id: navy.id }, data: { precio: 24 } });
});
afterAll(async () => {
  await restaurarStock();
  await prisma.material.update({ where: { codigo: 'TP-204-4' }, data: { precio: precioNavy as number | null } });
  await prisma.$disconnect();
});

describe('App del taller (/api/taller)', () => {
  it('solo el rol Producción (RG-07)', async () => {
    expect((await tl('get', '/ordenes', admin)).status).toBe(403);
    expect((await tl('get', '/ordenes', cliente)).status).toBe(403);
    expect((await tl('get', '/ordenes')).status).toBe(200);
  });

  it('flujo completo: ver, iniciar, pausar/reanudar, actividades con horas, retiro de más, merma y terminar', async () => {
    const codigo = await pedidoListo();
    // T1: aparece la orden lista; las que esperan mueble o material no.
    const lista = (await tl('get', '/ordenes')).body as { codigo: string; estado: string; avance: { hechas: number; total: number } }[];
    expect(lista.find((x) => x.codigo === codigo)).toMatchObject({ estado: 'Listo para producir', avance: { hechas: 0 }, etapa: { desde: hoyNegocio(), dias: 0, largo: false } });
    expect(lista.every((x) => ['Listo para producir', 'En producción', 'En pausa'].includes(x.estado))).toBe(true);

    // T2: el detalle trae trabajo, notas, actividades, materiales de stock y la tela del pedido (sin costos · RG-08).
    let o = (await tl('get', `/ordenes/${codigo}`)).body;
    expect(o.notas).toEqual(['Costura doble en el respaldo', 'Cliente pide cojines firmes']);
    expect(o.telas).toEqual([expect.objectContaining({ materialId: navyId, yardas: 14, llego: true })]);
    expect(o.puede).toMatchObject({ iniciar: true, trabajar: false, terminar: false });
    expect(JSON.stringify(o)).not.toMatch(/precio|costo/i);
    // Sin iniciar no se marca ni se retira.
    expect((await tl('put', `/ordenes/${codigo}/actividades/1`).send({ hecha: true, horas: 1 })).status).toBe(409);

    expect((await tl('post', `/ordenes/${codigo}/iniciar`)).status).toBe(200);
    expect((await tl('post', `/ordenes/${codigo}/iniciar`)).status).toBe(409);
    const p = await prisma.pedido.findUniqueOrThrow({ where: { codigo }, include: { ordenTrabajo: true } });
    expect(p.estado).toBe('En producción');
    expect(p.ordenTrabajo).toMatchObject({ estado: 'En proceso' });
    expect(p.ordenTrabajo!.fechaInicio).toBeTruthy();

    // Pausa con motivo («Otro» exige escribirlo) y reanudar.
    expect((await tl('post', `/ordenes/${codigo}/pausar`).send({ motivo: 'Otro' })).status).toBe(400);
    expect((await tl('post', `/ordenes/${codigo}/pausar`).send({ motivo: 'Falta material', detalle: 'Se acabó la grapa' })).status).toBe(200);
    o = (await tl('get', `/ordenes/${codigo}`)).body;
    expect(o).toMatchObject({ estado: 'En pausa', pausa: { motivo: 'Falta material', quien: 'Carlos' }, puede: { reanudar: true } });
    expect(await prisma.notificacion.count({ where: { tipo: 'taller_pausa', enlace: `/admin/pedidos/${codigo}` } })).toBeGreaterThan(0);
    expect((await tl('post', `/ordenes/${codigo}/reanudar`)).status).toBe(200);
    const pausa = await prisma.pausaOt.findFirstOrThrow({ where: { otId: p.ordenTrabajo!.id } });
    expect(pausa.hasta).toBeTruthy();

    // Actividades: las horas reales son obligatorias; se puede desmarcar.
    const acts = o.actividades as ActT[];
    expect((await tl('put', `/ordenes/${codigo}/actividades/${acts[0]!.n}`).send({ hecha: true })).status).toBe(400);
    expect((await tl('put', `/ordenes/${codigo}/actividades/${acts[0]!.n}`).send({ hecha: true, horas: 2.5, materiales: loPlanificado(acts[0]!) })).status).toBe(200);
    // W6a: el cliente ve qué trabajo está hecho, sin horas ni costos (RG-08).
    const w6 = (await request(app).get('/api/solicitudes/pedidos/en-curso').set('Authorization', `Bearer ${cliente}`)).body as { codigo: string; avance: { hechas: number; total: number; actualizado: string | null }; muebles: { trabajos: { nombre: string; hecha: boolean }[] }[] }[];
    const mio = w6.find((x) => x.codigo === codigo)!;
    expect(mio.avance).toMatchObject({ hechas: 1, total: acts.length });
    expect(mio.avance.actualizado).toBeTruthy();
    expect(mio.muebles[0]!.trabajos[0]).toEqual({ nombre: acts[0]!.nombre, hecha: true });
    expect(JSON.stringify(mio.avance)).not.toMatch(/horas/);
    expect((await tl('put', `/ordenes/${codigo}/actividades/${acts[0]!.n}`).send({ hecha: false })).status).toBe(200);
    // Terminar exige todas las actividades.
    expect((await terminar(codigo)).status).toBe(409);

    // Más de lo planificado se permite y avisa (consumo adicional); bajar devuelve la diferencia al estante (R.14).
    const act = acts.slice(1).find((a) => a.materiales.length > 0)!;
    const mat = act.materiales[0]!;
    expect((await usar(codigo, act.n, [{ materialId: mat.materialId, cantidad: mat.plan + 1 }])).body).toEqual({ adicional: true });
    expect(await prisma.notificacion.count({ where: { tipo: 'taller_consumo_adicional', enlace: `/admin/pedidos/${codigo}` } })).toBeGreaterThan(0);
    const conMas = await stockDe(mat.materialId);
    expect((await usar(codigo, act.n, [{ materialId: mat.materialId, cantidad: mat.plan + 0.5 }])).status).toBe(200);
    expect(await stockDe(mat.materialId)).toBeCloseTo(conMas + 0.5, 2);

    // S.8: la tela del pedido no se registra en el taller (ya no hay mermas sueltas).
    expect((await tl('post', `/ordenes/${codigo}/mermas`).send({ materialId: navyId, tipo: 'retazo', cantidad: 1 })).status).toBe(404);
    const avisosDe = (tipo: string) => prisma.notificacion.findMany({ where: { tipo, enlace: { startsWith: `/admin/pedidos/${codigo}` } } });
    expect(await avisosDe('taller_perdida')).toHaveLength(0);
    // S.8: la actividad ya no recibe pérdidas (la merma se anota al terminar); si llega el campo, se ignora.
    const ret = mat.plan + 0.5;
    const usarMat = () => usar(codigo, act.n, [{ materialId: mat.materialId, cantidad: ret }]);
    const antesDePerder = await stockDe(mat.materialId);
    expect((await usar(codigo, act.n, [{ materialId: mat.materialId, cantidad: ret, perdida: 0.1, causa: 'Corte errado' }])).status).toBe(200);
    expect(await stockDe(mat.materialId)).toBe(antesDePerder);
    expect((await actividades(codigo)).find((a) => a.n === act.n)!.materiales.find((m) => m.materialId === mat.materialId)).toMatchObject({ perdida: 0 });
    // Una pérdida anotada antes de la versión final (S.8) se respeta: se sigue viendo y no se puede bajar la cantidad por debajo de ella.
    await perdidaAnterior(codigo, act.n, mat.materialId, 0.1, 'Corte errado');
    expect((await usarMat()).status).toBe(200);
    expect((await actividades(codigo)).find((a) => a.n === act.n)!.materiales.find((m) => m.materialId === mat.materialId)).toMatchObject({ cantidad: ret, perdida: 0.1, causa: 'Corte errado' });
    expect((await usar(codigo, act.n, [{ materialId: mat.materialId, cantidad: 0.05 }])).status).toBe(400);
    expect(await avisosDe('taller_perdida')).toHaveLength(0);
    const aviso = (await avisosDe('taller_consumo_adicional'))[0]!;
    // Ficha del pedido › Producción: solo el Administrador; con mermas, consumo, actividades y pausas, sin costos.
    expect((await request(app).get(`/api/admin/produccion/${codigo}`).set('Authorization', `Bearer ${taller}`)).status).toBe(403);
    const pr = (await adm('get', `/produccion/${codigo}`)).body;
    expect(pr.mermas.map((m: { tipo: string }) => m.tipo)).toEqual(['perdida']);
    expect(pr.pausas).toEqual([expect.objectContaining({ motivo: 'Falta material', detalle: 'Se acabó la grapa', quien: 'Carlos', reanudo: 'Carlos' })]);
    const cons = pr.consumo.find((x: { materialId: number }) => x.materialId === mat.materialId);
    expect(cons.perdido).toBe(0.1);
    expect(cons.enMueble).toBeCloseTo(cons.retirado - 0.1, 2);
    expect(pr.mermas.find((m: { actividad: string | null }) => m.actividad === act.nombre)).toMatchObject({ tipo: 'perdida', causa: 'Corte errado', quien: 'Carlos' });
    expect(pr.actividades).toHaveLength(acts.length);
    expect(JSON.stringify(pr)).not.toMatch(/precio|costo/i);
    expect((await adm('get', '/produccion/PED-NADA')).status).toBe(404);
    // La campana del Administrador recibe lo mismo.
    const campana = (await request(app).get('/api/notificaciones').set('Authorization', `Bearer ${admin}`)).body;
    expect(campana.notificaciones.some((x: { id: number }) => x.id === aviso.id)).toBe(true);

    // Marcar todas y terminar: exige foto y el sobrante de lo que tiene en la mano.
    for (const a of await actividades(codigo)) expect((await marcar(codigo, a)).status).toBe(200);
    expect((await tl('get', `/ordenes/${codigo}`)).body.puede.terminar).toBe(true);
    expect((await terminar(codigo, {}, 0)).status).toBe(400);
    const estanteAntes = Number((await prisma.material.findUniqueOrThrow({ where: { id: mat.materialId } })).stockFisico);
    const manoMat = ((await tl('get', `/ordenes/${codigo}`)).body.materiales as { materialId: number; enMano: number }[]).find((m) => m.materialId === mat.materialId)!.enMano;
    // S.8 · por defecto se usó todo; solo se indica lo que sobró o la merma, sin pasar de lo que tiene.
    const pasado = await terminar(codigo, { materiales: [{ materialId: mat.materialId, entero: manoMat, perdida: 0.15, causa: 'Corte errado' }] });
    expect(pasado.status).toBe(400);
    expect(Object.keys(pasado.body.errores)).toContain(`material.${mat.materialId}`);
    const sinCausa = await terminar(codigo, { materiales: [{ materialId: mat.materialId, perdida: 0.15 }] });
    expect(Object.keys(sinCausa.body.errores)).toContain(`material.${mat.materialId}`);
    // S.8 · la merma «Otra» exige la razón escrita.
    const otraSinRazon = await terminar(codigo, { materiales: [{ materialId: mat.materialId, perdida: 0.15, causa: 'Otra' }] });
    expect(Object.keys(otraSinRazon.body.errores)).toContain(`material.${mat.materialId}`);
    const perdidasAntes = (await avisosDe('taller_perdida')).length;
    const fin = await terminar(codigo, {
      materiales: [{ materialId: mat.materialId, entero: 0.2, perdida: 0.15, causa: 'Otra', detalle: 'Se manchó con pegamento' }],
    }, 2);
    expect(fin.status).toBe(200);
    const mermaDe = async (materialId: number, tipo: string) => Number((await prisma.mermaPedido.aggregate({ _sum: { cantidad: true }, where: { pedido: { codigo }, materialId, tipo } }))._sum.cantidad);
    expect(await prisma.mermaPedido.count({ where: { pedido: { codigo }, materialId: navyId } })).toBe(0); // la tela no se registra
    expect(await mermaDe(mat.materialId, 'retazo')).toBe(0); // lo que sobra vuelve al estante: ya no hay retazos de stock (S.8)
    expect((await avisosDe('taller_perdida')).length).toBe(perdidasAntes + 1); // un solo aviso con todo lo arruinado
    expect(await prisma.mermaPedido.count({ where: { pedido: { codigo }, materialId: mat.materialId, causa: 'Otra: Se manchó con pegamento' } })).toBe(1);

    const final = await prisma.pedido.findUniqueOrThrow({ where: { codigo }, include: { ordenTrabajo: true, reservas: true, fotos: true } });
    // Sin delivery (decisiones AP): al terminar queda listo para retirar en el taller, sin turno.
    expect(final.estado).toBe('Listo para retiro');
    expect(final.ordenTrabajo).toMatchObject({ estado: 'Terminada' });
    expect(final.ordenTrabajo!.fechaFin).toBeTruthy();
    expect(final.reservas.every((x) => !x.activa)).toBe(true);
    expect(final.fotos.filter((f) => f.tipo === 'final')).toHaveLength(2);
    // Lo que sobró vuelve al estante; la merma no.
    expect(Number((await prisma.material.findUniqueOrThrow({ where: { id: mat.materialId } })).stockFisico)).toBeCloseTo(estanteAntes + 0.2, 2);
    const cfin = (await adm('get', `/produccion/${codigo}`)).body.consumo.find((x: { materialId: number }) => x.materialId === mat.materialId);
    expect(cfin.perdido).toBeCloseTo(0.1 + 0.15, 2);
    expect(cfin.enMueble).toBeCloseTo(cfin.retirado - 0.25, 2); // en el mueble = retirado − devuelto − pérdidas
    // El aviso dice dónde y en qué horario retirarlo (horario de atención de Parámetros).
    const avisoRetiro = await prisma.notificacion.findFirstOrThrow({ where: { tipo: 'pedido_terminado', enlace: `/cliente/pedidos?pedido=${codigo}` } });
    expect(avisoRetiro.titulo).toMatch(/listo para retirar/);
    expect(avisoRetiro.mensaje).toMatch(/Puede retirarlo en el taller \(.+\) en el horario de atención: \d{1,2}:\d{2} a \d{1,2}:\d{2}/);
    // Ficha del pedido (A6b): al terminar no se pierde el stock, la OT dice cuándo terminó y las actividades van marcadas.
    const ficha = (await adm('get', `/pedidos/${codigo}`)).body;
    expect(ficha.requisitos).toEqual([]);
    expect(ficha.ot).toMatchObject({ estado: 'Terminada', inicio: hoyNegocio(), fin: hoyNegocio() });
    expect(ficha.muebles[0].actividades).toHaveLength(acts.length);
    expect(ficha.muebles[0].actividades.every((a: { hecha: boolean }) => a.hecha)).toBe(true);
    const deStock = ficha.materiales.lineas.filter((l: { origen: string }) => l.origen === 'Stock');
    expect(deStock).toHaveLength(final.reservas.length);
    // Lo perdido no cuenta como usado; si todo lo retirado se perdió, dice «Perdido» (no «No se usó»).
    const pf = (await adm('get', `/produccion/${codigo}`)).body.consumo.find((x: { materialId: number }) => x.materialId === mat.materialId);
    const linea = deStock.find((l: { materialId: number }) => l.materialId === mat.materialId);
    expect(linea.disponible).toBeCloseTo(pf.enMueble, 2);
    expect(linea).toMatchObject({ estado: pf.enMueble > 0 ? 'Usado' : 'Perdido', ok: true });
    expect(deStock.some((l: { estado: string }) => l.estado === 'Usado')).toBe(true);
    expect(ficha.materiales.lineas.some((l: { origen: string }) => l.origen === 'Bajo pedido')).toBe(true);
    // Terminado ya no aparece en el taller.
    expect(((await tl('get', '/ordenes')).body as { codigo: string }[]).some((x) => x.codigo === codigo)).toBe(false);
    // Retiro en el taller (decisiones AP): la ficha ofrece «Entregado en el taller»; al llevárselo pasa a «Entregado».
    expect(ficha.acciones).toContainEqual(expect.objectContaining({ id: 'entregar_taller', texto: 'Entregado en el taller' }));
    expect((await adm('post', `/pedidos/${codigo}/entregar-taller`)).status).toBe(200);
    const retirado = await prisma.pedido.findUniqueOrThrow({ where: { codigo }, include: { historial: { orderBy: { id: 'desc' }, take: 1 } } });
    // Queda «Entregado»: se cierra solo cuando además esté pagado en su totalidad (decisiones AO).
    expect(retirado.estado).toBe('Entregado');
    expect(retirado.historial[0]).toMatchObject({ estadoAnterior: 'Listo para retiro', estadoNuevo: 'Entregado', motivo: 'Retirado en el taller' });
    expect((await adm('post', `/pedidos/${codigo}/entregar-taller`)).status).toBe(409); // una sola vez
  });

  it('R.13 · no se puede marcar ni terminar sin registrar los materiales', async () => {
    const codigo = await pedidoListo();
    await tl('post', `/ordenes/${codigo}/iniciar`);
    const acts = await actividades(codigo);
    const con = acts.find((a) => a.materiales.length > 0)!;
    expect(acts.some((a) => a.materiales.length === 0)).toBe(true); // hay actividades sin material: solo horas
    // Lo planificado por actividad suma lo reservado del pedido.
    const reservas = await prisma.reservaMaterial.findMany({ where: { pedido: { codigo } } });
    for (const r of reservas) {
      const suma = acts.flatMap((a) => a.materiales).filter((m) => m.materialId === r.materialId).reduce((x, m) => x + m.plan, 0);
      expect(suma).toBeCloseTo(Number(r.cantidad), 1);
    }
    const sin = await tl('put', `/ordenes/${codigo}/actividades/${con.n}`).send({ hecha: true, horas: 1 });
    expect(sin.status).toBe(409);
    expect(sin.body.mensaje).toContain('Falta registrar');
    // Una marcada antes de esta regla (dato antiguo) no deja terminar hasta registrar lo suyo.
    for (const a of acts) if (a.n !== con.n) expect((await marcar(codigo, a)).status).toBe(200);
    await prisma.otActividad.updateMany({ where: { ot: { pedido: { codigo } }, orden: con.n }, data: { hecha: true, horasReales: 1 } });
    expect((await tl('get', `/ordenes/${codigo}`)).body.puede.terminar).toBe(false);
    const fin = await terminar(codigo);
    expect(fin.status).toBe(409);
    expect(fin.body.mensaje).toContain(con.nombre);
    expect((await usar(codigo, con.n, loPlanificado(con))).status).toBe(200);
    expect((await tl('get', `/ordenes/${codigo}`)).body.puede.terminar).toBe(true);
  });

  it('R.13 · registrar retira del estante una sola vez, aunque se haya retirado antes o dos personas a la vez', async () => {
    const codigo = await pedidoListo();
    await tl('post', `/ordenes/${codigo}/iniciar`);
    const con = (await actividades(codigo)).find((a) => a.materiales.length > 1)!;
    const [m1, m2] = con.materiales as [ActT['materiales'][0], ActT['materiales'][0]];
    const antes1 = await stockDe(m1.materialId);
    const antes2 = await stockDe(m2.materialId);
    // El Administrador ya anotó una salida para este pedido: al registrar solo sale lo que falta.
    const parte = Math.round(m1.plan * 50) / 100;
    const salida = await adm('post', '/inventario/movimientos').send({ materialId: m1.materialId, sentido: 'sale', cantidad: parte, motivo: 'Retiro para un pedido', pedidoId: (await prisma.pedido.findUniqueOrThrow({ where: { codigo } })).id });
    expect(salida.status).toBe(201);
    await Promise.all([usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: m1.plan }]), usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: m1.plan }])]);
    expect(await stockDe(m1.materialId)).toBeCloseTo(antes1 - m1.plan, 2);
    // Marcar hecha registra lo que falta; desmarcar no devuelve nada.
    expect((await marcar(codigo, (await actividades(codigo)).find((a) => a.n === con.n)!)).status).toBe(200);
    expect(await stockDe(m2.materialId)).toBeCloseTo(antes2 - m2.plan, 2);
    expect((await tl('put', `/ordenes/${codigo}/actividades/${con.n}`).send({ hecha: false })).status).toBe(200);
    expect(await stockDe(m2.materialId)).toBeCloseTo(antes2 - m2.plan, 2);
    // Bajar devuelve la diferencia; subir la vuelve a sacar; 0 con motivo la devuelve toda.
    expect((await usar(codigo, con.n, [{ materialId: m2.materialId, cantidad: m2.plan / 2 }])).status).toBe(200);
    expect(await stockDe(m2.materialId)).toBeCloseTo(antes2 - m2.plan / 2, 2);
    expect((await usar(codigo, con.n, [{ materialId: m2.materialId, cantidad: m2.plan }])).status).toBe(200);
    expect(await stockDe(m2.materialId)).toBeCloseTo(antes2 - m2.plan, 2);
    expect((await usar(codigo, con.n, [{ materialId: m2.materialId, cantidad: 0, motivo: 'No hizo falta' }])).status).toBe(200);
    expect(await stockDe(m2.materialId)).toBeCloseTo(antes2, 2);
    // Lo que ya se perdió no puede volver (pérdida anotada antes de la versión final (S.8)): retiró todo y perdió la mitad; al bajar solo vuelve lo que tiene en la mano.
    expect((await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: m1.plan }])).status).toBe(200);
    await perdidaAnterior(codigo, con.n, m1.materialId, m1.plan / 2, 'Se dañó en el trabajo');
    const antesDeBajar = await stockDe(m1.materialId);
    expect((await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: m1.plan / 4 }])).status).toBe(400); // no puede haber perdido más de lo retirado
    expect((await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: m1.plan / 2 }])).status).toBe(200);
    expect(await stockDe(m1.materialId)).toBeCloseTo(antesDeBajar + m1.plan / 2, 2);
    const enMano = (await tl('get', `/ordenes/${codigo}`)).body.materiales.find((m: { materialId: number }) => m.materialId === m1.materialId);
    expect(enMano).toMatchObject({ enMano: 0 });
    // Las rutas sueltas de retirar y devolver ya no existen (R.14).
    expect((await tl('post', `/ordenes/${codigo}/retiros`).send({ materialId: m1.materialId, cantidad: 1 })).status).toBe(404);
  });

  it('R.13 · más avisa, 0 exige motivo, y si no alcanza no se guarda nada', async () => {
    const codigo = await pedidoListo();
    await tl('post', `/ordenes/${codigo}/iniciar`);
    const con = (await actividades(codigo)).find((a) => a.materiales.length > 1)!;
    const [m1, m2] = con.materiales as [ActT['materiales'][0], ActT['materiales'][0]];
    expect((await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: 0 }])).status).toBe(400);
    expect((await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: 0, motivo: 'Otro' }])).status).toBe(400);
    expect((await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: 0, motivo: 'Se reutilizó' }])).body).toEqual({ adicional: false });
    const avisos = () => prisma.notificacion.count({ where: { tipo: 'taller_consumo_adicional', enlace: `/admin/pedidos/${codigo}` } });
    expect(await avisos()).toBe(0);
    expect((await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: m1.plan + 1 }])).body).toEqual({ adicional: true });
    expect(await avisos()).toBeGreaterThan(0);
    // No alcanza el segundo: tampoco se registra el primero.
    const hay = await stockDe(m2.materialId);
    const antes1 = await stockDe(m1.materialId);
    const r = await usar(codigo, con.n, [{ materialId: m1.materialId, cantidad: m1.plan + 2 }, { materialId: m2.materialId, cantidad: hay + 5 }]);
    expect(r.status).toBe(409);
    expect(Object.keys(r.body.errores)).toEqual([`material.${m2.materialId}`]);
    expect(await stockDe(m1.materialId)).toBe(antes1);
    expect((await actividades(codigo)).find((a) => a.n === con.n)!.materiales.find((m) => m.materialId === m2.materialId)!.cantidad).toBeNull();
    // Un material de otra actividad, o sin iniciar, no.
    expect((await usar(codigo, con.n, [{ materialId: navyId, cantidad: 1 }])).status).toBe(409);
    expect(await prisma.bitacora.count({ where: { accion: 'material_actividad' } })).toBeGreaterThan(0);
  });
});
