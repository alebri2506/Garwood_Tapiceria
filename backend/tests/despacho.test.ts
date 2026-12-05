// Despacho · del recojo a la recepción en el taller.
//  - App del conductor (D1, D3 · decisiones T): la ruta de recojos sale de la agenda; el conductor registra piezas y fotos
//    o la incidencia, y el pedido sigue «Esperando mueble» hasta que el taller lo recibe.
//  - A18 Taller: recepciones (decisiones U): el Administrador recibe el mueble (piezas, fotos y si coincide con lo cotizado).
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import { ConsolaCorreo } from '../src/shared/infrastructure/correo.js';
import { rutasFijas } from '../src/shared/infrastructure/rutas.js';
import type { AlmacenArchivos } from '../src/shared/infrastructure/archivos.js';
import { hoyNegocio, leerFecha } from '../src/modules/comercial/domain/calendario.js';
import { instanteNY } from '../src/modules/comercial/domain/agenda.js';

let guardadas = 0;
const almacen: AlmacenArchivos = { async guardar() { guardadas += 1; return `recojo/${guardadas}.jpg`; }, async eliminar() {}, async urlTemporal(ruta) { return `/prueba/${ruta}`; } };
const app = crearApp({ correo: new ConsolaCorreo(), almacen, rutas: rutasFijas(14) });
const CLAVE = process.env.SEED_CONTRASENA!;
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]);
let admin = '';
let conductor = '';
let taller = '';
const login = async (identificador: string) => (await request(app).post('/api/auth/login').send({ identificador, contrasena: CLAVE })).body.token as string;
const adm = (metodo: 'get' | 'put' | 'post', ruta: string) => request(app)[metodo](`/api/admin${ruta}`).set('Authorization', `Bearer ${admin}`);
const cd = (metodo: 'get' | 'post', ruta: string, token = conductor) => request(app)[metodo](`/api/conductor${ruta}`).set('Authorization', `Bearer ${token}`);
const registrar = (id: number, datos: object, fotos = 1) => {
  const r = cd('post', `/recojos/${id}`).field('datos', JSON.stringify(datos));
  for (let i = 0; i < fotos; i += 1) r.attach('fotos', JPG, { filename: `recojo${i}.jpg`, contentType: 'image/jpeg' });
  return r;
};

