// A13 Salidas (decisiones AC): el Administrador junta pedidos terminados con delivery en un recorrido de un solo día;
// le aparece al repartidor ese día y se avisa a cada cliente. Antes de salir se puede quitar un pedido o cancelar la
// salida (vuelven a «Por entregar» como prioridad); desde que el repartidor inicia el recorrido, ya no.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import { ConsolaCorreo } from '../src/shared/infrastructure/correo.js';
import { rutasFijas } from '../src/shared/infrastructure/rutas.js';
import type { AlmacenArchivos } from '../src/shared/infrastructure/archivos.js';
import { hoyNegocio, leerFecha } from '../src/modules/comercial/domain/calendario.js';
import { puebloDe } from '../src/modules/despacho/application/salidas.js';

const almacen: AlmacenArchivos = { async guardar() { return 'x'; }, async eliminar() {}, async urlTemporal(ruta) { return `/prueba/${ruta}`; } };
const app = crearApp({ correo: new ConsolaCorreo(), almacen, rutas: rutasFijas(14) });
const CLAVE = process.env.SEED_CONTRASENA!;
let admin = '';
let conductor = '';
let conductorId = 0;
const login = async (identificador: string) => (await request(app).post('/api/auth/login').send({ identificador, contrasena: CLAVE })).body.token as string;
const adm = (metodo: 'get' | 'post', ruta: string, token = admin) => request(app)[metodo](`/api/admin/salidas${ruta}`).set('Authorization', `Bearer ${token}`);

const dia = (n: number) => { const d = leerFecha(hoyNegocio())!; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const esDomingo = (f: string) => leerFecha(f)!.getUTCDay() === 0;
/** El próximo día hábil desde `n` días (nunca domingo). */
const habil = (n: number) => (esDomingo(dia(n)) ? dia(n + 1) : dia(n));
const proximoDomingo = () => { let n = 1; while (!esDomingo(dia(n))) n += 1; return dia(n); };

let n = 0;
/** Un pedido de Laura ya terminado; con delivery (dirección en Montclair) o para retirar en el taller. */
async function pedidoTerminado(opc: { traslado?: 'delivery' | 'propio'; estado?: string } = {}) {
  const laura = await prisma.cliente.findUniqueOrThrow({ where: { email: 'laura.mendez@correo.com' } });
  const adminId = (await prisma.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'admin' } })).id;
  const s3 = await prisma.tipoMueble.findUniqueOrThrow({ where: { codigo: 's3' } });
  const dir = await prisma.direccion.create({ data: { clienteId: laura.id, direccion: '48 Park St', ciudad: 'Montclair', latitud: 40.8126, longitud: -74.216 } });
  n += 1;
  const sufijo = String(n).padStart(2, '0');
  const s = await prisma.solicitud.create({
    data: {
      codigo: `SOL-92${sufijo}`, clienteId: laura.id, canal: 'web', telaOpcion: 'trae', estado: 'Atendida', registradoPor: adminId,
      traslado: opc.traslado ?? 'delivery', direccionId: dir.id,
      muebles: { create: [{ orden: 1, tipoMuebleId: s3.id, servicio: 'retapizado' }] },
    },
  });
  const p = await prisma.pedido.create({ data: { codigo: `PED-92${sufijo}`, solicitudId: s.id, clienteId: laura.id, estado: opc.estado ?? 'Terminado', descripcion: 'Sofá de 3 cuerpos', piezas: 7 } });
  await prisma.historialEstadoPedido.create({ data: { pedidoId: p.id, estadoAnterior: 'En producción', estadoNuevo: 'Terminado', motivo: 'Prueba', fecha: new Date(Date.now() - 3 * 86_400_000) } });
  return p.codigo;
}
const porEntregar = async () => (await adm('get', '')).body.porEntregar as { codigo: string; prioridad: string | null; dias: number; ciudad: string; piezas: number }[];
const programar = (pedidos: string[], extra: object = {}) => adm('post', '').send({ fecha: habil(2), horario: 'manana', conductorId, pedidos, ...extra });

