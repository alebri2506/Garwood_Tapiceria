import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import type { Correo, MensajeCorreo } from '../src/shared/infrastructure/correo.js';
import type { AlmacenArchivos } from '../src/shared/infrastructure/archivos.js';
import { hoyNegocio } from '../src/modules/comercial/domain/calendario.js';
import { enNY, estadoTurnoCliente, instanteNY, reprogramacionesDelCliente, sumarDias, textoAnticipacion, turnosDe } from '../src/modules/comercial/domain/agenda.js';
import { unlink } from 'node:fs/promises';

class CorreoEnMemoria implements Correo {
  enviados: MensajeCorreo[] = [];
  async enviar(m: MensajeCorreo) {
    this.enviados.push(m);
  }
}
const correo = new CorreoEnMemoria();
const almacen: AlmacenArchivos = {
  async guardar(a, carpeta) {
    await unlink(a.path);
    return `${carpeta}/${Math.random().toString(36).slice(2)}.jpg`;
  },
  async eliminar() {},
  async urlTemporal(ruta) {
    return `/prueba/${ruta}`;
  },
};
const app = crearApp({ correo, almacen });
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0rest-of-image')]);
const CLAVE = process.env.SEED_CONTRASENA!;

let cliente = '', admin = '', clienteId = 0;
let catalogo: { tiposMueble: { id: number; codigo: string }[]; telas: { id: number }[] };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const login = async (identificador: string) => (await request(app).post('/api/auth/login').send({ identificador, contrasena: CLAVE })).body.token as string;

function enviar(datos: unknown, token = cliente, conFoto = true, ruta = '/api/solicitudes') {
  const r = request(app).post(ruta).set(auth(token)).field('datos', JSON.stringify(datos));
  if (conFoto) r.attach('mueble_0', JPG, { filename: 'frente.jpg', contentType: 'image/jpeg' });
  return r;
}
const mueble = () => ({ tipoMuebleId: catalogo.tiposMueble.find((t) => t.codigo === 'ar')!.id, servicio: 'retapizado', cantidad: 1, modoTela: 'una', telas: [{ materialId: catalogo.telas[0]!.id }] });
const conCita = (tela: 'local' | 'domicilio') => ({ muebles: [{ ...mueble(), telas: [] }], tela, mismaTela: true, telaDescripcion: 'Azul marino, suave' });
const VISITA = { tipo: 'nueva', texto: '48 Elm St, Montclair, NJ', guardar: false };

/**
 * Solicitud de Laura que espera turno: la registra el Administrador (por teléfono no se agenda en el mismo paso),
 * así se prueban las citas que se agendan después.
 */
const enEspera = (tela: 'local' | 'domicilio') =>
  enviar({ cliente: { id: clienteId }, canal: 'telefono', esperaFotos: false, avisar: false, solicitud: conCita(tela) }, admin, true, '/api/admin/solicitudes');

/** Primer turno libre (local) u hora de visita libre (domicilio) según la API. */
async function primerLibre(tipo: 'local' | 'domicilio') {
  const r = await request(app).get(`/api/citas/disponibilidad?tipo=${tipo}&dias=30`).set(auth(cliente));
  for (const d of r.body.dias) {
    if (tipo === 'local') { const t = d.turnos.find((x: { libre: boolean }) => x.libre); if (t) return { fecha: d.fecha, hora: t.hora }; }
    else { const h = d.horas.find((x: { libre: boolean }) => x.libre); if (h) return { fecha: d.fecha, hora: h.hora }; }
  }
  throw new Error('sin turnos libres');
}

beforeAll(async () => {
  cliente = await login('laura.mendez@correo.com');
  admin = await login('admin');
  clienteId = (await prisma.usuario.findFirstOrThrow({ where: { email: 'laura.mendez@correo.com' } })).clienteId!;
  catalogo = (await request(app).get('/api/solicitudes/catalogo').set(auth(cliente))).body;
});
afterAll(() => prisma.$disconnect());

describe('CU-C03 agenda', () => {
  it('arma los turnos de 30 min dentro de cada franja y convierte la hora de Nueva Jersey', () => {
    expect(turnosDe('09:30-12:00', 30)).toEqual(['09:30', '10:00', '10:30', '11:00', '11:30']);
    expect(turnosDe('15:00-17:00', 30)).toHaveLength(4);
    expect(instanteNY('2026-11-09', '10:00').toISOString()).toBe('2026-11-09T15:00:00.000Z'); // invierno: UTC−5
    expect(instanteNY('2026-07-06', '10:00').toISOString()).toBe('2026-07-06T14:00:00.000Z'); // verano: UTC−4
    expect(enNY(new Date('2026-11-09T15:00:00Z'))).toEqual({ fecha: '2026-11-09', hora: '10:00' });
  });

  it('no ofrece domingos ni feriados, y las visitas empiezan mañana', async () => {
    const r = await request(app).get('/api/citas/disponibilidad?tipo=domicilio&dias=14').set(auth(cliente));
    expect(r.status).toBe(200);
    expect(r.body.desde).toBe(sumarDias(hoyNegocio(), 1));
    for (const d of r.body.dias) {
      if (new Date(`${d.fecha}T00:00:00Z`).getUTCDay() === 0) expect(d.cerrado).toBe(true);
    }
  });
});

