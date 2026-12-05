import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { autenticar, exigirRol } from '../../../shared/http/middlewares.js';
import type { Correo } from '../../../shared/infrastructure/correo.js';
import { descartarTemporales, type AlmacenArchivos, type ArchivoSubido } from '../../../shared/infrastructure/archivos.js';
import { erroresSubida, leerDatos, subida } from '../../comercial/http/subida.js';
import { continuarRecepcion, recibirMueble } from '../../comercial/application/pedidosAdmin.js';
import { listarRecepciones } from '../application/recepciones.js';
import { piezaSchema } from '../../comercial/http/plantillas.routes.js';

const recibirSchema = z.object({
  // Con la lista del repartidor no hace falta mandarlas: se toman las del recojo (decisiones AB).
  piezas: z.array(piezaSchema).max(60).optional(),
  coincide: z.boolean({ required_error: 'Diga si el mueble está como se cotizó.' }),
  observacion: z.string().trim().max(300).optional(),
});
const quien = (req: Request) => ({ usuarioId: req.usuario!.id, ip: req.ip });

/** A18 Taller: recepciones (decisiones U): solo el Administrador. */
export function recepcionesRoutes(deps: { correo: Correo; almacen: AlmacenArchivos }) {
  const r = Router();
  r.use(autenticar, exigirRol('Administrador'));

  r.get('/', async (_req, res) => { res.json(await listarRecepciones(deps.almacen)); });
  // Recibir el mueble: «datos» JSON (piezas, coincide, observación) + fotos (campo «fotos»).
  r.post('/:codigo', subida().any(), erroresSubida, async (req: Request, res: Response) => {
    const fotos = (req.files as ArchivoSubido[] | undefined) ?? [];
    try {
      const { datos, error } = leerDatos(req.body.datos ?? '{}', recibirSchema);
      if (error) { res.status(400).json(error); return; }
      res.json(await recibirMueble(String(req.params.codigo), datos!, fotos.filter((f) => f.fieldname === 'fotos'), quien(req), deps));
    } finally {
      await descartarTemporales(fotos);
    }
  });
  // Se recibió con una observación y ya se habló con el cliente: pasa a producción.
  r.post('/:codigo/continuar', async (req, res) => { res.json(await continuarRecepcion(String(req.params.codigo), quien(req), deps.correo)); });
  return r;
}
