// A17 Clientes del Administrador (CU-H01, H02 · decisiones AZ): lista, expediente, registrar, editar, desactivar y
// reactivar. Se usan clientes nuevos para no tocar a Laura, que usan las demás pruebas.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearApp } from '../src/app.js';
import { prisma } from '../src/shared/infrastructure/prisma.js';
import type { Correo, MensajeCorreo } from '../src/shared/infrastructure/correo.js';

class CorreoEnMemoria implements Correo {
  enviados: MensajeCorreo[] = [];
  async enviar(m: MensajeCorreo) { this.enviados.push(m); }
}
const correo = new CorreoEnMemoria();
const app = crearApp({ correo });
const CLAVE = process.env.SEED_CONTRASENA!;
const login = async (identificador: string, contrasena = CLAVE) => (await request(app).post('/api/auth/login').send({ identificador, contrasena })).body.token as string;
let admin = '';
const api = (metodo: 'get' | 'post' | 'patch', ruta: string, token = admin) => request(app)[metodo](`/api/admin/clientes${ruta}`).set('Authorization', `Bearer ${token}`);

let tel = 5550300;
/** Un teléfono de EE. UU. que ninguna otra prueba usa. */
const telefonoNuevo = () => `+1201${(tel++).toString()}`;
const registrar = (extra: object = {}) => api('post', '/').send({ nombres: 'Pedro', apellidos: 'Ruiz', telefono: telefonoNuevo(), ...extra });

beforeAll(async () => { admin = await login('admin'); });
afterAll(() => prisma.$disconnect());

describe('A17 Clientes: solo el Administrador (RG-07)', () => {
  it('sin sesión 401; un cliente o el taller no entran (403)', async () => {
    expect((await request(app).get('/api/admin/clientes/todos')).status).toBe(401);
    expect((await api('get', '/todos', await login('laura.mendez@correo.com'))).status).toBe(403);
    expect((await api('get', '/todos', await login('tapicero'))).status).toBe(403);
  });

  it('la búsqueda rápida de A3 (GET /api/admin/clientes?q=) sigue funcionando', async () => {
    const r = await api('get', '?q=Laura');
    expect(r.status).toBe(200);
    expect(r.body[0]).toMatchObject({ nombre: 'Laura Méndez' });
  });
});

describe('H01 Registrar cliente (llamada o visita)', () => {
  it('lo crea con su dirección principal, queda en la bitácora y aparece en la lista', async () => {
    const r = await registrar({ nombres: ' Pedro ', direccion: '15 Valley St, Maplewood, NJ 07040', canal: 'local' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      nombre: 'Pedro Ruiz', canal: 'local', activo: true, tieneCuenta: false, email: null,
      direcciones: [{ texto: '15 Valley St, Maplewood, NJ 07040', principal: true }],
      enCurso: [], terminados: [], cuenta: { total: 0, pagado: 0, saldo: 0 }, adelantoSugeridoPct: 40,
    });
    const b = await prisma.bitacora.findFirstOrThrow({ where: { accion: 'cliente_registrado', entidadId: r.body.id } });
    expect(b.valorNuevo).toMatchObject({ canalRegistro: 'local', conCuenta: false });
    const lista = (await api('get', '/todos')).body as { id: number; enCurso: number; saldo: number }[];
    expect(lista.find((c) => c.id === r.body.id)).toMatchObject({ enCurso: 0, saldo: 0 });
  });

  it('con correo le crea la cuenta y le llega la invitación para crear su contraseña', async () => {
    const r = await registrar({ email: 'Pedro.Invitado@Correo.com' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ email: 'pedro.invitado@correo.com', tieneCuenta: true });
    expect(correo.enviados.at(-1)).toMatchObject({ para: 'pedro.invitado@correo.com', asunto: 'GARWEB · Cree su contraseña' });
    expect(correo.enviados.at(-1)!.texto).toContain('/restablecer?token=');
  });

  it('no repite un teléfono ni un correo que ya son de un cliente (409)', async () => {
    const porTelefono = await registrar({ telefono: '+19735550142' });
    expect(porTelefono.status).toBe(409);
    expect(porTelefono.body.mensaje).toBe('Ya existe: Laura Méndez. Ese teléfono ya es de un cliente.');
    const porCorreo = await registrar({ email: 'laura.mendez@correo.com' });
    expect(porCorreo.status).toBe(409);
    expect(porCorreo.body.mensaje).toBe('Ya existe un cliente con ese correo.');
  });

  it('valida nombres, apellidos y teléfono de EE. UU.', async () => {
    const r = await api('post', '/').send({ nombres: '', apellidos: 'Ruiz', telefono: '9735550', email: 'malo' });
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.errores)).toEqual(expect.arrayContaining(['nombres', 'telefono', 'email']));
  });
});