beforeAll(async () => {
  admin = await login('admin');
  conductor = await login('conductor');
  conductorId = (await prisma.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'conductor' } })).id;
});
afterAll(() => prisma.$disconnect());

describe('A13 · el pueblo para agrupar', () => {
  it('usa la ciudad; si Google guardó ahí el estado y el código postal, toma el pueblo de la dirección', () => {
    expect(puebloDe('48 Park St', 'Montclair')).toBe('Montclair');
    expect(puebloDe('Newark, Nueva Jersey 07114', 'Nueva Jersey 07114')).toBe('Newark');
    expect(puebloDe('48 Park St, Montclair, NJ 07042', null)).toBe('Montclair');
    expect(puebloDe('Sin datos', null)).toBe('Sin ciudad');
  });
});

describe('A13 Salidas (/api/admin/salidas)', () => {
  it('«Por entregar» son los pedidos terminados con delivery; solo el Administrador', async () => {
    const conDelivery = await pedidoTerminado();
    const retiro = await pedidoTerminado({ traslado: 'propio' });
    const enProduccion = await pedidoTerminado({ estado: 'En producción' });
    expect((await adm('get', '', conductor)).status).toBe(403);
    const r = await adm('get', '');
    expect(r.status).toBe(200);
    expect(r.body.horarios).toEqual([{ id: 'manana', rango: '9:00–12:00' }, { id: 'tarde', rango: '15:00–17:00' }]);
    expect(r.body.conductores).toContainEqual({ id: conductorId, nombre: 'Luis' });
    const codigos = r.body.porEntregar.map((p: { codigo: string }) => p.codigo);
    expect(codigos).toContain(conDelivery);
    expect(codigos).not.toContain(retiro);
    expect(codigos).not.toContain(enProduccion);
    expect(r.body.porEntregar.find((p: { codigo: string }) => p.codigo === conDelivery)).toMatchObject({ ciudad: 'Montclair', ubicacion: { lat: 40.8126, lng: -74.216 }, piezas: 7, saldo: 0, dias: 3, prioridad: null });
  });

  it('programar: desde mañana, nunca domingo, con conductor y solo pedidos terminados con delivery; avisa a los clientes', async () => {
    const a = await pedidoTerminado();
    const b = await pedidoTerminado();
    const retiro = await pedidoTerminado({ traslado: 'propio' });
    expect((await programar([a], { fecha: hoyNegocio() })).status).toBe(400);
    expect((await programar([a], { fecha: proximoDomingo() })).body.mensaje).toMatch(/domingos/);
    expect((await programar([a], { horario: 'noche' })).status).toBe(400);
    expect((await programar([a], { conductorId: 999999 })).status).toBe(400);
    expect((await programar([])).status).toBe(400);
    expect((await programar([a, retiro])).status).toBe(409);

    const r = await programar([b, a]);
    expect(r.status).toBe(201);
    expect(r.body.codigo).toMatch(/^SAL-\d{4}$/);
    const s = await prisma.salida.findUniqueOrThrow({ where: { codigo: r.body.codigo }, include: { pedidos: { orderBy: { orden: 'asc' }, include: { pedido: true } } } });
    expect(s).toMatchObject({ estado: 'Programada', horario: 'manana', conductorId });
    expect(s.pedidos.map((x) => x.pedido.codigo)).toEqual([b, a]); // el orden del recorrido
    // El pedido sigue «Terminado» (no hay estado nuevo) y sale de «Por entregar».
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo: a } })).estado).toBe('Terminado');
    expect((await porEntregar()).map((p) => p.codigo)).not.toContain(a);
    expect((await adm('get', '')).body.programadas.find((x: { codigo: string }) => x.codigo === r.body.codigo).pedidos.map((p: { codigo: string }) => p.codigo)).toEqual([b, a]);
    // Un pedido va en una sola salida a la vez.
    expect((await programar([a])).status).toBe(409);
    // Aviso al cliente con el día y el rango de referencia; bitácora.
    const aviso = await prisma.notificacion.findFirst({ where: { tipo: 'entrega_programada', enlace: { contains: a } } });
    expect(aviso?.mensaje).toMatch(/mañana \(9:00 a 12:00\)/);
    expect(await prisma.bitacora.count({ where: { accion: 'salida_programada', entidadId: s.id } })).toBe(1);
  });

  it('quitar o cancelar antes de salir: vuelven a «Por entregar» como prioridad y se avisa', async () => {
    const a = await pedidoTerminado();
    const b = await pedidoTerminado();
    const c = await pedidoTerminado();
    const { codigo } = (await programar([a, b, c], { horario: 'tarde' })).body;

    expect((await adm('post', `/${codigo}/quitar`).send({ pedido: 'PED-0000' })).status).toBe(404);
    expect((await adm('post', `/${codigo}/quitar`).send({ pedido: b })).status).toBe(200);
    expect((await porEntregar()).find((p) => p.codigo === b)?.prioridad).toBe('Quitado de una salida');
    expect(await prisma.notificacion.count({ where: { tipo: 'entrega_reprogramada', enlace: { contains: b } } })).toBe(1);
    expect(await prisma.salidaPedido.findFirst({ where: { pedido: { codigo: b } } })).toMatchObject({ estado: 'Quitado', motivo: 'Quitado de una salida' }); // RG-03

    expect((await adm('post', `/${codigo}/cancelar`)).status).toBe(200);
    expect((await prisma.salida.findUniqueOrThrow({ where: { codigo } })).estado).toBe('Cancelada');
    const lista = await porEntregar();
    expect(lista.filter((p) => [a, c].includes(p.codigo)).map((p) => p.prioridad)).toEqual(['Salida cancelada', 'Salida cancelada']);
    expect((await adm('post', `/${codigo}/cancelar`)).status).toBe(409);

    // Al entrar en otra salida deja de ser prioridad.
    const otra = (await programar([b])).body.codigo;
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo: b } })).prioridadEntrega).toBeNull();
    // Quitar el último pedido cancela la salida.
    expect((await adm('post', `/${otra}/quitar`).send({ pedido: b })).status).toBe(200);
    expect((await prisma.salida.findUniqueOrThrow({ where: { codigo: otra } })).estado).toBe('Cancelada');
  });

  it('le aparece al repartidor el día de la salida; al iniciar el recorrido queda «En ruta» y ya no se corrige', async () => {
    const a = await pedidoTerminado();
    const b = await pedidoTerminado();
    const { codigo } = (await programar([a, b])).body;
    // El día de la salida (se adelanta la fecha para probar hoy).
    await prisma.salida.update({ where: { codigo }, data: { fecha: leerFecha(hoyNegocio())! } });

    const ruta = (await request(app).get('/api/conductor/ruta').set('Authorization', `Bearer ${conductor}`)).body;
    const entregas = ruta.paradas.filter((p: { tipo: string; codigo: string }) => p.tipo === 'Entrega' && [a, b].includes(p.codigo));
    expect(entregas.map((p: { codigo: string }) => p.codigo)).toEqual([a, b]);
    expect(entregas[0]).toMatchObject({ franja: '9:00–12:00', ciudad: 'Montclair', piezas: 7, saldo: 0, salida: codigo, estado: 'Programado' });
    expect(ruta.enRuta).toBe(false);

    // Valida la carga (decisiones AT): lo que subió de cada pedido queda en la bitácora de la salida.
    const ini = await request(app).post('/api/conductor/salida/iniciar').set('Authorization', `Bearer ${conductor}`).send({ cargas: [{ codigo: a, piezas: 7 }, { codigo: b, piezas: 7 }] });
    expect(ini.body.salidas).toContain(codigo);
    const s = await prisma.salida.findUniqueOrThrow({ where: { codigo } });
    expect(s.estado).toBe('En ruta');
    const bit = await prisma.bitacora.findFirstOrThrow({ where: { accion: 'salida_iniciada', entidadId: s.id } });
    expect((bit.valorNuevo as { carga: unknown[] }).carga).toEqual(expect.arrayContaining([{ pedido: a, piezas: 7 }, { pedido: b, piezas: 7 }]));
    expect((await request(app).get('/api/conductor/ruta').set('Authorization', `Bearer ${conductor}`)).body.enRuta).toBe(true);
    // En ruta: se ve, pero ya no se quita ni se cancela.
    expect((await adm('get', '')).body.programadas.find((x: { codigo: string }) => x.codigo === codigo).estado).toBe('En ruta');
    expect((await adm('post', `/${codigo}/quitar`).send({ pedido: a })).status).toBe(409);
    expect((await adm('post', `/${codigo}/cancelar`)).body.mensaje).toMatch(/ya salió/);
  });

  it('antes del día, el repartidor la ve al consultar otros días, solo para mirar (decisiones AJ)', async () => {
    const a = await pedidoTerminado();
    const b = await pedidoTerminado();
    const r = await programar([a, b]);
    const fecha = habil(2);
    const agenda = (await request(app).get(`/api/conductor/agenda?desde=${fecha}&hasta=${fecha}`).set('Authorization', `Bearer ${conductor}`)).body;
    const d = agenda.dias.find((x: { fecha: string }) => x.fecha === fecha);
    const entregas = d.paradas.filter((p: { tipo: string; codigo: string }) => p.tipo === 'Entrega' && [a, b].includes(p.codigo));
    expect(entregas.map((p: { codigo: string }) => p.codigo)).toEqual([a, b]); // en el orden planificado
    expect(entregas[0]).toMatchObject({ franja: '9:00–12:00', piezas: 7, salida: r.body.codigo, estado: 'Programado' });
    // Hoy no está en su hoja de ruta: se trabaja el día de la salida.
    const hoy = (await request(app).get('/api/conductor/ruta').set('Authorization', `Bearer ${conductor}`)).body;
    expect(hoy.paradas.map((p: { codigo: string }) => p.codigo)).not.toContain(a);
    // Aviso al repartidor (decisiones AM): solo en su campana, con el enlace a ese día.
    const nueva = await prisma.notificacion.findFirst({ where: { usuarioId: conductorId, tipo: 'conductor_salida_nueva', mensaje: { contains: '2 entregas' } }, orderBy: { id: 'desc' } });
    expect(nueva).toMatchObject({ enlace: `/conductor?vista=fecha&f=${fecha}` });
    const campana = (await request(app).get('/api/notificaciones').set('Authorization', `Bearer ${conductor}`)).body;
    expect(campana.notificaciones.some((x: { id: number }) => x.id === nueva!.id)).toBe(true);
    // Una salida cancelada ya no se ve.
    await adm('post', `/${r.body.codigo}/cancelar`);
    expect(await prisma.notificacion.count({ where: { usuarioId: conductorId, tipo: 'conductor_salida_cambio', titulo: { startsWith: 'Se canceló su salida' }, id: { gt: nueva!.id } } })).toBeGreaterThan(0);
    const otra = (await request(app).get(`/api/conductor/agenda?desde=${fecha}&hasta=${fecha}`).set('Authorization', `Bearer ${conductor}`)).body;
    expect(otra.dias.flatMap((x: { paradas: { codigo: string }[] }) => x.paradas).map((p: { codigo: string }) => p.codigo)).not.toContain(a);
  });
});

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]);
const cli = async () => login('laura.mendez@correo.com');
const enCurso = async (token: string, codigo: string) => ((await request(app).get('/api/solicitudes/pedidos/en-curso').set('Authorization', `Bearer ${token}`)).body as { codigo: string; entrega: { fecha: string; rango: string; puedeAvisar: boolean; enRuta: boolean } | null }[]).find((p) => p.codigo === codigo);
const noEstare = (token: string, codigo: string, motivo?: string) => request(app).post(`/api/solicitudes/pedidos/${codigo}/no-estare`).set('Authorization', `Bearer ${token}`).send({ motivo });

