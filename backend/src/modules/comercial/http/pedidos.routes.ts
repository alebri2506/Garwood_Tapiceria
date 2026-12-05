import { Router } from 'express';
import { autenticar, exigirRol } from '../../../shared/http/middlewares.js';
import { fichaPedido, listarPedidos } from '../application/pedidosAdmin.js';
import { cerrarPedidosPagados } from '../application/pagos.js';
import { entregarEnTaller } from '../application/retiro.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';

/** A6 Pedidos y A6b Ficha (CU-C16): solo el Administrador. Los cambios de estado pasan por la máquina de estados. */
export function pedidosRoutes(deps: { correo: Correo }) {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));

  // Antes de listar, se cierran los entregados que ya quedaron pagados (decisiones AO; los de antes de esta regla).
  r.get('/', async (_req, res) => { await cerrarPedidosPagados(); res.json(await listarPedidos()); });
  r.get('/:codigo', async (req, res) => { res.json(await fichaPedido(String(req.params.codigo))); });
  // Retiro en el taller (decisiones AP): «Entregado en el taller».
  r.post('/:codigo/entregar-taller', async (req, res) => {
    await entregarEnTaller(String(req.params.codigo), { usuarioId: req.usuario!.id, ip: req.ip }, deps.correo);
    res.json({ ok: true });
  });
  // La llegada del mueble se registra en A18 Taller: recepciones (/api/admin/recepciones · decisiones U).
  return r;
}
