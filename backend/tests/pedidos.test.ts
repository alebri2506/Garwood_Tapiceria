// Pedidos (A6 · A6b · CU-C14, C16 · decisiones P): máquina de estados según el tipo (mueble del cliente o fabricación a
// medida, delivery o retiro), nacimiento con fecha para terminar e historial, y las primeras acciones del Administrador.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import { ConsolaCorreo } from '../src/shared/infrastructure/correo.js';
import { rutasFijas } from '../src/shared/infrastructure/rutas.js';
import type { AlmacenArchivos } from '../src/shared/infrastructure/archivos.js';
import { fotoDelStock } from './restaurarStock.js';
import { hoyNegocio } from '../src/modules/comercial/domain/calendario.js';
import { instanteNY, sumarDias } from '../src/modules/comercial/domain/agenda.js';
import { cicloDe, estadoInicial, faseDe, siguientes, tipoDePedido } from '../src/modules/comercial/domain/pedido.js';

const almacen: AlmacenArchivos = { async guardar() { return 'x'; }, async eliminar() {}, async urlTemporal(ruta) { return `/prueba/${ruta}`; } };
const app = crearApp({ correo: new ConsolaCorreo(), almacen, rutas: rutasFijas(14) });
const CLAVE = process.env.SEED_CONTRASENA!;
let admin = '';
let cliente = '';
const login = async (identificador: string) => (await request(app).post('/api/auth/login').send({ identificador, contrasena: CLAVE })).body.token as string;
const api = (metodo: 'get' | 'put' | 'post', ruta: string, token = admin) => request(app)[metodo](`/api/admin${ruta}`).set('Authorization', `Bearer ${token}`);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]);
/** A18 Recibir el mueble (decisiones U): piezas, revisión y 1 foto. */
const recibir = (codigo: string) => api('post', `/recepciones/${codigo}`).field('datos', JSON.stringify({ piezas: [{ nombre: 'Sofá', cantidad: 1 }], coincide: true })).attach('fotos', JPG, { filename: 'llego.jpg', contentType: 'image/jpeg' });

let restaurarStock: () => Promise<void>;
let n = 0;
let navyId = 0;
let precioNavy: unknown = null;

/** Visita de hoy atendida; el cliente acepta y paga en el momento: nace el pedido. */
async function pedidoNuevo(opc: { servicio?: string; traslado?: 'delivery' | 'propio' } = {}) {
  const laura = await prisma.cliente.findUniqueOrThrow({ where: { email: 'laura.mendez@correo.com' } });
  const adminId = (await prisma.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'admin' } })).id;
  const s3 = await prisma.tipoMueble.findUniqueOrThrow({ where: { codigo: 's3' } });
  const dir = await prisma.direccion.create({ data: { clienteId: laura.id, direccion: '48 Park St, Montclair, NJ 07042', ciudad: 'Montclair', guardada: true } });
  n += 1;
  const servicio = opc.servicio ?? 'retapizado_espuma';
  const s = await prisma.solicitud.create({
    data: {
      codigo: `SOL-93${String(n).padStart(2, '0')}`, clienteId: laura.id, canal: 'web', telaOpcion: 'domicilio', estado: 'En espera de cita', registradoPor: adminId,
      muebles: { create: [{ orden: 1, tipoMuebleId: s3.id, servicio, acabado: servicio === 'fabricacion' ? 'liso' : null, medidas: servicio === 'fabricacion' ? '80 × 35 × 34 in' : null }] },
    },
  });
  const cita = await prisma.cita.create({ data: { solicitudId: s.id, tipo: 'domicilio', fechaHora: instanteNY(hoyNegocio(), '15:00'), duracionMin: 60, direccionId: dir.id, estado: 'Programada', registradoPor: adminId } });
  expect((await request(app).post(`/api/citas/${cita.id}/resultado`).set('Authorization', `Bearer ${admin}`).send({ resultado: 'atendida' })).status).toBe(200);
  const traslado = opc.traslado ?? 'delivery';
  expect((await api('put', `/atencion/${s.codigo}/traslado`).send(traslado === 'delivery' ? { traslado, direccion: { tipo: 'guardada', id: dir.id } } : { traslado })).status).toBe(200);
  const a = (await api('get', `/cotizaciones/armar/${s.codigo}`)).body;
  const cotizacion = {
    muebles: a.muebles.map((m: { solicitudMuebleId: number; actividades: { nombre: string; horasPersona: number; maquinaId: number | null; horasMaquina: number; materiales: { materialId: number; cantidad: number }[] }[] }) => ({
      solicitudMuebleId: m.solicitudMuebleId,
      actividades: m.actividades.length
        ? m.actividades.map((x) => ({ nombre: x.nombre, horasPersona: x.horasPersona, maquinaId: x.maquinaId, horasMaquina: x.horasMaquina, materiales: x.materiales.map((y) => ({ materialId: y.materialId, cantidad: y.cantidad })) }))
        : [{ nombre: 'Armar la estructura', horasPersona: 6, maquinaId: null, horasMaquina: 0, materiales: [] }, { nombre: 'Tapizar', horasPersona: 5, maquinaId: null, horasMaquina: 0, materiales: [] }],
      telas: [{ materialId: navyId, yardas: 14 }], propuesto: 1000, revisado: true,
    })),
    transporte: { manual: false }, adelanto: null, observaciones: '',
  };
  const r = await api('post', `/atencion/${s.codigo}/respuesta`).send({ cotizacion, respuesta: 'acepta', pagaAhora: true, metodo: 'efectivo' });
  expect(r.status).toBe(200);
  return { s, codigo: r.body.pedido as string, recojoPendiente: r.body.recojoPendiente as boolean };
}