describe('H02 Editar datos', () => {
  it('cambia nombres, apellidos y teléfono, con el valor anterior en la bitácora', async () => {
    const { id } = (await registrar()).body;
    const nuevoTel = telefonoNuevo();
    const r = await api('patch', `/${id}`).send({ nombres: 'Pedro José', telefono: nuevoTel });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nombre: 'Pedro José Ruiz', telefono: nuevoTel });
    const b = await prisma.bitacora.findFirstOrThrow({ where: { accion: 'cliente_actualizado', entidadId: id } });
    expect(b).toMatchObject({ valorAnterior: { nombres: 'Pedro' }, valorNuevo: { nombres: 'Pedro José', telefono: nuevoTel } });
  });

  it('el correo no se cambia aquí y el teléfono no puede ser de otro cliente', async () => {
    const { id } = (await registrar()).body;
    expect((await api('patch', `/${id}`).send({ email: 'otro@correo.com' })).body.mensaje).toBe('El correo lo cambia el cliente desde Mi perfil.');
    const r = await api('patch', `/${id}`).send({ telefono: '+19735550142' });
    expect(r.status).toBe(409);
    expect(r.body.mensaje).toBe('Ese teléfono ya es de Laura Méndez.');
  });

  it('un id que no existe da 404', async () => {
    expect((await api('get', '/999999')).status).toBe(404);
    expect((await api('get', '/abc')).status).toBe(404);
  });
});

describe('H02 Desactivar y reactivar (RG-03: nada se borra)', () => {
  it('pide motivo; inactivo no entra a su cuenta; reactivado, sí', async () => {
    const r = await registrar({ email: 'pedro.desactivado@correo.com' });
    const id = r.body.id as number;
    // Le ponemos una contraseña conocida para probar el ingreso.
    const bcrypt = (await import('bcryptjs')).default;
    await prisma.usuario.update({ where: { nombreUsuario: 'pedro.desactivado@correo.com' }, data: { contrasenaHash: await bcrypt.hash('Taller2026', 4) } });

    expect((await api('post', `/${id}/desactivar`).send({ motivo: '' })).status).toBe(400);
    const d = await api('post', `/${id}/desactivar`).send({ motivo: 'Registro duplicado' });
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ activo: false, motivoInactivo: 'Registro duplicado' });
    expect((await prisma.bitacora.findFirstOrThrow({ where: { accion: 'cliente_desactivado', entidadId: id } })).valorNuevo).toMatchObject({ motivo: 'Registro duplicado' });
    expect((await request(app).post('/api/auth/login').send({ identificador: 'pedro.desactivado@correo.com', contrasena: 'Taller2026' })).status).not.toBe(200);
    // En la lista sigue (no se borra), con su motivo; editarlo pide reactivarlo antes.
    const fila = ((await api('get', '/todos')).body as { id: number }[]).find((c) => c.id === id);
    expect(fila).toMatchObject({ activo: false, motivoInactivo: 'Registro duplicado' });
    expect((await api('patch', `/${id}`).send({ nombres: 'X' })).status).toBe(409);

    const a = await api('post', `/${id}/reactivar`);
    expect(a.body).toMatchObject({ activo: true, motivoInactivo: null });
    expect((await request(app).post('/api/auth/login').send({ identificador: 'pedro.desactivado@correo.com', contrasena: 'Taller2026' })).status).toBe(200);
  });

  it('no se desactiva con pedidos en curso', async () => {
    const { id } = (await registrar()).body;
    const adminId = (await prisma.usuario.findUniqueOrThrow({ where: { nombreUsuario: 'admin' } })).id;
    const s = await prisma.solicitud.create({ data: { clienteId: id, canal: 'telefono', telaOpcion: 'sin', estado: 'Cotizada', registradoPor: adminId } });
    const codigo = `PCL-${String(id).padStart(4, '0')}`;
    await prisma.pedido.create({ data: { codigo, solicitudId: s.id, clienteId: id, estado: 'En producción', descripcion: 'Sillón' } });

    const exp = (await api('get', `/${id}`)).body;
    expect(exp.enCurso).toEqual([{ codigo, mueble: 'Sillón', estado: 'En producción' }]);
    expect(((await api('get', '/todos')).body as { id: number; enCurso: number }[]).find((c) => c.id === id)!.enCurso).toBe(1);
    const r = await api('post', `/${id}/desactivar`).send({ motivo: 'Ya no trabaja con nosotros' });
    expect(r.status).toBe(409);
    expect(r.body.mensaje).toContain(codigo);
  });
});