describe('W7 «No estaré» del cliente (decisiones AD)', () => {
  it('ve su entrega programada y puede avisar que no estará: vuelve a «Por entregar» como prioridad', async () => {
    const laura = await cli();
    const a = await pedidoTerminado();
    const b = await pedidoTerminado();
    const { codigo } = (await programar([a, b], { fecha: habil(3) })).body;
    expect((await enCurso(laura, a))?.entrega).toMatchObject({ fecha: habil(3), rango: '9:00–12:00', puedeAvisar: true, enRuta: false });

    expect((await noEstare(admin, a)).status).toBe(403); // solo el cliente
    expect((await noEstare(laura, 'PED-0000')).status).toBe(404);
    expect((await noEstare(laura, a, 'Viajo ese día')).status).toBe(200);
    expect((await enCurso(laura, a))?.entrega).toBeNull();
    expect((await porEntregar()).find((p) => p.codigo === a)?.prioridad).toBe('Pidió otra fecha');
    expect(await prisma.notificacion.count({ where: { tipo: 'despacho_no_estara', mensaje: { contains: 'Viajo ese día' } } })).toBeGreaterThan(0);
    expect((await noEstare(laura, a)).status).toBe(409); // ya no tiene entrega programada
    expect((await prisma.salida.findUniqueOrThrow({ where: { codigo } })).estado).toBe('Programada'); // b sigue

    // Pasado el plazo (24 h antes del horario), ya no: debe llamar al taller.
    await prisma.salida.update({ where: { codigo }, data: { fecha: leerFecha(dia(1))! } });
    if (Date.now() > Date.parse(`${dia(1)}T13:00:00Z`) - 24 * 3_600_000) {
      expect((await enCurso(laura, b))?.entrega?.puedeAvisar).toBe(false);
      expect((await noEstare(laura, b)).body.mensaje).toMatch(/plazo/);
    }
  });
});