let n = 0;
let navyId = 0;
let precioNavy: unknown = null;
/** Pedido de Laura (esperando el mueble) con un recojo agendado para el día y la hora dados. */
async function pedidoConRecojo(fecha: string, hora: string) {
  const laura = await prisma.cliente.findUniqueOrThrow({ where: { email: 'laura.mendez@correo.com' } });
  const adminId = (await prisma.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'admin' } })).id;
  const s3 = await prisma.tipoMueble.findUniqueOrThrow({ where: { codigo: 's3' } });
  const dir = await prisma.direccion.create({ data: { clienteId: laura.id, direccion: '48 Park St', ciudad: 'Montclair, NJ 07042', latitud: 40.8126, longitud: -74.216, guardada: true } });
  n += 1;
  const s = await prisma.solicitud.create({
    data: {
      codigo: `SOL-98${String(n).padStart(2, '0')}`, clienteId: laura.id, canal: 'web', telaOpcion: 'domicilio', estado: 'En espera de cita', registradoPor: adminId,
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
    transporte: { manual: false }, adelanto: null, observaciones: '',
  };
  const r = await adm('post', `/atencion/${s.codigo}/respuesta`).send({ cotizacion, respuesta: 'acepta', pagaAhora: true, metodo: 'efectivo' });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const pedido = await prisma.pedido.findUniqueOrThrow({ where: { codigo: r.body.pedido as string } });
  // El recojo agendado en la agenda del camión (como lo deja «Agendar el recojo»): aquí se crea directo para elegir el día.
  const recojo = await prisma.recojo.create({ data: { pedidoId: pedido.id, tipo: 'agendado', fecha: leerFecha(fecha)!, hora, duracionMin: 60, direccionId: dir.id, estado: 'Programado', registradoPor: adminId } });
  return { codigo: pedido.codigo, estado: pedido.estado, recojoId: recojo.id };
}

const dia = (n: number) => { const d = leerFecha(hoyNegocio())!; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const manana = () => { const d = leerFecha(hoyNegocio())!; d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const avisos = (tipo: string, codigo: string) => prisma.notificacion.findMany({ where: { tipo, enlace: { contains: codigo } } });

beforeAll(async () => {
  admin = await login('admin');
  conductor = await login('conductor');
  taller = await login('tapicero');
  const navy = await prisma.material.findUniqueOrThrow({ where: { codigo: 'TP-204-4' } });
  navyId = navy.id;
  precioNavy = navy.precio;
  await prisma.material.update({ where: { id: navy.id }, data: { precio: 24 } });
});
afterAll(async () => {
  await prisma.material.update({ where: { codigo: 'TP-204-4' }, data: { precio: precioNavy as number | null } });
  await prisma.$disconnect();
});

describe('App del conductor · recojos del día (/api/conductor)', () => {
  it('solo el rol Conductor (RG-07)', async () => {
    expect((await cd('get', '/ruta', admin)).status).toBe(403);
    expect((await cd('get', '/ruta', taller)).status).toBe(403);
    expect((await request(app).get('/api/conductor/ruta')).status).toBe(401);
    expect((await cd('get', '/ruta')).status).toBe(200);
  });

  it('la ruta son los recojos de hoy por hora; registrar guarda piezas y fotos sin cambiar el estado del pedido', async () => {
    const tarde = await pedidoConRecojo(hoyNegocio(), '15:07');
    const temprano = await pedidoConRecojo(hoyNegocio(), '09:07');
    const otroDia = await pedidoConRecojo(manana(), '10:07');

    const ruta = (await cd('get', '/ruta')).body;
    expect(ruta.fecha).toBe(hoyNegocio());
    const mias = ruta.paradas.filter((p: { codigo: string }) => [tarde.codigo, temprano.codigo, otroDia.codigo].includes(p.codigo));
    expect(mias.map((p: { codigo: string }) => p.codigo)).toEqual([temprano.codigo, tarde.codigo]); // por hora; mañana no sale
    expect(mias[0]).toMatchObject({ tipo: 'Recojo', franja: '09:07–10:07', telefono: expect.stringMatching(/^\+1/), direccion: '48 Park St', ubicacion: { lat: 40.8126, lng: -74.216 }, estado: 'Programado', resultado: null });
    // RG-08: un recojo no trae montos (una entrega solo el saldo que cobra · decisiones AJ).
    expect(JSON.stringify(ruta.paradas.filter((x: { tipo: string }) => x.tipo === 'Recojo'))).not.toMatch(/precio|costo|total|saldo/i);
    expect(JSON.stringify(ruta)).not.toMatch(/precio|costo/i);

    // Validaciones: al menos 1 foto y 1 pieza; solo los de hoy.
    expect((await registrar(temprano.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 9 }] }, 0)).status).toBe(400);
    expect((await registrar(temprano.recojoId, { resultado: 'realizado', piezas: [] })).status).toBe(400);
    expect((await registrar(otroDia.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 9 }] })).status).toBe(409);

    expect((await registrar(temprano.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 9 }] }, 2)).status).toBe(200);
    const r = await prisma.recojo.findUniqueOrThrow({ where: { id: temprano.recojoId }, include: { conductor: true } });
    expect(r).toMatchObject({ estado: 'Realizado', piezas: 9 });
    expect(r.conductor?.nombreUsuario).toBe('conductor');
    expect(r.realizadoEn).toBeTruthy();
    expect(await prisma.fotoPedido.count({ where: { pedido: { codigo: temprano.codigo }, tipo: 'recojo' } })).toBe(2);
    // El pedido sigue esperando el mueble: lo cambia la recepción del taller (A18).
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo: temprano.codigo } })).estado).toBe(temprano.estado);
    expect(await avisos('despacho_recojo', temprano.codigo)).toHaveLength(1);
    expect((await avisos('pedido_avance', temprano.codigo)).some((x) => x.titulo.startsWith('Recogimos su mueble'))).toBe(true);
    expect((await registrar(temprano.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 9 }] })).status).toBe(409); // una sola vez

    const despues = (await cd('get', '/ruta')).body.paradas.find((p: { codigo: string }) => p.codigo === temprano.codigo);
    expect(despues).toMatchObject({ estado: 'Realizado', resultado: { piezas: 9, fotos: 2, incidencia: null, quien: 'Luis', fotosUrls: [expect.stringMatching(/^\/prueba\//), expect.stringMatching(/^\/prueba\//)] } });
  });

  it('otros días solo para mirar (decisiones X): una fecha o una semana, hasta 7 días atrás', async () => {
    const hace3 = await pedidoConRecojo(dia(-3), '10:13');
    const hace10 = await pedidoConRecojo(dia(-10), '10:13');
    const en2 = await pedidoConRecojo(dia(2), '16:13');
    const en2temprano = await pedidoConRecojo(dia(2), '09:13');
    const mias = (b: { dias: { fecha: string; paradas: { codigo: string }[] }[] }) => b.dias
      .map((d) => ({ fecha: d.fecha, codigos: d.paradas.map((x) => x.codigo).filter((c) => [hace3.codigo, hace10.codigo, en2.codigo, en2temprano.codigo].includes(c)) }))
      .filter((d) => d.codigos.length);

    // Una fecha suelta, agrupada y por hora.
    const fecha = await cd('get', `/agenda?desde=${dia(2)}&hasta=${dia(2)}`);
    expect(fecha.status).toBe(200);
    expect(fecha.body).toMatchObject({ hoy: hoyNegocio(), historialDias: 7 });
    expect(mias(fecha.body)).toEqual([{ fecha: dia(2), codigos: [en2temprano.codigo, en2.codigo] }]);
    // RG-08: un recojo no trae montos (una entrega solo trae el saldo que cobra, como en la hoja de ruta · decisiones AJ).
    const recojos = fecha.body.dias.flatMap((d: { paradas: { tipo: string }[] }) => d.paradas).filter((x: { tipo: string }) => x.tipo === 'Recojo');
    expect(JSON.stringify(recojos)).not.toMatch(/precio|costo|total|saldo/i);
    expect(JSON.stringify(fecha.body)).not.toMatch(/precio|costo/i);

    // Una semana que empieza más atrás del límite se recorta: lo de hace 10 días no sale.
    const semana = (await cd('get', `/agenda?desde=${dia(-10)}&hasta=${dia(-4)}`)).body;
    expect(semana.desde).toBe(dia(-7));
    expect(mias(semana)).toEqual([]);
    expect(mias((await cd('get', `/agenda?desde=${dia(-6)}&hasta=${dia(0)}`)).body)).toEqual([{ fecha: dia(-3), codigos: [hace3.codigo] }]);

    // Validaciones: fecha válida, orden, máximo 7 días, nada más antiguo que el límite, solo el Conductor.
    expect((await cd('get', '/agenda?desde=2026-02-30&hasta=2026-03-01')).status).toBe(400);
    expect((await cd('get', `/agenda?desde=${dia(3)}&hasta=${dia(2)}`)).status).toBe(400);
    expect((await cd('get', `/agenda?desde=${dia(0)}&hasta=${dia(7)}`)).status).toBe(400);
    expect((await cd('get', `/agenda?desde=${dia(-12)}&hasta=${dia(-10)}`)).status).toBe(400);
    expect((await cd('get', '/agenda')).status).toBe(400);
    expect((await cd('get', `/agenda?desde=${dia(0)}&hasta=${dia(0)}`, admin)).status).toBe(403);

    // Mirar no es registrar: ni lo pasado ni lo futuro se puede marcar.
    expect((await registrar(hace3.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 1 }] })).status).toBe(409);
    expect((await registrar(en2.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 1 }] })).status).toBe(409);
  });

  it('si no se pudo recoger, queda «Fallido» con su incidencia y se avisa al Administrador', async () => {
    const p = await pedidoConRecojo(hoyNegocio(), '11:07');
    expect((await registrar(p.recojoId, { resultado: 'fallido', incidencia: 'Llovía' }, 0)).status).toBe(400);
    expect((await registrar(p.recojoId, { resultado: 'fallido', incidencia: 'Cliente ausente', detalle: 'Nadie abrió, llamé 2 veces' }, 0)).status).toBe(200);
    expect(await prisma.recojo.findUniqueOrThrow({ where: { id: p.recojoId } })).toMatchObject({ estado: 'Fallido', incidencia: 'Cliente ausente', detalle: 'Nadie abrió, llamé 2 veces', piezas: null });
    const aviso = (await avisos('despacho_recojo_fallido', p.codigo))[0]!;
    expect(aviso.mensaje).toContain('Cliente ausente: Nadie abrió');
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo: p.codigo } })).estado).toBe(p.estado);
    expect((await cd('get', '/ruta')).body.paradas.find((x: { codigo: string }) => x.codigo === p.codigo)).toMatchObject({ estado: 'Fallido', resultado: { incidencia: 'Cliente ausente' } });
  });
});

