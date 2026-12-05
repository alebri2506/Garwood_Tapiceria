import { Router } from 'express';
import { autenticar, exigirRol } from '../../../shared/http/middlewares.js';
import type { AlmacenArchivos } from '../../../shared/infrastructure/archivos.js';
import { historialAdmin } from '../../comercial/application/misAnteriores.js';

/** A12 Historial (CU-H04 · decisiones AY): los trabajos terminados de todos los clientes. Solo el Administrador (RG-07). */
export function historialRoutes(deps: { almacen: AlmacenArchivos }) {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));
  r.get('/', async (_req, res) => { res.json(await historialAdmin(deps.almacen)); });
  return r;
}