describe('D4 Registrar la entrega, sin firma (decisiones AD)', () => {
  const entregar = (id: number, datos: object, fotos = 1, token = conductor) => {
    const r = request(app).post(`/api/conductor/entregas/${id}`).set('Authorization', `Bearer ${token}`).field('datos', JSON.stringify(datos));
    for (let i = 0; i < fotos; i += 1) r.attach('fotos', JPG, { filename: `entrega${i}.jpg`, contentType: 'image/jpeg' });
    return r;
  };
  const parada = async (codigoSalida: string, pedido: string) => (await prisma.salidaPedido.findFirstOrThrow({ where: { salida: { codigo: codigoSalida }, pedido: { codigo: pedido } } })).id;

  it('entregada: piezas y foto (sin firma); el pedido pasa por «En reparto» a «Entregado»', async () => {
    const a = await pedidoTerminado();
    const { codigo } = (await programar([a])).body;
    const id = await parada(codigo, a);
    expect((await entregar(id, { resultado: 'entregada', piezas: [{ nombre: 'Sofá', cantidad: 7 }] })).status).toBe(409); // solo las de hoy
    await prisma.salida.update({ where: { codigo }, data: { fecha: leerFecha(hoyNegocio())! } });

    expect((await entregar(id, { resultado: 'entregada', piezas: [{ nombre: 'Sofá', cantidad: 7 }] }, 0)).status).toBe(400); // la foto es la prueba
    expect((await entregar(id, { resultado: 'entregada', piezas: [] })).status).toBe(400);
    // Zelle ya no pide la captura (decisiones AL): no se rechaza por eso, solo porque este pedido no tiene cotización.
    expect((await entregar(id, { resultado: 'entregada', piezas: [{ nombre: 'Sofá', cantidad: 7 }], cobro: { metodo: 'zelle', monto: 50 } })).body.mensaje).not.toMatch(/captura/i);
    expect((await entregar(id, { resultado: 'entregada', piezas: [{ nombre: 'Sofá', cantidad: 7 }], cobro: { metodo: 'efectivo', monto: 50 } })).status).toBe(409); // sin cotización no hay cobro

    expect((await entregar(id, { resultado: 'entregada', piezas: [{ nombre: 'Sofá', cantidad: 7 }] }, 2)).status).toBe(200);
    const p = await prisma.pedido.findUniqueOrThrow({ where: { codigo: a }, include: { historial: { orderBy: { id: 'asc' } } } });
    expect(p.estado).toBe('Entregado');
    expect(p.historial.map((h) => h.estadoNuevo).slice(-2)).toEqual(['En reparto', 'Entregado']);
    expect((await prisma.salida.findUniqueOrThrow({ where: { codigo } })).estado).toBe('En ruta'); // salió sola al registrar
    // La ficha del pedido (A6b) muestra la entrega: en qué salida, cuándo y quién la registró.
    const ficha = (await request(app).get(`/api/admin/pedidos/${a}`).set('Authorization', `Bearer ${admin}`)).body;
    expect(ficha.entrega).toMatchObject({ salida: codigo, estado: 'Entregado', registradoEn: hoyNegocio(), quien: 'Luis' });
    expect(await prisma.fotoPedido.count({ where: { pedidoId: p.id, tipo: 'entrega' } })).toBe(2);
    expect(await prisma.pedidoPieza.count({ where: { pedidoId: p.id, momento: 'entrega' } })).toBe(1);
    expect(await prisma.notificacion.count({ where: { tipo: 'pedido_avance', titulo: { contains: `Pedido entregado · ${a}` } } })).toBe(1);
    expect((await entregar(id, { resultado: 'entregada', piezas: [{ nombre: 'Sofá', cantidad: 7 }] })).status).toBe(409); // una sola vez

    const ruta = (await request(app).get('/api/conductor/ruta').set('Authorization', `Bearer ${conductor}`)).body;
    expect(ruta.paradas.find((x: { codigo: string }) => x.codigo === a)).toMatchObject({ tipo: 'Entrega', estado: 'Realizado', resultado: { piezas: 7, fotos: 2, quien: 'Luis', lista: [{ nombre: 'Sofá', cantidad: 7, agregada: false }], fotosUrls: ['/prueba/x', '/prueba/x'], cobro: null } });
  });

  it('no se pudo entregar: vuelve a «Terminado» y a «Por entregar» como prioridad', async () => {
    const a = await pedidoTerminado();
    const { codigo } = (await programar([a])).body;
    await prisma.salida.update({ where: { codigo }, data: { fecha: leerFecha(hoyNegocio())! } });
    const id = await parada(codigo, a);
    expect((await entregar(id, { resultado: 'fallida', incidencia: 'Llovía' }, 0)).status).toBe(400);
    expect((await entregar(id, { resultado: 'fallida', incidencia: 'Cliente ausente', detalle: 'Nadie abrió' }, 0)).status).toBe(200);
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo: a } })).estado).toBe('Terminado');
    expect((await porEntregar()).find((p) => p.codigo === a)?.prioridad).toBe('No se pudo entregar');
    expect(await prisma.salidaPedido.findUniqueOrThrow({ where: { id } })).toMatchObject({ estado: 'No entregado', incidencia: 'Cliente ausente', detalle: 'Nadie abrió' });
  });
});