describe('Decisiones BB · anticipación de la cita en el local', () => {
  it('el turno vale si empieza al menos la anticipación después de ahora (hora de Nueva Jersey)', () => {
    const ahora = instanteNY('2026-12-14', '10:59');
    expect(estadoTurnoCliente('2026-12-14', '11:00', ahora, 120)).toBe('muy_pronto');
    expect(estadoTurnoCliente('2026-12-14', '12:58', ahora, 120)).toBe('muy_pronto');
    expect(estadoTurnoCliente('2026-12-14', '12:59', ahora, 120)).toBe('a_tiempo'); // justo en el límite
    expect(estadoTurnoCliente('2026-12-14', '15:00', ahora, 120)).toBe('a_tiempo');
    expect(estadoTurnoCliente('2026-12-14', '10:30', ahora, 120)).toBe('pasado');
    expect(estadoTurnoCliente('2026-12-14', '10:59', ahora, 0)).toBe('pasado'); // el que ya empezó nunca vale
    expect(estadoTurnoCliente('2026-12-14', '11:00', ahora, 0)).toBe('a_tiempo');
    expect(estadoTurnoCliente('2026-12-15', '09:30', instanteNY('2026-12-14', '23:00'), 720)).toBe('muy_pronto'); // cruza la medianoche
    expect(textoAnticipacion(120)).toBe('2 horas');
    expect(textoAnticipacion(60)).toBe('1 hora');
    expect(textoAnticipacion(90)).toBe('90 minutos');
  });

  it('el cliente no ve ni puede tomar un turno muy próximo; el Administrador sí puede agendarlo', async () => {
    expect(await prisma.parametro.findUnique({ where: { clave: 'cita.anticipacion_min' } })).toMatchObject({ valor: '120' });
    // Un día con 11:00 y 15:00 libres; se simula que son las 10:59 de ese día.
    const r = await request(app).get(`/api/citas/disponibilidad?tipo=local&desde=${sumarDias(hoyNegocio(), 2)}&dias=30`).set(auth(admin));
    const libre = (d: { turnos: { hora: string; libre: boolean }[] }, h: string) => d.turnos.some((t) => t.hora === h && t.libre);
    const dia = r.body.dias.find((d: { turnos: { hora: string; libre: boolean }[] }) => libre(d, '11:00') && libre(d, '15:00'));
    const a = await enEspera('local');
    vi.useFakeTimers({ toFake: ['Date'], now: instanteNY(dia.fecha, '10:59') });
    try {
      // Con el reloj adelantado, las sesiones de antes ya vencieron: se vuelve a iniciar sesión.
      const [cliente, admin] = [await login('laura.mendez@correo.com'), await login('admin')];
      const turnos = async (token: string) => (await request(app).get(`/api/citas/disponibilidad?tipo=local&desde=${dia.fecha}&dias=1`).set(auth(token))).body.dias[0];
      const delCliente = await turnos(cliente);
      expect(libre(delCliente, '11:00')).toBe(false);
      expect(libre(delCliente, '11:30')).toBe(false);
      expect(libre(delCliente, '15:00')).toBe(true);
      expect(libre(await turnos(admin), '11:00')).toBe(true);

      const pronto = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', fecha: dia.fecha, hora: '11:00' });
      expect(pronto.status).toBe(400);
      expect(pronto.body.mensaje).toMatch(/al menos 2 horas de anticipación/);

      const delAdmin = await request(app).post('/api/citas').set(auth(admin)).send({ solicitud: a.body.codigo, tipo: 'local', fecha: dia.fecha, hora: '11:00' });
      expect(delAdmin.status).toBe(201);
      await request(app).post(`/api/citas/${delAdmin.body.id}/cancelar`).set(auth(admin));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Decisiones BB.6/BB.7 · el cliente reprograma una vez y hasta 2 horas antes', () => {
  it('cuenta solo las reprogramaciones que registró el cliente', () => {
    const c = (estado: string, delCliente: boolean) => ({ estado, delCliente });
    expect(reprogramacionesDelCliente([c('Programada', true)])).toBe(0);
    expect(reprogramacionesDelCliente([c('Reprogramada', true), c('Programada', true)])).toBe(1);
    expect(reprogramacionesDelCliente([c('Reprogramada', true), c('Programada', false)])).toBe(0); // la movió el taller
    expect(reprogramacionesDelCliente([c('Reprogramada', false), c('Reprogramada', true), c('Programada', true)])).toBe(2);
    expect(reprogramacionesDelCliente([c('No asistió', true), c('Programada', true)])).toBe(0); // eso es por inasistencia
  });

  it('una vez por su cuenta; después solo el taller la mueve, y lo que mueve el taller no cuenta', async () => {
    expect(await prisma.parametro.findUnique({ where: { clave: 'cita.reprogramaciones_cliente' } })).toMatchObject({ valor: '1' });
    const a = await enEspera('local');
    const c1 = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', ...(await primerLibre('local')) });
    expect(c1.status).toBe(201);
    const detalle = async (codigo: string) => (await request(app).get(`/api/solicitudes/${codigo}`).set(auth(cliente))).body;
    expect((await detalle(a.body.codigo)).cambiosCliente).toMatchObject({ usadas: 0, maximo: 1, anticipacionMin: 120 });

    const r1 = await request(app).post(`/api/citas/${c1.body.id}/reprogramar`).set(auth(cliente)).send(await primerLibre('local'));
    expect(r1.status).toBe(200);
    expect((await detalle(a.body.codigo)).cambiosCliente).toMatchObject({ usadas: 1, maximo: 1 });
    const r2 = await request(app).post(`/api/citas/${r1.body.id}/reprogramar`).set(auth(cliente)).send(await primerLibre('local'));
    expect(r2.status).toBe(400);
    expect(r2.body.mensaje).toMatch(/Ya usó su reprogramación/);
    const delTaller = await request(app).post(`/api/citas/${r1.body.id}/reprogramar`).set(auth(admin)).send(await primerLibre('local'));
    expect(delTaller.status).toBe(200);
    await request(app).post(`/api/citas/${delTaller.body.id}/cancelar`).set(auth(admin));

    // Si la movió el taller, el cliente conserva su reprogramación.
    const b = await enEspera('local');
    const c2 = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: b.body.codigo, tipo: 'local', ...(await primerLibre('local')) });
    const movida = await request(app).post(`/api/citas/${c2.body.id}/reprogramar`).set(auth(admin)).send(await primerLibre('local'));
    expect((await detalle(b.body.codigo)).cambiosCliente.usadas).toBe(0);
    const propia = await request(app).post(`/api/citas/${movida.body.id}/reprogramar`).set(auth(cliente)).send(await primerLibre('local'));
    expect(propia.status).toBe(200);
    await request(app).post(`/api/citas/${propia.body.id}/cancelar`).set(auth(cliente));
  });

  it('a menos de 2 horas del turno el cliente ya no reprograma ni cancela; el taller sí', async () => {
    const r = await request(app).get(`/api/citas/disponibilidad?tipo=local&desde=${sumarDias(hoyNegocio(), 2)}&dias=30`).set(auth(admin));
    const libre = (d: { turnos: { hora: string; libre: boolean }[] }, h: string) => d.turnos.some((t) => t.hora === h && t.libre);
    const dia = r.body.dias.find((d: { turnos: { hora: string; libre: boolean }[] }) => ['11:30', '15:00', '15:30'].every((h) => libre(d, h)));
    const a = await enEspera('local');
    const cita = await request(app).post('/api/citas').set(auth(admin)).send({ solicitud: a.body.codigo, tipo: 'local', fecha: dia.fecha, hora: '11:30' });
    expect(cita.status).toBe(201);
    vi.useFakeTimers({ toFake: ['Date'], now: instanteNY(dia.fecha, '10:59') });
    try {
      const [cliente, admin] = [await login('laura.mendez@correo.com'), await login('admin')];
      const d = (await request(app).get(`/api/solicitudes/${a.body.codigo}`).set(auth(cliente))).body;
      expect(d.cambiosCliente.hasta).toBe(instanteNY(dia.fecha, '09:30').toISOString());
      const rep = await request(app).post(`/api/citas/${cita.body.id}/reprogramar`).set(auth(cliente)).send({ fecha: dia.fecha, hora: '15:00' });
      expect(rep.status).toBe(400);
      expect(rep.body.mensaje).toMatch(/hasta 2 horas antes del turno/);
      expect((await request(app).post(`/api/citas/${cita.body.id}/cancelar`).set(auth(cliente))).status).toBe(400);
      const delTaller = await request(app).post(`/api/citas/${cita.body.id}/reprogramar`).set(auth(admin)).send({ fecha: dia.fecha, hora: '15:30' });
      expect(delTaller.status).toBe(200);
      // A las 10:59 faltan más de 2 horas para las 15:30: el cliente sí puede cancelarla.
      expect((await request(app).post(`/api/citas/${delTaller.body.id}/cancelar`).set(auth(cliente))).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('CU-C04 cita en el local', () => {
  it('agenda, no deja tomar el mismo turno dos veces, reprograma y cancela', async () => {
    const a = await enEspera('local');
    expect(a.body.estado).toBe('En espera de cita');
    const b = await enEspera('local');
    const turno = await primerLibre('local');

    correo.enviados = [];
    const c1 = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', ...turno });
    expect(c1.status).toBe(201);
    expect(c1.body).toMatchObject({ estado: 'Programada', fecha: turno.fecha, hora: turno.hora });
    expect(correo.enviados.some((m) => m.asunto.includes('quedó programada'))).toBe(true);

    const ocupado = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: b.body.codigo, tipo: 'local', ...turno });
    expect(ocupado.status).toBe(409);

    const doble = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', ...turno });
    expect(doble.status).toBe(409);

    const otroTurno = await primerLibre('local');
    const rep = await request(app).post(`/api/citas/${c1.body.id}/reprogramar`).set(auth(cliente)).send(otroTurno);
    expect(rep.status).toBe(200);
    expect(rep.body.hora).toBe(otroTurno.hora);
    expect((await prisma.cita.findUniqueOrThrow({ where: { id: c1.body.id } })).estado).toBe('Reprogramada');

    const can = await request(app).post(`/api/citas/${rep.body.id}/cancelar`).set(auth(cliente));
    expect(can.body.estado).toBe('Cancelada');
    expect((await prisma.solicitud.findUniqueOrThrow({ where: { codigo: a.body.codigo } })).estado).toBe('En espera de cita');
  });

  it('rechaza turnos fuera de la agenda, el tipo equivocado y las solicitudes de otro cliente', async () => {
    const a = await enEspera('local');
    const turno = await primerLibre('local');
    expect((await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', fecha: turno.fecha, hora: '13:00' })).body.mensaje).toMatch(/turnos de la agenda/);
    expect((await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'domicilio', fecha: turno.fecha, hora: '10:00' })).body.mensaje).toMatch(/ver las telas en el local/);

    const otro = await request(app).post('/api/auth/registro').send({ tipoPersona: 'persona', nombres: 'Otra', apellidos: 'Clienta', email: `otra${Date.now()}@prueba.test`, telefono: '+19735550111', contrasena: 'Clave2026', avisosCorreo: true });
    const ajena = await request(app).post('/api/citas').set(auth(otro.body.token)).send({ solicitud: a.body.codigo, tipo: 'local', ...turno });
    expect(ajena.status).toBe(404);
  });

  it('una sola reprogramación por inasistencia; tras la segunda falta decide el Administrador (A2f)', async () => {
    const a = await enEspera('local');
    const t1 = await primerLibre('local');
    const c1 = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', ...t1 });
    const r1 = await request(app).post(`/api/citas/${c1.body.id}/resultado`).set(auth(admin)).send({ resultado: 'no_asistio' });
    expect(r1.body).toMatchObject({ cita: 'No asistió', inasistencias: 1, puedeReprogramar: true });

    const t2 = await primerLibre('local');
    const c2 = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', ...t2 });
    expect(c2.status).toBe(201);
    expect(c2.body.reprogramaciones).toBe(1);
    const r2 = await request(app).post(`/api/citas/${c2.body.id}/resultado`).set(auth(admin)).send({ resultado: 'no_asistio' });
    expect(r2.body).toMatchObject({ inasistencias: 2, puedeReprogramar: false });
    // No vence sola: el cliente ya no puede reagendar, pero el taller puede ofrecerle un último turno.
    expect((await prisma.solicitud.findUniqueOrThrow({ where: { codigo: a.body.codigo } })).estado).toBe('En espera de cita');
    const t3 = await primerLibre('local');
    expect((await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'local', ...t3 })).body.mensaje).toMatch(/comuníquese con el taller/);

    // Con una cita programada no se puede dar por vencida; sin ella, sí.
    const ultimo = await request(app).post('/api/citas').set(auth(admin)).send({ solicitud: a.body.codigo, tipo: 'local', ...t3 });
    expect(ultimo.status).toBe(201);
    expect((await request(app).post(`/api/admin/solicitudes/${a.body.codigo}/vencer`).set(auth(admin))).status).toBe(400);
    await request(app).post(`/api/citas/${ultimo.body.id}/cancelar`).set(auth(admin));
    correo.enviados = [];
    const v = await request(app).post(`/api/admin/solicitudes/${a.body.codigo}/vencer`).set(auth(admin));
    expect(v.body.estado).toBe('Vencida');
    expect(correo.enviados.some((m) => m.asunto.includes('venció'))).toBe(true);

    // El cliente no puede marcar resultados.
    expect((await request(app).post(`/api/citas/${c2.body.id}/resultado`).set(auth(cliente)).send({ resultado: 'atendida' })).status).toBe(403);
  });
});

describe('CU-C04 visita a domicilio', () => {
  it('ofrece visitas de 1 hora que empiezan cada 30 min como la Agenda, desde mañana y sin domingos', async () => {
    const r = await request(app).get('/api/citas/disponibilidad?tipo=domicilio&dias=14').set(auth(cliente));
    expect(r.status).toBe(200);
    expect(r.body.horas).toEqual(['09:30', '10:00', '10:30', '11:00', '15:00', '15:30', '16:00']);
    expect(r.body.duracionMin).toBe(60);
    expect(r.body.dias[0].fecha > hoyNegocio()).toBe(true);
    const mas1h = (h: string) => { const t = +h.slice(0, 2) * 60 + +h.slice(3) + 60; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    for (const d of r.body.dias) {
      if (new Date(`${d.fecha}T00:00:00Z`).getUTCDay() === 0) expect(d.cerrado).toBeTruthy();
      for (const h of d.horas) expect(h.hasta).toBe(mas1h(h.hora));
    }
  });

  it('el cliente agenda por día y hora con la dirección; la hora queda ocupada para otros y marca atendida', async () => {
    const a = await enEspera('domicilio');
    const hora = await primerLibre('domicilio');
    const sinDir = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'domicilio', ...hora });
    expect(sinDir.body.mensaje).toMatch(/dónde lo visitamos/);
    const sinHora = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'domicilio', fecha: hora.fecha, franja: 'manana', direccion: VISITA });
    expect(sinHora.body.mensaje).toMatch(/día y la hora de la visita/);
    const fuera = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'domicilio', fecha: hora.fecha, hora: '11:30', direccion: VISITA });
    expect(fuera.body.mensaje).toMatch(/horario de visitas/);

    const c = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: a.body.codigo, tipo: 'domicilio', ...hora, direccion: { tipo: 'nueva', texto: '48 Elm St, Montclair, NJ', guardar: false } });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ tipo: 'domicilio', hora: hora.hora, franja: hora.hora < '12:00' ? 'manana' : 'tarde', duracionMin: 60 });

    // La misma hora ya no está libre para otra visita.
    const dispo = await request(app).get(`/api/citas/disponibilidad?tipo=domicilio&desde=${hora.fecha}&dias=1`).set(auth(cliente));
    expect(dispo.body.dias[0].horas.find((x: { hora: string }) => x.hora === hora.hora)).toMatchObject({ libre: false, motivo: 'Hora ocupada' });
    const b = await enEspera('domicilio');
    const otra = await request(app).post('/api/citas').set(auth(cliente)).send({ solicitud: b.body.codigo, tipo: 'domicilio', ...hora, direccion: VISITA });
    expect(otra.status).toBe(409);

    // Se atiende el día de la visita (decisiones L.2.11): se lleva la visita a hoy para marcarla.
    await prisma.cita.update({ where: { id: c.body.id }, data: { fechaHora: instanteNY(hoyNegocio(), hora.hora) } });
    const at = await request(app).post(`/api/citas/${c.body.id}/resultado`).set(auth(admin)).send({ resultado: 'atendida' });
    expect(at.body.cita).toBe('Atendida');
    expect((await prisma.solicitud.findUniqueOrThrow({ where: { codigo: a.body.codigo } })).estado).toBe('Atendida');
  });
});