const recibir = (codigo: string, datos: object, fotos = 1) => {
  const r = adm('post', `/recepciones/${codigo}`).field('datos', JSON.stringify(datos));
  for (let i = 0; i < fotos; i += 1) r.attach('fotos', JPG, { filename: `llego${i}.jpg`, contentType: 'image/jpeg' });
  return r;
};

describe('A18 Taller: recepciones (/api/admin/recepciones)', () => {
  it('lista lo que espera entrar: lo recogido por el conductor (con sus piezas y fotos) primero; solo el Administrador', async () => {
    const recogido = await pedidoConRecojo(hoyNegocio(), '12:07');
    const agendado = await pedidoConRecojo(manana(), '12:07');
    expect((await registrar(recogido.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 7 }] }, 2)).status).toBe(200);
    expect((await request(app).get('/api/admin/recepciones').set('Authorization', `Bearer ${conductor}`)).status).toBe(403);
    const l = (await adm('get', '/recepciones')).body;
    expect(l.fotosMinimas).toBe(1);
    const a = l.pedidos.find((x: { codigo: string }) => x.codigo === recogido.codigo);
    expect(a).toMatchObject({ situacion: 'recogido', sePuedeRecibir: true, recojo: { piezas: 7, quien: 'Luis' } });
    expect(a.recojo.fotos).toHaveLength(2);
    expect(l.pedidos.find((x: { codigo: string }) => x.codigo === agendado.codigo)).toMatchObject({ situacion: 'agendado', sePuedeRecibir: false, recojo: null });
    expect(l.pedidos.findIndex((x: { codigo: string }) => x.codigo === recogido.codigo)).toBeLessThan(l.pedidos.findIndex((x: { codigo: string }) => x.codigo === agendado.codigo));
    // A6 avisa que hay que registrarlo.
    expect((await adm('get', '/pedidos')).body.pedidos.find((x: { codigo: string }) => x.codigo === recogido.codigo).avisos).toContainEqual({ texto: 'Recogido: regístrelo en Recepciones', tono: 'warn' });
  });

  it('recibir lo que recogió el repartidor: sus piezas no se cambian y, si está como se cotizó, sin fotos (decisiones AB)', async () => {
    const p = await pedidoConRecojo(hoyNegocio(), '13:07');
    expect((await registrar(p.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 9 }] })).status).toBe(200);
    expect((await recibir(p.codigo, {}, 0)).status).toBe(400); // falta la revisión
    // Las piezas son las del recojo: ni cambiar cantidades ni agregar.
    const cambiadas = await recibir(p.codigo, { piezas: [{ nombre: 'Sofá', cantidad: 8 }], coincide: true }, 0);
    expect(cambiadas.status).toBe(400);
    expect(cambiadas.body.mensaje).toMatch(/registró el repartidor/);
    expect((await recibir(p.codigo, { piezas: [{ nombre: 'Sofá', cantidad: 9 }, { nombre: 'Patas', cantidad: 4 }], coincide: true }, 0)).status).toBe(400);
    // Sin mandar piezas ni fotos: se usan las del recojo.
    const f = (await recibir(p.codigo, { coincide: true }, 0)).body;
    expect(['Listo para producir', 'Esperando material']).toContain(f.estado);
    expect(f).toMatchObject({ piezas: 9, observacionRecepcion: null, fechaRecepcion: hoyNegocio() });
    expect(await prisma.fotoPedido.count({ where: { pedido: { codigo: p.codigo }, tipo: 'recepcion' } })).toBe(0);
    expect((await recibir(p.codigo, { coincide: true }, 0)).status).toBe(409);
    expect((await adm('get', '/recepciones')).body.pedidos.some((x: { codigo: string }) => x.codigo === p.codigo)).toBe(false);
  });

  it('sin lista del repartidor (no registró el recojo): el Administrador cuenta y puede agregar piezas', async () => {
    const p = await pedidoConRecojo(hoyNegocio(), '17:07');
    expect((await adm('get', '/recepciones')).body.pedidos.find((x: { codigo: string }) => x.codigo === p.codigo).listaDelRecojo).toBe(false);
    expect((await recibir(p.codigo, { coincide: true }, 0)).status).toBe(400); // hay que marcar las piezas
    const f = (await recibir(p.codigo, { piezas: [{ nombre: 'Sofá', cantidad: 1 }, { nombre: 'Patas sueltas', cantidad: 4, agregada: true }], coincide: true }, 0)).body;
    expect(f.piezas).toBe(5);
    expect(await prisma.pedidoPieza.count({ where: { pedido: { codigo: p.codigo }, momento: 'recepcion', agregada: true } })).toBe(1);
  });

  it('con un daño o algo no cotizado: foto y qué se encontró; queda detenido para recotizar con el cliente', async () => {
    const p = await pedidoConRecojo(hoyNegocio(), '14:07');
    expect((await registrar(p.recojoId, { resultado: 'realizado', piezas: [{ nombre: 'Sofá', cantidad: 3 }] })).status).toBe(200);
    expect((await recibir(p.codigo, { coincide: false })).status).toBe(400); // hay que contar qué se encontró
    expect((await recibir(p.codigo, { coincide: false, observacion: 'Polilla en la base del sofá' }, 0)).status).toBe(400); // y la foto es la prueba
    const f = (await recibir(p.codigo, { coincide: false, observacion: 'Polilla en la base del sofá' })).body;
    expect(f).toMatchObject({ estado: 'Esperando mueble', piezas: 3, observacionRecepcion: 'Polilla en la base del sofá', fechaRecepcion: hoyNegocio() });
    expect(f.requisitos.find((x: { id: string }) => x.id === 'mueble')).toMatchObject({ ok: false, detalle: expect.stringContaining('Polilla') });
    expect((await adm('get', '/recepciones')).body.pedidos.find((x: { codigo: string }) => x.codigo === p.codigo)).toMatchObject({ situacion: 'detenido', sePuedeRecibir: false, detenido: { piezas: 3 } });
    expect((await adm('get', '/pedidos')).body.pedidos.find((x: { codigo: string }) => x.codigo === p.codigo).avisos).toContainEqual({ texto: 'Recibido con una observación: hable con el cliente', tono: 'danger' });
    expect((await prisma.notificacion.findMany({ where: { tipo: 'pedido_avance', enlace: { contains: p.codigo } } })).some((x) => x.mensaje.includes('no estaba en la cotización'))).toBe(true);
    expect(await prisma.fotoPedido.count({ where: { pedido: { codigo: p.codigo }, tipo: 'recepcion' } })).toBe(1);
    expect((await recibir(p.codigo, { coincide: true })).status).toBe(409);
    // Tras hablar con el cliente: «Continuar».
    const c = (await adm('post', `/recepciones/${p.codigo}/continuar`)).body;
    expect(['Listo para producir', 'Esperando material']).toContain(c.estado);
    expect((await adm('post', `/recepciones/${p.codigo}/continuar`)).status).toBe(409);
    const h = await prisma.historialEstadoPedido.findMany({ where: { pedido: { codigo: p.codigo } }, orderBy: { id: 'desc' }, take: 1 });
    expect(h[0]!.motivo).toContain('Revisado con el cliente');
  });
});