describe('D2b sacar de la ruta y D5 cerrar el día (decisiones AE)', () => {
  const cd = (ruta: string) => request(app).post(`/api/conductor${ruta}`).set('Authorization', `Bearer ${conductor}`);
  const entregar = (id: number, datos: object) => request(app).post(`/api/conductor/entregas/${id}`).set('Authorization', `Bearer ${conductor}`)
    .field('datos', JSON.stringify(datos)).attach('fotos', JPG, { filename: 'entrega.jpg', contentType: 'image/jpeg' });
  const parada = async (codigoSalida: string, pedido: string) => (await prisma.salidaPedido.findFirstOrThrow({ where: { salida: { codigo: codigoSalida }, pedido: { codigo: pedido } } })).id;

  it('sacar de la ruta: faltan piezas al cargar; vuelve a «Por entregar» como prioridad y se avisa', async () => {
    const a = await pedidoTerminado();
    const { codigo } = (await programar([a])).body;
    const id = await parada(codigo, a);
    expect((await cd(`/entregas/${id}/sacar`).send({ motivo: 'Falta un cojín' })).status).toBe(409); // solo las de hoy
    await prisma.salida.update({ where: { codigo }, data: { fecha: leerFecha(hoyNegocio())! } });
    expect((await request(app).post(`/api/conductor/entregas/${id}/sacar`).set('Authorization', `Bearer ${admin}`)).status).toBe(403);
    expect((await cd(`/entregas/${id}/sacar`).send({ motivo: 'Falta un cojín' })).status).toBe(200);
    expect(await prisma.salidaPedido.findUniqueOrThrow({ where: { id } })).toMatchObject({ estado: 'Quitado', motivo: 'Faltan piezas', detalle: 'Falta un cojín' });
    expect((await prisma.pedido.findUniqueOrThrow({ where: { codigo: a } })).estado).toBe('Terminado');
    expect((await porEntregar()).find((p) => p.codigo === a)?.prioridad).toBe('No se pudo entregar');
    expect(await prisma.notificacion.count({ where: { tipo: 'despacho_sacado', titulo: { contains: a } } })).toBeGreaterThan(0);
    expect((await cd(`/entregas/${id}/sacar`)).status).toBe(409); // ya salió de la ruta
  });

  it('cerrar el día: solo con todo registrado; la salida queda «Cerrada», deja de verse y llega el resumen', async () => {
    // Lo que dejaron pendiente las pruebas anteriores de hoy se saca, para empezar limpio.
    const hoy = leerFecha(hoyNegocio())!;
    for (const x of await prisma.salidaPedido.findMany({ where: { estado: 'Asignado', salida: { fecha: hoy, conductorId } } })) await cd(`/entregas/${x.id}/sacar`);

    const a = await pedidoTerminado();
    const b = await pedidoTerminado();
    const { codigo } = (await programar([a, b])).body;
    await prisma.salida.update({ where: { codigo }, data: { fecha: hoy } });
    expect((await entregar(await parada(codigo, a), { resultado: 'entregada', piezas: [{ nombre: 'Sofá', cantidad: 7 }] })).status).toBe(200);
    const pendiente = await cd('/salida/cerrar');
    expect(pendiente.status).toBe(409);
    expect(pendiente.body.mensaje).toContain(b);

    expect((await entregar(await parada(codigo, b), { resultado: 'fallida', incidencia: 'Cliente ausente' })).status).toBe(200);
    const r = await cd('/salida/cerrar');
    expect(r.status).toBe(200);
    expect(r.body.salidas).toContain(codigo);
    expect(r.body).toMatchObject({ entregadas: expect.any(Number), noEntregadas: expect.any(Number) });
    expect(await prisma.salida.findUniqueOrThrow({ where: { codigo } })).toMatchObject({ estado: 'Cerrada', cerradaEn: expect.any(Date) });
    expect((await adm('get', '')).body.programadas.some((x: { codigo: string }) => x.codigo === codigo)).toBe(false);
    expect(await prisma.notificacion.count({ where: { tipo: 'despacho_cierre' } })).toBeGreaterThan(0);
    expect(await prisma.bitacora.count({ where: { accion: 'salida_cerrada' } })).toBeGreaterThan(0);
    // Sin salidas abiertas, cerrar otra vez no hace nada.
    expect((await cd('/salida/cerrar')).body.salidas).toEqual([]);
  });
});

