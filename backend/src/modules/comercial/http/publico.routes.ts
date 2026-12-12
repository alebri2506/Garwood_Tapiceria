import { Router } from 'express';
import { consultarInicioPublico } from '../application/inicioPublico.js';

/** Datos públicos de la página de inicio (W1). Sin sesión y solo lectura. */
export function publicoRoutes() {
  const r = Router();
  r.get('/inicio', async (_req, res) => {
    // Cambia poco (telas y parámetros): el navegador puede reutilizarlo unos minutos.
    res.set('Cache-Control', 'public, max-age=300');
    res.json(await consultarInicioPublico());
  });
  return r;
}
