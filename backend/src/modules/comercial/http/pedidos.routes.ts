import { Router } from 'express';
import { autenticar, exigirRol } from '../../../shared/http/middlewares.js';
import { fichaPedido, listarPedidos } from '../application/pedidosAdmin.js';

/** A6 Pedidos y A6b Ficha (CU-C16): solo el Administrador. Los cambios de estado pasan por la máquina de estados. */
export function pedidosRoutes() {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));

  r.get('/', async (_req, res) => { res.json(await listarPedidos()); });
  r.get('/:codigo', async (req, res) => { res.json(await fichaPedido(String(req.params.codigo))); });
  // La llegada del mueble se registra en A18 Taller: recepciones (/api/admin/recepciones · decisiones U).
  return r;
}