describe('A2 · agenda del Administrador', () => {
  /** Primer día con dos turnos seguidos libres (para una visita de 1 hora). */
  async function dosTurnosSeguidos() {
    const r = await request(app).get('/api/citas/disponibilidad?tipo=local&dias=30').set(auth(cliente));
    for (const d of r.body.dias.slice(1)) {
      const libres = d.turnos.filter((x: { libre: boolean }) => x.libre).map((x: { hora: string }) => x.hora);
      const i = libres.findIndex((h: string) => libres.includes(`${String(+h.slice(0, 2) + (h.endsWith('30') ? 1 : 0)).padStart(2, '0')}:${h.endsWith('30') ? '00' : '30'}`) && h >= '15:00');
      if (i >= 0) return { fecha: d.fecha as string, hora: libres[i] as string };
    }
    throw new Error('sin turnos seguidos');
  }

  it('el Administrador agenda una visita a una hora: ocupa 1 hora de turnos del local', async () => {
    const s = await enEspera('domicilio');
    const t = await dosTurnosSeguidos();
    const c = await request(app).post('/api/citas').set(auth(admin)).send({ solicitud: s.body.codigo, tipo: 'domicilio', ...t, direccion: VISITA });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ tipo: 'domicilio', hora: t.hora, franja: 'tarde', duracionMin: 60 });

    const dispo = await request(app).get(`/api/citas/disponibilidad?tipo=local&desde=${t.fecha}&dias=1`).set(auth(cliente));
    const turnos = dispo.body.dias[0].turnos;
    const i = turnos.findIndex((x: { hora: string }) => x.hora === t.hora);
    expect(turnos[i].libre).toBe(false);
    expect(turnos[i + 1].libre).toBe(false);

    const semana = await request(app).get(`/api/admin/agenda?desde=${t.fecha}`).set(auth(admin));
    expect(semana.status).toBe(200);
    expect(semana.body.dias).toHaveLength(6);
    expect(semana.body.citas.find((x: { id: number }) => x.id === c.body.id)).toMatchObject({ hora: t.hora, solicitud: { codigo: s.body.codigo, telaDescripcion: 'Azul marino, suave' } });
    expect((await request(app).get('/api/admin/agenda').set(auth(cliente))).status).toBe(403);
  });

  it('bloquea turnos libres y no deja bloquear los que tienen cita', async () => {
    const t = await primerLibre('local');
    const r = await request(app).post('/api/admin/agenda/bloqueos').set(auth(admin)).send({ bloques: [t], motivo: 'Compras' });
    expect(r.status).toBe(201);
    const dispo = await request(app).get(`/api/citas/disponibilidad?tipo=local&desde=${t.fecha}&dias=1`).set(auth(cliente));
    expect(dispo.body.dias[0].turnos.find((x: { hora: string }) => x.hora === t.hora).libre).toBe(false);
    expect((await request(app).post('/api/admin/agenda/bloqueos').set(auth(admin)).send({ bloques: [t] })).body.mensaje).toMatch(/ya está bloqueado/);

    const s = await enEspera('local');
    const t2 = await primerLibre('local');
    await request(app).post('/api/citas').set(auth(admin)).send({ solicitud: s.body.codigo, tipo: 'local', ...t2 });
    expect((await request(app).post('/api/admin/agenda/bloqueos').set(auth(admin)).send({ bloques: [t2] })).body.mensaje).toMatch(/tiene una cita/);
  });

  it('W3b: la visita empieza cada 30 min como la Agenda (dura 1 h: solo donde la hora entera cabe)', async () => {
    const r = await request(app).get('/api/citas/disponibilidad?tipo=domicilio&dias=3').set(auth(cliente));
    expect(r.body.horas).toEqual(['09:30', '10:00', '10:30', '11:00', '15:00', '15:30', '16:00']);
    expect(r.body.horario).toBe('09:30–12:00 y 15:00–17:00');
    expect(r.body.dias[0].horas.map((h: { hora: string; hasta: string }) => `${h.hora}-${h.hasta}`)).toContain('10:30-11:30');
  });

  it('W3 ve la misma agenda que A2: una cita atendida antes de su hora y un bloqueo que toca parte del turno no se ofrecen', async () => {
    const libreEn = async (t: { fecha: string; hora: string }) => {
      const d = await request(app).get(`/api/citas/disponibilidad?tipo=local&desde=${t.fecha}&dias=1`).set(auth(cliente));
      return d.body.dias[0].turnos.find((x: { hora: string }) => x.hora === t.hora).libre as boolean;
    };
    // Una cita atendida antes de su hora sigue en la agenda, así que el turno no vuelve a ofrecerse. (Se marca directo:
    // por la regla L.2.11 solo se atiende el día de la cita, y el primer turno libre puede ser otro día.)
    const s = await enEspera('local');
    const t = await primerLibre('local');
    const c = await request(app).post('/api/citas').set(auth(admin)).send({ solicitud: s.body.codigo, tipo: 'local', ...t });
    await prisma.cita.update({ where: { id: c.body.id }, data: { estado: 'Atendida' } });
    expect(await libreEn(t)).toBe(false);

    // Un bloqueo de 15 minutos a mitad del turno lo deja sin ofrecer (antes solo contaba la hora de inicio).
    const t2 = await primerLibre('local');
    const [h, m] = t2.hora.split(':').map(Number) as [number, number];
    const mitad = `${String(h).padStart(2, '0')}:${String(m + 15).padStart(2, '0')}`;
    const fin = `${String(h + (m + 30 >= 60 ? 1 : 0)).padStart(2, '0')}:${String((m + 30) % 60).padStart(2, '0')}`;
    const b = await prisma.agendaBloqueo.create({ data: { fecha: new Date(`${t2.fecha}T00:00:00Z`), horaInicio: mitad, horaFin: fin, motivo: 'Proveedor' } });
    expect(await libreEn(t2)).toBe(false);
    await prisma.agendaBloqueo.update({ where: { id: b.id }, data: { activo: false } });
  });

  it('quitar un bloqueo lo anula sin borrarlo y el turno vuelve a estar libre', async () => {
    const t = await primerLibre('local');
    await request(app).post('/api/admin/agenda/bloqueos').set(auth(admin)).send({ bloques: [t], motivo: 'Reunión' });
    const fila = await prisma.agendaBloqueo.findFirstOrThrow({ where: { activo: true, motivo: 'Reunión', horaInicio: t.hora }, orderBy: { id: 'desc' } });
    expect((await request(app).post(`/api/admin/agenda/bloqueos/${fila.id}/quitar`).set(auth(admin))).status).toBe(204);

    expect(await prisma.agendaBloqueo.findUniqueOrThrow({ where: { id: fila.id } })).toMatchObject({ activo: false, quitadoPor: expect.any(Number) });
    const dispo = await request(app).get(`/api/citas/disponibilidad?tipo=local&desde=${t.fecha}&dias=1`).set(auth(cliente));
    expect(dispo.body.dias[0].turnos.find((x: { hora: string }) => x.hora === t.hora).libre).toBe(true);
    expect((await request(app).post(`/api/admin/agenda/bloqueos/${fila.id}/quitar`).set(auth(admin))).status).toBe(404);
    expect(await prisma.bitacora.count({ where: { accion: 'agenda_desbloqueo', entidadId: fila.id } })).toBe(1);
  });
});