describe('Piezas por tipo de mueble (Plantillas · decisiones V)', () => {
  it('el Administrador define las piezas; el conductor las ve como lista, agrega y el taller confirma', async () => {
    const s3 = await prisma.tipoMueble.findUniqueOrThrow({ where: { codigo: 's3' } });
    const piezasDe = (body: { tipos: { id: number; piezas: unknown[] }[] }) => body.tipos.find((t) => t.id === s3.id)!.piezas;
    expect((await request(app).get('/api/admin/plantillas/piezas').set('Authorization', `Bearer ${conductor}`)).status).toBe(403);
    expect((await adm('put', `/plantillas/piezas/${s3.id}`).send({ piezas: [{ nombre: '', cantidad: 2 }] })).status).toBe(400); // sin nombre
    const lista = [{ nombre: 'Estructura del sofá', cantidad: 1 }, { nombre: 'Cojín de asiento', cantidad: 3 }, { nombre: ' cojín de asiento ', cantidad: 1 }];
    const g = (await adm('put', `/plantillas/piezas/${s3.id}`).send({ piezas: lista })).body;
    // Sin repetidas: los nombres iguales se suman.
    expect(piezasDe(g)).toEqual([{ nombre: 'Estructura del sofá', cantidad: 1 }, { nombre: 'Cojín de asiento', cantidad: 4 }]);
    expect((await adm('put', `/plantillas/piezas/${s3.id}`).send({ piezas: piezasDe(g) })).body.sinCambios).toBe(true);
    expect(piezasDe((await adm('get', '/plantillas/piezas')).body)).toHaveLength(2);

    // La ruta del conductor trae la lista sugerida; él marca, ajusta y agrega una pieza.
    const p = await pedidoConRecojo(hoyNegocio(), '16:07');
    const parada = (await cd('get', '/ruta')).body.paradas.find((x: { codigo: string }) => x.codigo === p.codigo);
    expect(parada.lista).toEqual([{ nombre: 'Estructura del sofá', cantidad: 1 }, { nombre: 'Cojín de asiento', cantidad: 4 }]);
    const recogidas = [{ nombre: 'Estructura del sofá', cantidad: 1 }, { nombre: 'Cojín de asiento', cantidad: 3 }, { nombre: 'Patas sueltas', cantidad: 4, agregada: true }];
    expect((await registrar(p.recojoId, { resultado: 'realizado', piezas: recogidas })).status).toBe(200);
    expect((await prisma.recojo.findUniqueOrThrow({ where: { id: p.recojoId } })).piezas).toBe(8);
    expect(await prisma.pedidoPieza.findMany({ where: { pedido: { codigo: p.codigo }, momento: 'recojo' }, select: { nombre: true, cantidad: true, agregada: true }, orderBy: { id: 'asc' } }))
      .toEqual(recogidas.map((x) => ({ ...x, agregada: Boolean(x.agregada) })));

    // A18 muestra lo que registró el conductor; el taller lo confirma tal cual y queda copiado como lista de recepción.
    const enA18 = (await adm('get', '/recepciones')).body.pedidos.find((x: { codigo: string }) => x.codigo === p.codigo);
    expect(enA18).toMatchObject({ listaDelRecojo: true, lista: recogidas.map((x) => ({ ...x, agregada: Boolean(x.agregada) })) });
    const f = (await recibir(p.codigo, { coincide: true }, 0)).body;
    expect(f.piezas).toBe(8);
    expect(await prisma.pedidoPieza.count({ where: { pedido: { codigo: p.codigo }, momento: 'recepcion' } })).toBe(3);
    expect(await prisma.pedidoPieza.count({ where: { pedido: { codigo: p.codigo }, momento: 'recojo' } })).toBe(3); // se conserva

    // Quitar piezas deja inactivas las anteriores (RG-03).
    await adm('put', `/plantillas/piezas/${s3.id}`).send({ piezas: [] });
    expect(await prisma.tipoMueblePieza.count({ where: { tipoMuebleId: s3.id, activo: false } })).toBeGreaterThanOrEqual(2);
  });
});
