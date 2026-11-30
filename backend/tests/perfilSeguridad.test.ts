// Mi perfil · paso 4 (W10 · decisiones-recientes.md E.3 y E.4): interruptores de avisos y cambio de contraseña.
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import type { Correo, MensajeCorreo } from '../src/shared/infrastructure/correo.js';

class CorreoEnMemoria implements Correo {
  enviados: MensajeCorreo[] = [];
  async enviar(m: MensajeCorreo) {
    this.enviados.push(m);
  }
}
const correo = new CorreoEnMemoria();
const app = crearApp({ correo });
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const CLAVE = 'Taller2026';

let n = 0;
/** Un cliente nuevo desde la web (no se toca a Laura, que usan las demás pruebas). */
async function nuevoCliente() {
  const email = `seguridad.${Date.now()}.${n++}@correo.com`;
  const r = await request(app).post('/api/auth/registro').send({
    tipoPersona: 'persona', nombres: 'Ana', apellidos: 'Prueba', email, telefono: '+19735550100', contrasena: CLAVE, avisosCorreo: true,
  });
  expect(r.status).toBe(201);
  const cliente = await prisma.cliente.findUniqueOrThrow({ where: { email }, include: { usuario: true } });
  return { email, token: r.body.token as string, clienteId: cliente.id, usuarioId: cliente.usuario!.id };
}

afterAll(() => prisma.$disconnect());

describe('AA Sin «Avisos por correo» en Mi perfil', () => {
  it('ya no existe el interruptor y el perfil no trae preferencias de avisos', async () => {
    const c = await nuevoCliente();
    expect((await request(app).patch('/api/cliente/perfil/avisos').set(auth(c.token)).send({ informativos: false })).status).toBe(404);
    expect((await request(app).get('/api/cliente/perfil').set(auth(c.token))).body).not.toHaveProperty('avisos');
  });
});

describe('E.4.1 Cambiar contraseña', () => {
  const cambiar = (agente: ReturnType<typeof request.agent>, token: string, actual: string, contrasena: string) =>
    agente.post('/api/auth/contrasena').set(auth(token)).send({ actual, contrasena });

  it('pide la actual, una válida y distinta', async () => {
    const c = await nuevoCliente();
    const agente = request.agent(app);
    const mal = await cambiar(agente, c.token, 'NoEsLaClave1', 'Nueva2026');
    expect(mal.status).toBe(400);
    expect(mal.body.errores.actual).toBe('La contraseña actual no es correcta.');
    expect((await cambiar(agente, c.token, CLAVE, CLAVE)).body.mensaje).toBe('Use una contraseña distinta de la actual.');
    expect((await cambiar(agente, c.token, CLAVE, 'corta')).status).toBe(400);
  });

  it('cambia, cierra las sesiones en otros equipos, sigue en este y avisa por correo y en la campana', async () => {
    const c = await nuevoCliente();
    const otroEquipo = request.agent(app);
    await otroEquipo.post('/api/auth/login').send({ identificador: c.email, contrasena: CLAVE });
    const esteEquipo = request.agent(app);
    const token = (await esteEquipo.post('/api/auth/login').send({ identificador: c.email, contrasena: CLAVE, recordarme: true })).body.token;

    const r = await cambiar(esteEquipo, token, CLAVE, 'Nueva2026');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ token: expect.any(String), usuario: { rol: 'Cliente', debeCambiarContrasena: false } });
    expect(r.headers['set-cookie']?.[0]).toMatch(/garweb_refresh=.+Max-Age/); // conserva "Recordarme"

    expect((await esteEquipo.post('/api/auth/refresh')).status).toBe(200);
    expect((await otroEquipo.post('/api/auth/refresh')).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ identificador: c.email, contrasena: CLAVE })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ identificador: c.email, contrasena: 'Nueva2026' })).status).toBe(200);

    // Aviso por correo y en la campana (RG-05); con los informativos apagados se prueba en el caso siguiente.
    expect(correo.enviados.find((m) => m.para === c.email && m.asunto === 'GARWEB · Su contraseña cambió')).toBeDefined();
    const campana = await prisma.notificacion.findFirstOrThrow({ where: { usuarioId: c.usuarioId, tipo: 'contrasena_cambiada' } });
    expect(campana.titulo).toBe('Su contraseña cambió');
    const registro = await prisma.bitacora.findFirstOrThrow({ where: { usuarioId: c.usuarioId, accion: 'contrasena_cambiada' } });
    expect(JSON.stringify(registro)).not.toContain('Nueva2026');
  });

  it('el aviso de contraseña cambiada llega por correo', async () => {
    const c = await nuevoCliente();
    await cambiar(request.agent(app), c.token, CLAVE, 'Nueva2026');
    expect(correo.enviados.filter((m) => m.para === c.email && m.asunto === 'GARWEB · Su contraseña cambió')).toHaveLength(1);
  });

  it('sin sesión no se puede', async () => {
    expect((await request(app).post('/api/auth/contrasena').send({ actual: CLAVE, contrasena: 'Nueva2026' })).status).toBe(401);
  });
});

describe('E.4.2 Último ingreso', () => {
  it('es el ingreso anterior al de esta sesión (con un solo ingreso, no hay anterior)', async () => {
    const c = await nuevoCliente(); // registrarse no cuenta como "inicio de sesión"
    const primero = (await request(app).post('/api/auth/login').send({ identificador: c.email, contrasena: CLAVE })).body.token;
    expect((await request(app).get('/api/cliente/perfil').set(auth(primero))).body.ultimoIngreso).toBeNull();
    const segundo = (await request(app).post('/api/auth/login').send({ identificador: c.email, contrasena: CLAVE })).body.token;
    const ingresos = await prisma.bitacora.findMany({ where: { usuarioId: c.usuarioId, accion: 'login' }, orderBy: { fecha: 'asc' } });
    expect((await request(app).get('/api/cliente/perfil').set(auth(segundo))).body.ultimoIngreso).toBe(ingresos[0]!.fecha.toISOString());
  });
});