describe('W2 + W3/W3b · la solicitud se envía junto con la cita', () => {
  it('cita en el local: guarda la solicitud y el turno juntos, con un solo aviso (RG-05)', async () => {
    const turno = await primerLibre('local');
    correo.enviados = [];
    const s = await enviar({ ...conCita('local'), telaDescripcion: undefined, cita: turno });
    expect(s.status).toBe(201);
    expect(s.body).toMatchObject({ estado: 'En espera de cita', siguiente: 'cita', cita: { estado: 'Programada', fecha: turno.fecha, hora: turno.hora } });
    const db = await prisma.solicitud.findUniqueOrThrow({ where: { codigo: s.body.codigo }, include: { citas: true } });
    expect(db.telaDescripcion).toBeNull();
    expect(db.citas).toHaveLength(1);
    expect(correo.enviados.filter((m) => m.asunto.includes(s.body.codigo))[0]?.texto).toMatch(/quedó para el/);

    const avisos = await request(app).get('/api/notificaciones').set(auth(cliente));
    expect(avisos.body.notificaciones.some((n: { tipo: string; solicitud: string }) => n.tipo === 'solicitud_registrada' && n.solicitud === s.body.codigo)).toBe(true);
    expect(avisos.body.sinLeer).toBeGreaterThan(0);
    await request(app).post('/api/notificaciones/leer-todas').set(auth(cliente));
    expect((await request(app).get('/api/notificaciones').set(auth(cliente))).body.sinLeer).toBe(0);
  });

  it('si el turno ya se ocupó, no guarda nada', async () => {
    const turno = await primerLibre('local');
    expect((await enviar({ ...conCita('local'), cita: turno })).status).toBe(201);
    const antes = await prisma.solicitud.count();
    const r = await enviar({ ...conCita('local'), cita: turno });
    expect(r.status).toBe(409);
    expect(await prisma.solicitud.count()).toBe(antes);
  });

  it('visita a domicilio: exige qué tela busca, el día y la hora, y la dirección', async () => {
    const hora = await primerLibre('domicilio');
    const sinTexto = await enviar({ ...conCita('domicilio'), telaDescripcion: '', cita: { ...hora, direccion: VISITA } });
    expect(sinTexto.body.errores?.telaDescripcion).toMatch(/qué tela busca/);
    const sinDir = await enviar({ ...conCita('domicilio'), cita: hora });
    expect(sinDir.body.errores?.['cita.direccion']).toMatch(/dónde lo visitamos/);
    const sinHora = await enviar({ ...conCita('domicilio'), cita: { fecha: hora.fecha, franja: 'manana', direccion: VISITA } });
    expect(sinHora.body.errores?.['cita.hora']).toMatch(/día y la hora de la visita/);

    const ok = await enviar({ ...conCita('domicilio'), cita: { ...hora, direccion: VISITA } });
    expect(ok.status).toBe(201);
    expect(ok.body.cita).toMatchObject({ tipo: 'domicilio', hora: hora.hora, duracionMin: 60 });
    const d = await request(app).get(`/api/solicitudes/${ok.body.codigo}`).set(auth(cliente));
    expect(d.body).toMatchObject({ telaDescripcion: 'Azul marino, suave', cita: { direccion: '48 Elm St, Montclair, NJ' } });
  });

  it('con telas del catálogo no se agenda cita', async () => {
    const r = await enviar({ muebles: [mueble()], tela: 'catalogo', mismaTela: true, traslado: 'propio', cita: await primerLibre('local') });
    expect(r.body.errores?.cita).toMatch(/solo se agenda/);
  });
});

