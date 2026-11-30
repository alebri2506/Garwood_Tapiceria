import { Router } from 'express';
import { autenticar, exigirRol } from '../../../shared/http/middlewares.js';
import type { AlmacenArchivos } from '../../../shared/infrastructure/archivos.js';
import { produccionPedido } from '../application/produccionPedido.js';

/** A6b Ficha del pedido › Producción: solo el Administrador, solo lectura (el taller registra desde su app). */
export function produccionAdminRoutes(deps: { almacen: AlmacenArchivos }) {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));
  r.get('/:codigo', async (req, res) => { res.json(await produccionPedido(String(req.params.codigo), deps.almacen)); });
  return r;
}
