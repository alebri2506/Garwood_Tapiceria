import { Router } from 'express';
import { z } from 'zod';
import { autenticar, exigirRol, validar } from '../../../shared/http/middlewares.js';
import { ReglaNegocioError } from '../../../shared/domain/errores.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import {
  desactivarCliente, editarClienteAdmin, expedienteCliente, listaClientes, reactivarCliente, registrarClienteAdmin,
} from '../application/clientesAdmin.js';

/** Express 5 no admite expresiones en la ruta: el id se revisa aquí. */
const idDe = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ReglaNegocioError('Ese cliente no existe.', 404);
  return n;
};

const telefono = z.string().regex(/^\+1\d{10}$/, 'Código de área + 7 dígitos (EE. UU.)');
const nombre = (que: string) => z.string({ required_error: `Ingrese ${que}` }).trim().min(1, `Ingrese ${que}`).max(80, 'Es muy largo');

const nuevoSchema = z.object({
  nombres: nombre('los nombres'),
  apellidos: nombre('los apellidos'),
  telefono,
  email: z.string().trim().toLowerCase().max(160).email('Revise el correo').optional().or(z.literal('').transform(() => undefined)),
  direccion: z.string().trim().max(200, 'La dirección es muy larga').optional().transform((v) => v || undefined),
  canal: z.enum(['telefono', 'local']).default('telefono'),
});

const editarSchema = z.object({
  nombres: nombre('los nombres').optional(),
  apellidos: nombre('los apellidos').optional(),
  telefono: telefono.optional(),
  email: z.undefined({ errorMap: () => ({ message: 'El correo lo cambia el cliente desde Mi perfil.' }) }).optional(),
});

const desactivarSchema = z.object({ motivo: z.string({ required_error: 'Escriba el motivo' }).trim().min(3, 'Escriba el motivo').max(200, 'El motivo es muy largo') });

/** A17 Clientes (CU-H01, H02 · decisiones AZ). Solo el Administrador (RG-07). */
export function clientesRoutes(deps: { correo: Correo }) {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));
  // GET / (sin más) sigue siendo la búsqueda rápida de A3 (admin.routes): por eso la tabla está en /todos.
  r.get('/todos', async (_req, res) => { res.json(await listaClientes()); });
  r.get('/:id', async (req, res) => { res.json(await expedienteCliente(idDe(req.params.id))); });
  r.post('/', validar(nuevoSchema), async (req, res) => {
    res.status(201).json(await registrarClienteAdmin(req.body, req.usuario!.id, deps.correo, req.ip));
  });
  r.patch('/:id', validar(editarSchema), async (req, res) => {
    res.json(await editarClienteAdmin(idDe(req.params.id), req.body, req.usuario!.id, req.ip));
  });
  r.post('/:id/desactivar', validar(desactivarSchema), async (req, res) => {
    res.json(await desactivarCliente(idDe(req.params.id), req.body.motivo, req.usuario!.id, req.ip));
  });
  r.post('/:id/reactivar', async (req, res) => {
    res.json(await reactivarCliente(idDe(req.params.id), req.usuario!.id, req.ip));
  });
  return r;
}