describe('Seguimiento del cliente', () => {
  it('el detalle trae enlaces temporales a las fotos y solo para el dueño', async () => {
    const s = await enviar({ muebles: [mueble()], tela: 'catalogo', mismaTela: true, traslado: 'propio' });
    const d = await request(app).get(`/api/solicitudes/${s.body.codigo}`).set(auth(cliente));
    expect(d.body.muebles[0].archivos[0]).toMatchObject({ tipo: 'foto', url: expect.stringMatching(/^\/prueba\/solicitudes\//) });
    const otro = await request(app).post('/api/auth/registro').send({ tipoPersona: 'persona', nombres: 'Otro', apellidos: 'Más', email: `otro${Date.now()}@prueba.test`, telefono: '+19735550112', contrasena: 'Clave2026', avisosCorreo: true });
    expect((await request(app).get(`/api/solicitudes/${s.body.codigo}`).set(auth(otro.body.token))).status).toBe(404);
  });
});

describe('A3 · el Administrador', () => {
  it('ve la bandeja y la ficha, y descarta con motivo (nada se borra)', async () => {
    const s = await enviar({ muebles: [mueble()], tela: 'catalogo', mismaTela: true, traslado: 'propio' });
    const b = await request(app).get('/api/admin/solicitudes?q=laura').set(auth(admin));
    expect(b.status).toBe(200);
    expect(b.body.solicitudes.some((x: { codigo: string }) => x.codigo === s.body.codigo)).toBe(true);
    expect(b.body.motivosDescarte).toContain('Trabajo que no hacemos');

    // A3 Solicitudes y cotizaciones: cada fila trae su etapa y la fecha filtra por el día en Nueva York.
    const fila = b.body.solicitudes.find((x: { codigo: string }) => x.codigo === s.body.codigo);
    expect(fila).toMatchObject({ estado: 'Nueva', estadoVisible: 'Nueva', etapa: 'Por cotizar', hora: expect.stringMatching(/^\d{2}:\d{2}$/) });
    const hoy = hoyNegocio();
    const deHoy = await request(app).get(`/api/admin/solicitudes?desde=${hoy}&hasta=${hoy}`).set(auth(admin));
    expect(deHoy.body.solicitudes.some((x: { codigo: string }) => x.codigo === s.body.codigo)).toBe(true);
    const deAyer = await request(app).get(`/api/admin/solicitudes?desde=${sumarDias(hoy, -1)}&hasta=${sumarDias(hoy, -1)}`).set(auth(admin));
    expect(deAyer.body.solicitudes.some((x: { codigo: string }) => x.codigo === s.body.codigo)).toBe(false);
    const visita = await enEspera('domicilio');
    const filaVisita = (await request(app).get('/api/admin/solicitudes').set(auth(admin))).body.solicitudes.find((x: { codigo: string }) => x.codigo === visita.body.codigo);
    expect(filaVisita).toMatchObject({ estadoVisible: 'En espera de visita', etapa: 'Cita / visita' });

    const f = await request(app).get(`/api/admin/solicitudes/${s.body.codigo}`).set(auth(admin));
    expect(f.body).toMatchObject({ cliente: { nombre: 'Laura Méndez', email: 'laura.mendez@correo.com' }, puedeDescartarse: true, registradaPor: 'el cliente' });
    expect(f.body.historial[0].accion).toBe('solicitud_registrada');

    expect((await request(app).post(`/api/admin/solicitudes/${s.body.codigo}/descartar`).set(auth(admin)).send({ motivo: '' })).status).toBe(400);
    const d = await request(app).post(`/api/admin/solicitudes/${s.body.codigo}/descartar`).set(auth(admin)).send({ motivo: 'Trabajo que no hacemos' });
    expect(d.body).toMatchObject({ estado: 'Descartada', motivoDescarte: 'Trabajo que no hacemos', puedeDescartarse: false });
    expect((await request(app).post(`/api/admin/solicitudes/${s.body.codigo}/descartar`).set(auth(admin)).send({ motivo: 'Otro motivo' })).status).toBe(400);

    expect((await request(app).get('/api/admin/solicitudes').set(auth(cliente))).status).toBe(403);
  });

  it('registra por teléfono a un cliente nuevo, le crea la cuenta y le pide las fotos por enlace', async () => {
    correo.enviados = [];
    const email = `paula${Date.now()}@prueba.test`;
    const datos = {
      cliente: { nuevo: { tipoPersona: 'persona', nombres: 'Paula', apellidos: 'Reyes', telefono: '+19085550147', email } },
      canal: 'telefono', esperaFotos: true, avisar: true,
      solicitud: { muebles: [mueble()], tela: 'catalogo', mismaTela: true, traslado: 'propio' },
    };
    const r = await enviar(datos, admin, false, '/api/admin/solicitudes');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ estado: 'Nueva', esperaFotos: true, cuentaCreada: true });
    expect(correo.enviados.some((m) => m.para === email && m.asunto.includes('Cree su contraseña'))).toBe(true);
    const s = await prisma.solicitud.findUniqueOrThrow({ where: { codigo: r.body.codigo }, include: { cliente: true } });
    expect(s).toMatchObject({ canal: 'telefono', esperaFotos: true });
    expect(s.cliente.canalRegistro).toBe('telefono');

    // La clienta crea su contraseña con el enlace y sube las fotos pedidas.
    const token = /token=([\w-]+)/.exec(correo.enviados.find((m) => m.para === email && m.asunto.includes('Cree su contraseña'))!.texto)![1];
    expect((await request(app).post('/api/auth/restablecer').send({ token, contrasena: 'Paula2026' })).status).toBe(200);
    const paula = (await request(app).post('/api/auth/login').send({ identificador: email, contrasena: 'Paula2026' })).body.token;
    const fotos = await request(app).post(`/api/solicitudes/${r.body.codigo}/fotos`).set(auth(paula)).attach('mueble_0', JPG, { filename: 'sillon.jpg', contentType: 'image/jpeg' });
    expect(fotos.status).toBe(200);
    expect(fotos.body).toMatchObject({ esperaFotos: false });
    expect(fotos.body.muebles[0].archivos).toHaveLength(1);
  });

  it('en persona exige foto y a un cliente persona sin correo lo registra sin cuenta', async () => {
    const datos = (esperaFotos: boolean) => ({
      cliente: { nuevo: { tipoPersona: 'persona', nombres: 'Juan', apellidos: 'Pérez', telefono: '+19085550188' } },
      canal: 'local', esperaFotos, avisar: true,
      solicitud: { muebles: [mueble()], tela: 'local', mismaTela: true },
    });
    const sinFoto = await enviar(datos(true), admin, false, '/api/admin/solicitudes');
    expect(sinFoto.body.mensaje).toMatch(/al menos una foto/);
    const ok = await enviar(datos(false), admin, true, '/api/admin/solicitudes');
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ cuentaCreada: false, estado: 'En espera de cita' });

    const busca = await request(app).get('/api/admin/clientes?q=5550188').set(auth(admin));
    expect(busca.body[0]).toMatchObject({ nombre: expect.stringContaining('Juan') });
  });

  it('pide los datos obligatorios del cliente nuevo', async () => {
    const r = await enviar({ cliente: { nuevo: { tipoPersona: 'empresa', nombres: 'Daniel', telefono: '908' } }, canal: 'telefono', esperaFotos: true, solicitud: { muebles: [mueble()], tela: 'local', mismaTela: true } }, admin, false, '/api/admin/solicitudes');
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.errores)).toEqual(expect.arrayContaining(['cliente.nuevo.telefono']));
  });
});