/** Sube el estante de lo que reservó el pedido para que alcance (no se tocan las demás reservas). */
async function stockSuficiente(codigo: string) {
  for (const r of await prisma.reservaMaterial.findMany({ where: { pedido: { codigo } } })) {
    await prisma.material.update({ where: { id: r.materialId }, data: { stockFisico: { increment: 1000 } } });
  }
}
/** Inventario › Reponer: encargar la tela del pedido y marcar «Llegó» (ahí se revisan los pedidos que esperaban material). */
async function llegaLaTela(codigo: string) {
  for (const e of await prisma.encargoTela.findMany({ where: { pedido: { codigo }, estado: 'por_encargar' } })) {
    const enc = await api('post', '/inventario/encargos').send({ materialId: e.materialId });
    expect(enc.status).toBe(201);
    const compra = await prisma.compra.findUniqueOrThrow({ where: { codigo: enc.body.codigo } });
    expect((await api('post', `/inventario/compras/${compra.id}/llegada`)).status).toBe(200);
  }
}

beforeAll(async () => {
  restaurarStock = await fotoDelStock();
  admin = await login('admin');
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

describe('Máquina de estados del pedido (domain/pedido.ts)', () => {
  const retap = tipoDePedido(['retapizado'], 'delivery');
  const fabrica = tipoDePedido(['fabricacion'], 'propio');
  const mixto = tipoDePedido(['fabricacion', 'espuma'], 'propio');

  it('el tipo sale de los servicios y el traslado; el estado inicial depende de si hay mueble del cliente', () => {
    expect(retap).toEqual({ conMueble: true, delivery: true });
    expect(fabrica).toEqual({ conMueble: false, delivery: false });
    expect(mixto.conMueble).toBe(true);
    expect(estadoInicial(retap)).toBe('Esperando mueble');
    expect(estadoInicial(fabrica)).toBe('Esperando material');
  });

  it('las transiciones dependen del tipo: sin mueble no se espera mueble; delivery va en reparto, si no, a retiro', () => {
    expect(siguientes('Esperando mueble', retap)).toEqual(['Listo para producir', 'Esperando material', 'Cancelado']);
    expect(siguientes('Generado', fabrica)).not.toContain('Esperando mueble');
    expect(siguientes('Terminado', retap)).toEqual(['En reparto', 'Cancelado']);
    expect(siguientes('Terminado', fabrica)).toEqual(['Listo para retiro', 'Cancelado']);
    expect(siguientes('En reparto', retap)).toEqual(['Entregado', 'Terminado']); // en ruta ya no se cancela
    expect(siguientes('Entregado', retap)).toEqual(['Cerrado']);
    expect(siguientes('Cerrado', retap)).toEqual([]);
    expect(siguientes('Cancelado', retap)).toEqual([]);
    expect(faseDe('En pausa')).toBe(1);
    expect(faseDe('Cerrado')).toBeNull();
    expect(cicloDe(retap)[1]).toBe('Recojo del mueble');
    expect(cicloDe(fabrica)[1]).toBe('Materiales');
    expect(cicloDe(fabrica)[5]).toBe('Listo para retiro');
  });
});

describe('A6 · A6b Pedidos del Administrador', () => {
  it('solo el Administrador (RG-07)', async () => {
    expect((await api('get', '/pedidos', cliente)).status).toBe(403);
    expect((await api('get', '/pedidos')).status).toBe(200);
  });

  it('nace con su historial, orden de trabajo, stock reservado y tela por encargar (etapa 2)', async () => {
    const { codigo, recojoPendiente } = await pedidoNuevo();
    expect(recojoPendiente).toBe(true);
    const p = await prisma.pedido.findUniqueOrThrow({ where: { codigo }, include: { historial: true, ordenTrabajo: { include: { actividades: true } }, reservas: true, encargos: true } });
    expect(p.estado).toBe('Esperando mueble');
    expect(p.fechaCompromiso).toBeNull(); // sin fecha para terminar (decisiones S)
    expect(p.historial).toEqual([expect.objectContaining({ estadoAnterior: null, estadoNuevo: 'Esperando mueble' })]);
    // La OT se emite sola (mismo número que el pedido), con las actividades de la cotización; sin responsable.
    expect(p.ordenTrabajo).toMatchObject({ codigo: `OT-${codigo.slice(4)}`, estado: 'Emitida' });
    expect(p.ordenTrabajo!.actividades.length).toBeGreaterThan(0);
    expect(p.ordenTrabajo!.actividades.every((a) => !a.hecha)).toBe(true);
    // El stock se reserva (la tela no) y la tela del taller se encarga para hoy.
    expect(p.reservas.length).toBeGreaterThan(0);
    expect(p.encargos).toEqual([expect.objectContaining({ materialId: navyId, estado: 'por_encargar' })]);
    expect(Number(p.encargos[0]!.cantidad)).toBe(14);
    expect(p.encargos[0]!.fechaNecesaria?.toISOString().slice(0, 10)).toBe(hoyNegocio());

    // A6: por empezar, con su aviso y su avance por la OT (sin etapas fijas).
    const lista = (await api('get', '/pedidos')).body;
    const fila = lista.pedidos.find((x: { codigo: string }) => x.codigo === codigo);
    expect(fila).toMatchObject({ estado: 'Esperando mueble', fase: 0, traslado: 'Entrega', etapa: { dias: 0, largo: false }, tipo: { conMueble: true, delivery: true } });
    expect(fila.avance).toEqual({ hechas: 0, total: p.ordenTrabajo!.actividades.length, actual: null });
    expect(fila.avisos).toContainEqual({ texto: 'Falta agendar el recojo', tono: 'warn' });

    // A6b y A7: la OT, los materiales (tela por encargar) y lo que falta para producir.
    let f = (await api('get', `/pedidos/${codigo}`)).body;
    expect(f.ciclo.pasos[1]).toBe('Recojo del mueble');
    expect(f.ciclo.fechas[1]).toBeNull(); // todavía no llega
    expect(f.acciones.map((a: { id: string }) => a.id)).toEqual(['recibir_mueble']);
    expect(f.ot.actividades.length).toBe(p.ordenTrabajo!.actividades.length);
    expect(f.materiales.completo).toBe(false);
    expect(f.materiales.lineas).toContainEqual(expect.objectContaining({ origen: 'Bajo pedido', estado: 'Por encargar', necesario: 14 }));
    // «Para entrar a producción» va en la ficha (ya no hay pantalla A7 aparte).
    expect(f.requisitos).toEqual([
      expect.objectContaining({ id: 'materiales', ok: false }),
      expect.objectContaining({ id: 'mueble', ok: false, detalle: 'Falta agendar el recojo.' }),
    ]);

    // Llega el mueble: falta la tela → «Esperando material» (lo decide el sistema). A6 avisa que falta encargarla.
    f = (await recibir(codigo)).body;
    expect(f).toMatchObject({ estado: 'Esperando material', acciones: [] });
    expect(f.fechaRecepcion).toBe(hoyNegocio());
    expect(f.ciclo.fechas[1]).toBe(hoyNegocio()); // el recojo se cumple al llegar el mueble
    expect((await recibir(codigo)).status).toBe(409);
    expect((await api('get', '/pedidos')).body.pedidos.find((x: { codigo: string }) => x.codigo === codigo).avisos)
      .toContainEqual({ texto: 'Falta encargar la tela (Inventario › Reponer)', tono: 'warn' });

    // Se encarga la tela y llega (Inventario): con stock suficiente, el pedido pasa SOLO a «Listo para producir».
    await stockSuficiente(codigo);
    await llegaLaTela(codigo);
    f = (await api('get', `/pedidos/${codigo}`)).body;
    expect(f).toMatchObject({ estado: 'Listo para producir', materiales: { completo: true } });
    expect(f.ciclo.actual).toBe(2);
    const h = await prisma.historialEstadoPedido.findMany({ where: { pedido: { codigo } }, orderBy: { id: 'asc' } });
    expect(h.map((x) => x.estadoNuevo)).toEqual(['Esperando mueble', 'Esperando material', 'Listo para producir']);
    expect(h[2]).toMatchObject({ usuarioId: null, motivo: 'Sistema: mueble en el taller y materiales completos' });
    expect(await prisma.notificacion.count({ where: { tipo: 'pedido_avance', enlace: `/cliente/pedidos?pedido=${codigo}` } })).toBe(2);
  });

  it('el recojo agendado queda «Realizado» al recibir el mueble; con todo el material pasa directo a producir', async () => {
    const { codigo } = await pedidoNuevo();
    const disp = (await api('get', '/atencion/recojos/disponibilidad')).body.dias as { fecha: string; horas: { inicio: string; estado: string }[] }[];
    const dia = disp.find((d) => d.horas.some((x) => x.estado === 'libre'))!;
    expect((await api('post', `/atencion/pedidos/${codigo}/recojo`).send({ tipo: 'agendado', fecha: dia.fecha, hora: dia.horas.find((x) => x.estado === 'libre')!.inicio })).status).toBe(200);
    await stockSuficiente(codigo);
    await llegaLaTela(codigo);
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo } })).estado).toBe('Esperando mueble'); // sin mueble no produce
    expect((await recibir(codigo)).body.estado).toBe('Listo para producir');
    expect((await prisma.recojo.findFirstOrThrow({ where: { pedido: { codigo } } })).estado).toBe('Realizado');
  });

  it('fabricación a medida: nace esperando material, sin recojo ni «llegó el mueble»; produce cuando llega la tela', async () => {
    const { s, codigo, recojoPendiente } = await pedidoNuevo({ servicio: 'fabricacion', traslado: 'propio' });
    expect(recojoPendiente).toBe(false);
    const f = (await api('get', `/pedidos/${codigo}`)).body;
    expect(f).toMatchObject({ estado: 'Esperando material', fabricacion: true, tipo: { conMueble: false, delivery: false }, acciones: [] });
    expect(f.ciclo.pasos).toEqual(['Confirmado', 'Materiales', 'Listo para producir', 'En producción', 'Terminado', 'Listo para retiro', 'Entregado', 'Cerrado']);
    expect((await api('get', `/pedidos/${codigo}`)).body.requisitos[1]).toMatchObject({ id: 'mueble', ok: null });
    expect((await recibir(codigo)).status).toBe(409);
    await stockSuficiente(codigo);
    await llegaLaTela(codigo);
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo } })).estado).toBe('Listo para producir');
    // W4 no le pide elegir recojo.
    expect((await request(app).get(`/api/solicitudes/${s.codigo}/cotizacion`).set('Authorization', `Bearer ${cliente}`)).body.eligeRecojo).toBe(false);
  });

  it('el stock se reparte por orden de llegada: si no alcanza, el pedido queda con un faltante', async () => {
    const { codigo } = await pedidoNuevo();
    const r = await prisma.reservaMaterial.findFirstOrThrow({ where: { pedido: { codigo } }, include: { material: true } });
    // Deja el estante con justo lo que reservaron los pedidos anteriores: a este no le alcanza.
    const antes = await prisma.reservaMaterial.findMany({ where: { materialId: r.materialId, activa: true, id: { lt: r.id } } });
    const ocupado = antes.reduce((a, x) => a + Number(x.cantidad) - Number(x.retirado), 0);
    await prisma.material.update({ where: { id: r.materialId }, data: { stockFisico: ocupado } });
    const lineas = (await api('get', `/pedidos/${codigo}`)).body.materiales.lineas;
    expect(lineas).toContainEqual(expect.objectContaining({ materialId: r.materialId, origen: 'Stock', estado: 'Faltante', ok: false, falta: Number(r.cantidad) }));
    await prisma.material.update({ where: { id: r.materialId }, data: { stockFisico: r.material.stockFisico } });
  });

  it('fabricación con delivery: no hay recojo que agendar (solo la entrega)', async () => {
    const { codigo, recojoPendiente } = await pedidoNuevo({ servicio: 'fabricacion', traslado: 'delivery' });
    expect(recojoPendiente).toBe(false);
    const r = await api('post', `/atencion/pedidos/${codigo}/recojo`).send({ tipo: 'en_visita' });
    expect(r.status).toBe(409);
    expect(r.body.mensaje).toMatch(/fabricación a medida/);
    expect((await api('get', `/pedidos/${codigo}`)).body.ciclo.pasos[5]).toBe('En reparto');
  });

  it('sin fecha para terminar: cuenta los días en su etapa y resalta si lleva demasiado (decisiones S)', async () => {
    const { codigo } = await pedidoNuevo();
    const limite = Number((await prisma.parametro.findUniqueOrThrow({ where: { clave: 'pedido.plazo_dias' } })).valor);
    const p = await prisma.pedido.findUniqueOrThrow({ where: { codigo }, include: { historial: true, ordenTrabajo: true } });
    const fila = async () => (await api('get', '/pedidos')).body.pedidos.find((x: { codigo: string }) => x.codigo === codigo);
    expect((await fila()).etapa).toEqual({ desde: hoyNegocio(), dias: 0, largo: false });
    expect(await fila()).not.toHaveProperty('fechaCompromiso');
    // Ya no se puede cambiar una fecha que no existe.
    expect((await api('put', `/pedidos/${codigo}/fecha`).send({ fecha: sumarDias(hoyNegocio(), 5), motivo: 'Prueba' })).status).toBe(404);
    // Esperar el mueble no se resalta por el contador, por mucho que lleve.
    const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000);
    await prisma.historialEstadoPedido.update({ where: { id: p.historial[0]!.id }, data: { fecha: hace(limite + 5) } });
    expect((await fila()).etapa).toMatchObject({ dias: limite + 5, largo: false });
    // Listo sin empezar: el contador vuelve a empezar al entrar a la etapa.
    await prisma.pedido.update({ where: { codigo }, data: { estado: 'Listo para producir' } });
    const h = await prisma.historialEstadoPedido.create({ data: { pedidoId: p.id, estadoAnterior: 'Esperando mueble', estadoNuevo: 'Listo para producir', fecha: hace(limite) } });
    expect((await fila()).etapa).toMatchObject({ dias: limite, largo: false });
    await prisma.historialEstadoPedido.update({ where: { id: h.id }, data: { fecha: hace(limite + 1) } });
    expect(await fila()).toMatchObject({ etapa: { dias: limite + 1, largo: true }, avisos: [{ texto: `Lleva ${limite + 1} días listo sin empezar`, tono: 'warn' }] });
    expect((await api('get', '/pedidos')).body.resumen.largos).toBeGreaterThan(0);
    // En producción cuenta desde que se inició: una pausa no lo vuelve a cero.
    await prisma.pedido.update({ where: { codigo }, data: { estado: 'En producción' } });
    await prisma.ordenTrabajo.update({ where: { id: p.ordenTrabajo!.id }, data: { fechaInicio: hace(6) } });
    for (const [a, b, d] of [['Listo para producir', 'En producción', 6], ['En producción', 'En pausa', 4], ['En pausa', 'En producción', 1]] as const) {
      await prisma.historialEstadoPedido.create({ data: { pedidoId: p.id, estadoAnterior: a, estadoNuevo: b, fecha: hace(d) } });
    }
    expect((await fila()).etapa).toMatchObject({ dias: 6, largo: false });
    expect((await api('get', `/pedidos/${codigo}`)).body.etapa).toMatchObject({ dias: 6 });
    // Un estado que no corresponde no se acepta.
    expect((await api('get', '/pedidos/PED-9999')).status).toBe(404);
  });
});
