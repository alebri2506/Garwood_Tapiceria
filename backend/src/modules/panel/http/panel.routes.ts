import { Router } from 'express';
import { autenticar, exigirRol } from '../../../shared/http/middlewares.js';
import { panelHoy } from '../application/panelHoy.js';
import { estadisticas } from '../application/estadisticas.js';

/** A1 Panel de hoy y A21 Estadísticas: solo lectura y solo el Administrador (RG-07). */
export function panelRoutes() {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));
  r.get('/hoy', async (_req, res) => { res.json(await panelHoy()); });
  r.get('/estadisticas', async (_req, res) => { res.json(await estadisticas()); });
  return r;
}
