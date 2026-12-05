import { Router, type Request } from 'express';
import { z } from 'zod';
import { autenticar, exigirRol, validar } from '../../../shared/http/middlewares.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { cancelarSalida, HORARIOS_SALIDA, programarSalida, quitarDeSalida, vistaSalidas } from '../application/salidas.js';

const programarSchema = z.object({
  fecha: z.string({ required_error: 'Elija el día.' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Elija un día válido.'),
  horario: z.enum(HORARIOS_SALIDA, { errorMap: () => ({ message: 'Elija mañana o tarde.' }) }),
  conductorId: z.number({ required_error: 'Elija el conductor.' }).int().positive(),
  // En el orden del recorrido.
  pedidos: z.array(z.string().trim().min(1)).min(1, 'Marque al menos un pedido.').max(60),
});
const quitarSchema = z.object({ pedido: z.string().trim().min(1, 'Indique el pedido.') });
const quien = (req: Request) => ({ usuarioId: req.usuario!.id, ip: req.ip });

/** A13 Salidas (decisiones AC): solo el Administrador (RG-07). */
export function salidasRoutes(deps: { correo: Correo }) {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));

  r.get('/', async (_req, res) => { res.json(await vistaSalidas()); });
  r.post('/', validar(programarSchema), async (req, res) => { res.status(201).json(await programarSalida(req.body, quien(req), deps.correo)); });
  r.post('/:codigo/quitar', validar(quitarSchema), async (req, res) => {
    await quitarDeSalida(String(req.params.codigo), req.body.pedido, quien(req), deps.correo);
    res.json({ ok: true });
  });
  r.post('/:codigo/cancelar', async (req, res) => {
    await cancelarSalida(String(req.params.codigo), quien(req), deps.correo);
    res.json({ ok: true });
  });
  return r;
}
